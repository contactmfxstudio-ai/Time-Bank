import { Router } from 'express';
import { listMyReports, submitSafetyReport, submitSupportTicket } from './moderation.service.ts';

export function createReportsRouter(): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const list = await listMyReports(req.tenantContext!.tenant.id, req.auth!.userId);
      res.status(200).json(list);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const rep = await submitSafetyReport(
        req.tenantContext!.tenant,
        req.auth!.user,
        req.body
      );
      res.status(201).json(rep);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createSupportRouter(): Router {
  const router = Router();

  router.post('/', async (req, res, next) => {
    try {
      const ticket = await submitSupportTicket(req.tenantContext!.tenant.id, req.body);
      res.status(201).json(ticket);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
