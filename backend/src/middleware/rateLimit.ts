import rateLimit from 'express-rate-limit';
import type { Request, Response } from 'express';

function sendRateLimitError(_req: Request, res: Response): void {
  res.status(429).json({
    code: 'RATE_LIMITED',
    message: 'Too many requests from this client. Please wait a moment and try again.',
  });
}

export function createLoginRateLimiter(disabled = false) {
  if (disabled) {
    return (_req: Request, _res: Response, next: () => void) => next();
  }
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: sendRateLimitError,
  });
}

export function createAuthWriteRateLimiter(disabled = false) {
  if (disabled) {
    return (_req: Request, _res: Response, next: () => void) => next();
  }
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: sendRateLimitError,
  });
}

export function createAuthReadRateLimiter(disabled = false) {
  if (disabled) {
    return (_req: Request, _res: Response, next: () => void) => next();
  }
  return rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: sendRateLimitError,
  });
}
