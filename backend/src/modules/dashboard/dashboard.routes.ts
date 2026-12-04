import { Router } from 'express';
import { getMemberDashboard } from './dashboard.service.ts';

export function createDashboardRouter(): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const data = await getMemberDashboard(req.tenantContext!.tenant, req.auth!.userId);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
