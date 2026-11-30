import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';

declare global {
  namespace Express {
    interface Request {
      correlationId?: string;
    }
  }
}

/**
 * Middleware to generate or forward distributed tracing correlation IDs.
 * Ensures every incoming request and outgoing response has a unique traceable ID.
 */
export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.headers['x-correlation-id'] as string;
  const correlationId = (incoming && typeof incoming === 'string' && incoming.trim().length > 0)
    ? incoming.trim()
    : randomUUID();

  req.correlationId = correlationId;
  res.setHeader('X-Correlation-ID', correlationId);
  next();
}
