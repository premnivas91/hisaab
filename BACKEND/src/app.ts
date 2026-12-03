import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { ApiConfig } from './config/env';
import { ApiErrorResponse, ApiSuccessResponse, HealthResponse } from '@hisaab/contracts';
import { APP_CONFIG } from '@hisaab/config';
import { createV1Router } from './routes/v1';
import { correlationIdMiddleware } from './middleware/correlationId';
import { generalApiLimiter } from './middleware/rateLimit';
import {
  hppProtectionMiddleware,
  nosqlSanitizeMiddleware,
  softBlockMiddleware,
  strictContentTypeMiddleware,
} from './middleware/securityHardening';

export function createApp(config: ApiConfig) {
  const app = express();

  app.set('trust proxy', config.trustProxy ?? false);
  app.disable('x-powered-by');
  app.use(correlationIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
        },
      },
      hsts:
        config.nodeEnv === 'production'
          ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
          : false,
      referrerPolicy: { policy: 'no-referrer' },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        // Native mobile requests (Android / iOS) do not send Origin header
        if (!origin) return callback(null, true);
        if (config.nodeEnv !== 'production') {
          // Allow local web development ports or configured origins
          if (
            origin.startsWith('http://localhost:') ||
            origin.startsWith('http://127.0.0.1:') ||
            config.corsOrigins.includes(origin)
          ) {
            return callback(null, true);
          }
          return callback(null, true);
        }
        if (config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Cross-Origin Request Blocked by CORS'));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(strictContentTypeMiddleware);
  app.use(express.json({ limit: '512kb' }));
  app.use(hppProtectionMiddleware);
  app.use(nosqlSanitizeMiddleware);
  app.use(softBlockMiddleware);

  // Safe request logger (never logs Authorization, passwords, or payload bodies)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      const cid = req.correlationId ? ` [cid:${req.correlationId.slice(0, 8)}]` : '';
      const safeLog = `[API]${cid} ${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`;
      console.log(safeLog);
    });
    next();
  });

  // Root health endpoint
  app.get('/health', (_req: Request, res: Response<ApiSuccessResponse<HealthResponse>>) => {
    res.status(200).json({
      success: true,
      data: {
        service: APP_CONFIG.name,
        status: 'healthy',
        environment: config.nodeEnv,
        timestamp: new Date().toISOString(),
        version: '1.0.0',
      },
    });
  });

  // Versioned API routes under /api/v1
  app.use('/api/v1', generalApiLimiter, createV1Router(config));

  // Centralized 404 handler
  app.use((req: Request, res: Response<ApiErrorResponse>) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Endpoint ${req.method} ${req.originalUrl} not found`,
      },
    });
  });

  // Centralized Error handler
  app.use((err: Error, req: Request, res: Response<ApiErrorResponse>, _next: NextFunction) => {
    const isProd = config.nodeEnv === 'production';
    if (!isProd) {
      console.error(`[API Error][${req.correlationId || 'no-cid'}]`, err.message);
    }
    const isCorsError = err.message.includes('CORS');
    res.status(isCorsError ? 403 : 500).json({
      success: false,
      error: {
        code: isCorsError ? 'FORBIDDEN' : 'INTERNAL_SERVER_ERROR',
        message: isProd && !isCorsError ? 'An internal server error occurred' : err.message,
      },
    });
  });

  return app;
}
