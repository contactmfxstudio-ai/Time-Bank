import { Router } from 'express';
import { z } from 'zod';
import {
  getElevatedBookingDetail,
  getOpsOverview,
  provisionTenant,
  requestElevatedAccess,
  updateTenantStatus,
} from './ops.service.ts';

export function createOpsRouter(): Router {
  const router = Router();

  router.get('/overview', async (_req, res, next) => {
    try {
      const overview = await getOpsOverview();
      res.status(200).json(overview);
    } catch (err) {
      next(err);
    }
  });

  router.post('/tenants', async (req, res, next) => {
    try {
      const tenant = await provisionTenant(req.auth!.user, req.body);
      res.status(201).json(tenant);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/tenants/:slug/status', async (req, res, next) => {
    try {
      const slug = z.string().trim().min(1).max(80).parse(req.params.slug);
      const updated = await updateTenantStatus(req.auth!.user, slug, req.body);
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/elevate', async (req, res, next) => {
    try {
      const grant = await requestElevatedAccess(req.auth!.user, req.body);
      res.status(201).json(grant);
    } catch (err) {
      next(err);
    }
  });

  router.get('/t/:slug/bookings/:bookingId', async (req, res, next) => {
    try {
      const slug = z.string().trim().min(1).max(80).parse(req.params.slug);
      const bookingId = z.string().trim().min(1).max(80).parse(req.params.bookingId);
      const grantId = z.string().trim().min(1).max(120).parse(req.query.grantId);
      const detail = await getElevatedBookingDetail(req.auth!.user, grantId, slug, bookingId);
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
