import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env.ts';
import { AppError } from './errorHandler.ts';

export const SESSION_COOKIE_NAME = 'tb_sid';
export const CSRF_COOKIE_NAME = 'tb_csrf_key';

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function getBindingKey(req: Request): string | null {
  const sid = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof sid === 'string' && sid.length >= 16) {
    return `sid:${sha256Hex(sid)}`;
  }
  const anonKey = req.cookies?.[CSRF_COOKIE_NAME];
  if (typeof anonKey === 'string' && anonKey.length >= 16) {
    return `anon:${anonKey}`;
  }
  return null;
}

function signCsrfToken(bindingKey: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(bindingKey, 'utf8').digest('base64url');
}

export function setCsrfCookie(res: Response, config: AppConfig, value: string): void {
  res.cookie(CSRF_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  });
}

export function createCsrfController(config: AppConfig) {
  return function issueCsrfToken(req: Request, res: Response): void {
    let bindingKey = getBindingKey(req);
    if (!bindingKey) {
      const freshKey = crypto.randomBytes(24).toString('base64url');
      setCsrfCookie(res, config, freshKey);
      bindingKey = `anon:${freshKey}`;
    }
    const csrfToken = signCsrfToken(bindingKey, config.csrfSecret);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ csrfToken });
  };
}

function isAllowedOriginHeader(req: Request, config: AppConfig): boolean {
  const origin = req.header('origin');
  const referer = req.header('referer');

  // Non-browser API clients (e.g. curl/Supertest without Origin) rely on the HMAC + HttpOnly cookie check.
  if (!origin && !referer) {
    return true;
  }

  const host = req.get('host');
  const allowed = new Set<string>(config.corsOrigins);
  if (host) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }

  if (origin) {
    return allowed.has(origin);
  }

  if (referer) {
    try {
      const parsed = new URL(referer);
      return allowed.has(parsed.origin);
    } catch {
      return false;
    }
  }

  return false;
}

export function createCsrfProtection(config: AppConfig) {
  return function verifyCsrf(req: Request, _res: Response, next: NextFunction): void {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    if (!isAllowedOriginHeader(req, config)) {
      next(
        new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Cross-origin state-changing request rejected by CSRF origin check.',
        })
      );
      return;
    }

    const headerToken = req.header('x-csrf-token');
    const bindingKey = getBindingKey(req);
    if (!headerToken || !bindingKey) {
      next(
        new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Missing or expired CSRF protection token. Refresh and retry.',
        })
      );
      return;
    }

    const expected = signCsrfToken(bindingKey, config.csrfSecret);
    const providedBuf = Buffer.from(headerToken, 'utf8');
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      next(
        new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Invalid CSRF protection token. Refresh and retry.',
        })
      );
      return;
    }

    next();
  };
}
