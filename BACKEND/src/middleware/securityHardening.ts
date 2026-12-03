import { Request, Response, NextFunction } from 'express';
import { envConfig } from '../config/env';
import { getClientIp, securityMonitor } from '../services/securityMonitor.service';

/**
 * Escapes special regex characters to prevent ReDoS and regex injection in MongoDB $regex queries.
 */
export function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns a safe error message in production without leaking internal DB or stack details.
 */
export function safeErrorMessage(err: any, fallback: string): string {
  if (envConfig.nodeEnv !== 'production') {
    return typeof err?.message === 'string' && err.message ? err.message : fallback;
  }
  return fallback;
}

/**
 * Recursively strips MongoDB operator keys (`$...`) and dotted keys from objects
 * to prevent NoSQL operator injection (e.g., `?shopCustomerId[$ne]=null`).
 */
function sanitizeObject(obj: unknown, depth = 0): { value: unknown; stripped: boolean } {
  if (depth > 12 || obj === null || typeof obj !== 'object') {
    return { value: obj, stripped: false };
  }

  if (Array.isArray(obj)) {
    let anyStripped = false;
    const cleaned = obj.map((item) => {
      const res = sanitizeObject(item, depth + 1);
      if (res.stripped) anyStripped = true;
      return res.value;
    });
    return { value: cleaned, stripped: anyStripped };
  }

  const record = obj as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  let stripped = false;

  for (const [key, val] of Object.entries(record)) {
    if (key.startsWith('$') || key.includes('.')) {
      stripped = true;
      continue;
    }
    const nested = sanitizeObject(val, depth + 1);
    if (nested.stripped) stripped = true;
    cleaned[key] = nested.value;
  }

  return { value: cleaned, stripped };
}

/**
 * Middleware: Prevents MongoDB operator injection across body, query, and params.
 */
export function nosqlSanitizeMiddleware(req: Request, _res: Response, next: NextFunction) {
  let detected = false;

  if (req.body && typeof req.body === 'object') {
    const resBody = sanitizeObject(req.body);
    req.body = resBody.value;
    if (resBody.stripped) detected = true;
  }

  if (req.query && typeof req.query === 'object') {
    const resQuery = sanitizeObject(req.query);
    req.query = resQuery.value as any;
    if (resQuery.stripped) detected = true;
  }

  if (req.params && typeof req.params === 'object') {
    const resParams = sanitizeObject(req.params);
    req.params = resParams.value as any;
    if (resParams.stripped) detected = true;
  }

  if (detected) {
    void securityMonitor.recordEvent({
      type: 'NOSQL_INJECTION_BLOCKED',
      severity: 'HIGH',
      ip: getClientIp(req),
      userId: req.user?.userId,
      path: req.originalUrl,
      method: req.method,
      userAgent: req.get('user-agent'),
      blocked: true,
    });
  }

  next();
}

/**
 * Middleware: Protects against HTTP Parameter Pollution (HPP) by collapsing
 * duplicate query string keys to a single scalar value.
 */
export function hppProtectionMiddleware(req: Request, _res: Response, next: NextFunction) {
  if (req.query && typeof req.query === 'object') {
    for (const [key, val] of Object.entries(req.query)) {
      if (Array.isArray(val)) {
        (req.query as Record<string, unknown>)[key] = val[val.length - 1];
      }
    }
  }
  next();
}

/**
 * Middleware: Enforces application/json Content-Type on state-changing requests
 * that carry a body, rejecting unexpected content types.
 */
export function strictContentTypeMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH'].includes(method)) {
    return next();
  }

  const contentLength = parseInt(req.get('content-length') || '0', 10);
  const transferEncoding = req.get('transfer-encoding');
  if (contentLength === 0 && !transferEncoding) {
    return next();
  }

  const contentType = (req.get('content-type') || '').toLowerCase();
  if (
    !contentType ||
    contentType.includes('application/json') ||
    contentType.includes('multipart/form-data')
  ) {
    return next();
  }

  return res.status(415).json({
    success: false,
    error: {
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Content-Type must be application/json.',
    },
  });
}

/**
 * Middleware: Enforces temporary soft-blocks applied by automated abuse detection.
 */
export function softBlockMiddleware(req: Request, res: Response, next: NextFunction) {
  if (envConfig.nodeEnv === 'test' && !req.headers['x-test-soft-block']) {
    return next();
  }
  const ip = getClientIp(req);
  const status = securityMonitor.isIpSoftBlocked(ip);
  if (status.blocked) {
    return res.status(429).json({
      success: false,
      error: {
        code: 'TEMPORARILY_RESTRICTED',
        message: 'Too many suspicious requests. Please try again later.',
        retryAfterSeconds: status.retryAfterSeconds,
      },
    });
  }
  next();
}
