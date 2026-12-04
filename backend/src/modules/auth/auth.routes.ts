import { Router } from 'express';
import type { AppConfig } from '../../config/env.ts';
import { requireAuth } from '../../middleware/auth.ts';
import { createCsrfController } from '../../middleware/csrf.ts';
import {
  createAuthReadRateLimiter,
  createAuthWriteRateLimiter,
  createLoginRateLimiter,
} from '../../middleware/rateLimit.ts';
import {
  loginWithPassword,
  logoutSession,
  registerMember,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
  switchActiveTenant,
  verifyEmailToken,
} from './auth.service.ts';

export function createAuthRouter(config: AppConfig): Router {
  const router = Router();
  const isTest = config.nodeEnv === 'test';
  const loginLimiter = createLoginRateLimiter(isTest);
  const authWriteLimiter = createAuthWriteRateLimiter(isTest);
  const readLimiter = createAuthReadRateLimiter(isTest);

  router.get('/csrf', readLimiter, createCsrfController(config));

  router.get('/session', readLimiter, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.auth) {
      res.status(200).json({
        authenticated: false,
        user: null,
        memberships: [],
        activeTenantSlug: null,
        ...(req.sessionExpired ? { sessionExpired: true } : {}),
      });
      return;
    }

    res.status(200).json({
      authenticated: true,
      user: req.auth.user,
      memberships: req.auth.memberships,
      activeTenantSlug: req.auth.activeTenantSlug,
    });
  });

  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const sessionState = await loginWithPassword(req, res, config, req.body);
      res.status(200).json(sessionState);
    } catch (err) {
      next(err);
    }
  });

  router.post('/register', authWriteLimiter, async (req, res, next) => {
    try {
      const result = await registerMember(config, req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/verify-email', authWriteLimiter, async (req, res, next) => {
    try {
      const result = await verifyEmailToken(req, res, config, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/resend-verification', authWriteLimiter, async (req, res, next) => {
    try {
      const result = await resendVerificationEmail(config, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', authWriteLimiter, async (req, res, next) => {
    try {
      const result = await requestPasswordReset(config, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', authWriteLimiter, async (req, res, next) => {
    try {
      const result = await resetPasswordWithToken(res, config, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      await logoutSession(req, res, config);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/session/tenant', requireAuth, async (req, res, next) => {
    try {
      const updated = await switchActiveTenant(req, req.body);
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
