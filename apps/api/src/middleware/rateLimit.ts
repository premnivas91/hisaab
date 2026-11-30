import { Request, Response, NextFunction } from 'express';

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

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

/**
 * Lightweight in-memory rate limiting middleware
 * to prevent brute-force attacks and request flood abuses.
 */
export function rateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    message = 'Too many requests. Please slow down and try again later.',
    keyGenerator = (req) => {
      const forwarded = req.headers['x-forwarded-for'];
      const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket.remoteAddress || 'unknown';
      return `${ip}:${req.baseUrl}${req.path}`;
    },
  } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    // In test environment, skip rate limiting unless explicitly tested
    if (process.env.NODE_ENV === 'test' && !req.headers['x-test-rate-limit']) {
      return next();
    }

    const key = keyGenerator(req);
    const now = Date.now();
    let record = rateLimitStore.get(key);

    if (!record || now > record.resetAt) {
      record = {
        count: 1,
        resetAt: now + windowMs,
      };
      rateLimitStore.set(key, record);
      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', max - 1);
      res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetAt / 1000));
      return next();
    }

    record.count += 1;
    const remaining = Math.max(0, max - record.count);
    res.setHeader('X-RateLimit-Limit', max);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetAt / 1000));

    if (record.count > max) {
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message,
          retryAfterSeconds: Math.ceil((record.resetAt - now) / 1000),
        },
      });
    }

    next();
  };
}

/**
 * General API rate limiter (120 req / minute per IP)
 */
export const generalApiLimiter = rateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'API rate limit exceeded. Please throttle your requests.',
});

/**
 * Authentication rate limiter for refresh / login (30 req / 15 mins per IP)
 */
export const authLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts. Please wait 15 minutes before retrying.',
});

/**
 * Admin operations rate limiter (60 req / minute per IP)
 */
export const adminRateLimiter = rateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Admin operation rate limit exceeded. Please slow down.',
});

/**
 * Financial ledger transaction mutations limiter (40 req / minute per IP)
 */
export const transactionRateLimiter = rateLimiter({
  windowMs: 60 * 1000,
  max: 40,
  message: 'Transaction submission rate limit exceeded. Please wait a moment.',
});

/**
 * File upload limiter (15 req / minute per IP)
 */
export const uploadRateLimiter = rateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Upload rate limit exceeded. Please wait before submitting more files.',
});

/**
 * Feedback submission limiter (10 submissions / hour per user/IP)
 */
export const feedbackRateLimiter = rateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Feedback submission rate limit reached. Please wait before submitting more feedback.',
  keyGenerator: (req) => {
    return req.user?.userId ? `user_feedback:${req.user.userId}` : `ip_feedback:${req.ip || 'unknown'}`;
  },
});
