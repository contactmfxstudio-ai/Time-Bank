import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorPayload } from '../../../src/types/domain.ts';

export type ErrorCode = ApiErrorPayload['code'];

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: Record<string, string>;

  constructor(params: {
    status: number;
    code: ErrorCode;
    message: string;
    details?: Record<string, string>;
  }) {
    super(params.message);
    this.name = 'AppError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
  }
}

export function formatZodError(err: ZodError): Record<string, string> {
  const details: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : 'body';
    if (!details[key]) {
      details[key] = issue.message;
    }
  }
  return details;
}

export function notFoundApiHandler(req: Request, _res: Response, next: NextFunction): void {
  next(
    new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: `API route not found or not implemented in Phase 1: ${req.method} ${req.path}`,
    })
  );
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) {
    return;
  }

  if (err instanceof AppError) {
    const payload: { code: ErrorCode; message: string; details?: Record<string, string> } = {
      code: err.code,
      message: err.message,
    };
    if (err.details && Object.keys(err.details).length > 0) {
      payload.details = err.details;
    }
    res.status(err.status).json(payload);
    return;
  }

  if (err instanceof ZodError) {
    res.status(422).json({
      code: 'VALIDATION_ERROR',
      message: 'Please fix the highlighted validation errors.',
      details: formatZodError(err),
    });
    return;
  }

  // Handle malformed JSON bodies from express.json()
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Malformed JSON request body.',
    });
    return;
  }

  // Handle MongoDB duplicate key errors cleanly without leaking schema internals
  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  ) {
    res.status(409).json({
      code: 'CONFLICT',
      message: 'A record with this unique identifier already exists.',
    });
    return;
  }

  req.log?.error({ err, requestId: req.requestId }, 'Unhandled server error');

  res.status(500).json({
    code: 'NOT_FOUND',
    message: 'An unexpected internal server error occurred. Please try again.',
  });
}
