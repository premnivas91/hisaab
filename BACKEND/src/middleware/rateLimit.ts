import net from 'net';
import tls from 'tls';
import { Request, Response, NextFunction } from 'express';
import { envConfig } from '../config/env';
import { getClientIp, securityMonitor } from '../services/securityMonitor.service';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitRecord>();

// Clean up expired buckets periodically (every 5 minutes)
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of rateLimitStore.entries()) {
    if (now > record.resetAt) {
      rateLimitStore.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

/**
 * Lightweight zero-dependency Redis INCR + PEXPIRE helper for distributed rate limiting
 * when REDIS_URL is configured. Falls back to in-memory store on any connection error.
 */
async function incrementRedisBucket(redisUrl: string, key: string, windowMs: number): Promise<RateLimitRecord | null> {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(redisUrl);
      const isTls = parsed.protocol === 'rediss:';
      const port = parseInt(parsed.port || '6379', 10);
      const host = parsed.hostname || '127.0.0.1';
      const password = parsed.password ? decodeURIComponent(parsed.password) : undefined;
      const username = parsed.username ? decodeURIComponent(parsed.username) : undefined;

      const encodeCmd = (args: string[]) =>
        `*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join('');

      const commands: string[] = [];
      if (password) {
        commands.push(username ? encodeCmd(['AUTH', username, password]) : encodeCmd(['AUTH', password]));
      }
      const prefixedKey = `hisaab:rl:${key}`;
      commands.push(encodeCmd(['INCR', prefixedKey]));
      commands.push(encodeCmd(['PTTL', prefixedKey]));

      const socket = isTls
        ? tls.connect({ host, port, rejectUnauthorized: true })
        : net.createConnection({ host, port });

      let buffer = '';
      let settled = false;
      const finish = (val: RateLimitRecord | null) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(val);
      };

      socket.setTimeout(350);
      socket.on('timeout', () => finish(null));
      socket.on('error', () => finish(null));
      socket.on('connect', () => {
        socket.write(commands.join(''));
      });
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\r\n').filter(Boolean);
        const expected = password ? 3 : 2;
        if (lines.length >= expected) {
          const offset = password ? 1 : 0;
          const countLine = lines[offset];
          const ttlLine = lines[offset + 1];
          if (countLine?.startsWith(':') && ttlLine?.startsWith(':')) {
            const count = parseInt(countLine.slice(1), 10);
            let ttl = parseInt(ttlLine.slice(1), 10);
            if (count === 1 || ttl < 0) {
              ttl = windowMs;
              socket.write(encodeCmd(['PEXPIRE', prefixedKey, String(windowMs)]));
            }
            finish({ count, resetAt: Date.now() + ttl });
          } else {
            finish(null);
          }
        }
      });
    } catch {
      resolve(null);
    }
  });
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

/**
 * Distributed-ready rate limiting middleware (Redis when REDIS_URL is set, in-memory fallback)
 * to prevent brute-force attacks and request flood abuses.
 */
export function rateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    message = 'Too many requests. Please slow down and try again later.',
    keyGenerator = (req) => {
      const ip = getClientIp(req);
      return `${ip}:${req.baseUrl}${req.path}`;
    },
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    // In test environment, skip rate limiting unless explicitly tested
    if (process.env.NODE_ENV === 'test' && !req.headers['x-test-rate-limit']) {
      return next();
    }

    const key = keyGenerator(req);
    const now = Date.now();

    let record: RateLimitRecord | null = null;
    if (envConfig.redisUrl) {
      record = await incrementRedisBucket(envConfig.redisUrl, key, windowMs);
    }

    if (!record) {
      let memRecord = rateLimitStore.get(key);
      if (!memRecord || now > memRecord.resetAt) {
        memRecord = { count: 1, resetAt: now + windowMs };
        rateLimitStore.set(key, memRecord);
      } else {
        memRecord.count += 1;
      }
      record = memRecord;
    }

    const remaining = Math.max(0, max - record.count);
    res.setHeader('X-RateLimit-Limit', max);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetAt / 1000));

    if (record.count > max) {
      void securityMonitor.recordEvent({
        type: 'RATE_LIMIT_EXCEEDED',
        severity: 'MEDIUM',
        ip: getClientIp(req),
        userId: req.user?.userId,
        path: req.originalUrl,
        method: req.method,
        userAgent: req.get('user-agent'),
        blocked: true,
        details: { max, windowMs },
      });

      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message,
          retryAfterSeconds: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
        },
      });
    }

    next();
  };
}

/** General API rate limiter */
export const generalApiLimiter = rateLimiter({
  windowMs: envConfig.rateLimit.globalWindowMs,
  max: envConfig.rateLimit.globalMax,
  message: 'API rate limit exceeded. Please throttle your requests.',
});

/** Authentication rate limiter for refresh / login */
export const authLimiter = rateLimiter({
  windowMs: envConfig.rateLimit.authWindowMs,
  max: envConfig.rateLimit.authMax,
  message: 'Too many authentication attempts. Please wait before retrying.',
});

/** Strict OTP rate limiter */
export const otpLimiter = rateLimiter({
  windowMs: envConfig.rateLimit.otpWindowMs,
  max: envConfig.rateLimit.otpMax,
  message: 'Too many OTP requests from this address. Please wait before retrying.',
});

/** Mobile number & store search rate limiter */
export const searchRateLimiter = rateLimiter({
  windowMs: envConfig.rateLimit.searchWindowMs,
  max: envConfig.rateLimit.searchMax,
  message: 'Too many search requests. Please wait before trying again.',
  keyGenerator: (req) => `search:${req.user?.userId || getClientIp(req)}`,
});

/** Admin operations rate limiter */
export const adminRateLimiter = rateLimiter({
  windowMs: envConfig.rateLimit.adminWindowMs,
  max: envConfig.rateLimit.adminMax,
  message: 'Admin operation rate limit exceeded. Please slow down.',
});

/** Financial ledger transaction mutations limiter */
export const transactionRateLimiter = rateLimiter({
  windowMs: envConfig.rateLimit.transactionWindowMs,
  max: envConfig.rateLimit.transactionMax,
  message: 'Transaction submission rate limit exceeded. Please wait a moment.',
});

/** File upload limiter */
export const uploadRateLimiter = rateLimiter({
  windowMs: envConfig.rateLimit.uploadWindowMs,
  max: envConfig.rateLimit.uploadMax,
  message: 'Upload rate limit exceeded. Please wait before submitting more files.',
});
