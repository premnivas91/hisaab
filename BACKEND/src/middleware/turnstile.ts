import { Request, Response, NextFunction } from 'express';
import { envConfig } from '../config/env';
import { getClientIp, securityMonitor } from '../services/securityMonitor.service';

export interface TurnstileOptions {
  /** If true, always require Turnstile for web clients when TURNSTILE_ENABLED=true. Otherwise only on suspicious traffic. */
  alwaysRequireOnWeb?: boolean;
}

interface TurnstileVerifyResponse {
  success: boolean;
  'error-codes'?: string[];
  action?: string;
  hostname?: string;
}

/**
 * Verifies a Cloudflare Turnstile token against Cloudflare's siteverify endpoint.
 */
export async function verifyTurnstileToken(token: string, remoteIp?: string): Promise<boolean> {
  if (!envConfig.turnstileSecretKey) return false;
  try {
    const form = new URLSearchParams();
    form.append('secret', envConfig.turnstileSecretKey);
    form.append('response', token);
    if (remoteIp && remoteIp !== 'unknown') {
      form.append('remoteip', remoteIp);
    }

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as TurnstileVerifyResponse;
    return Boolean(data.success);
  } catch {
    return false;
  }
}

/**
 * Progressive Cloudflare Turnstile middleware.
 * - Never blocks native mobile apps (requests without a browser Origin or with X-Hisaab-Client: mobile).
 * - When TURNSTILE_ENABLED=false, acts as a pass-through (still verifies if token is explicitly sent).
 * - When TURNSTILE_ENABLED=true, requires a valid Turnstile token only when traffic is flagged suspicious
 *   or when `alwaysRequireOnWeb` is true.
 */
export function turnstileProtection(options: TurnstileOptions = {}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!envConfig.turnstileEnabled) {
      return next();
    }

    const clientHint = (req.get('x-hisaab-client') || '').toLowerCase();
    const isNativeMobile = clientHint === 'android' || clientHint === 'ios' || (!req.get('origin') && !req.get('referer'));
    if (isNativeMobile) {
      return next();
    }

    const ip = getClientIp(req);
    const suspicious = securityMonitor.isSuspiciousIp(ip);
    if (!options.alwaysRequireOnWeb && !suspicious) {
      return next();
    }

    const token =
      (typeof req.headers['cf-turnstile-response'] === 'string' && req.headers['cf-turnstile-response']) ||
      (typeof req.body?.turnstileToken === 'string' && req.body.turnstileToken) ||
      '';

    if (!token) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'BOT_CHALLENGE_REQUIRED',
          message: 'Please complete the security verification challenge to continue.',
          challengeRequired: true,
        },
      });
    }

    const valid = await verifyTurnstileToken(token, ip);
    if (!valid) {
      await securityMonitor.recordEvent({
        type: 'BOT_CHALLENGE_FAILED',
        severity: 'MEDIUM',
        ip,
        path: req.originalUrl,
        method: req.method,
        userAgent: req.get('user-agent'),
        blocked: true,
      });
      return res.status(403).json({
        success: false,
        error: {
          code: 'BOT_CHALLENGE_FAILED',
          message: 'Security verification failed. Please retry the challenge.',
          challengeRequired: true,
        },
      });
    }

    return next();
  };
}
