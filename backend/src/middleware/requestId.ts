import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { pinoHttp } from 'pino-http';
import type { AppLogger } from '../config/logger.ts';

export function attachRequestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId =
    incoming && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

export function createHttpLoggerMiddleware(logger: AppLogger) {
  return pinoHttp({
    logger,
    genReqId: (req) => (req as Request).requestId ?? crypto.randomUUID(),
    customProps: (req) => {
      const expressReq = req as Request;
      return {
        requestId: expressReq.requestId,
        userId: expressReq.auth?.userId,
        tenantSlug: expressReq.tenantContext?.tenant.slug,
      };
    },
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
  });
}
