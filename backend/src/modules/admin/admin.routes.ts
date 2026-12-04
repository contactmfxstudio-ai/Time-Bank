import { Router } from 'express';
import { z } from 'zod';
import {
  actionAdminReport,
  createAdminCategory,
  createAdminSkill,
  getAdminAuditLog,
  getAdminBookings,
  getAdminDashboard,
  getAdminDisputes,
  getAdminReports,
  getAdminSkills,
  getAdminTransactions,
  getAdminUsers,
  patchAdminSkill,
  resolveAdminDispute,
  updateAdminUserStatus,
} from './admin.service.ts';

export function createAdminRouter(): Router {
  const router = Router();

  router.get('/dashboard', async (req, res, next) => {
    try {
      const data = await getAdminDashboard(req.tenantContext!.tenant);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/users', async (req, res, next) => {
    try {
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      const users = await getAdminUsers(req.tenantContext!.tenant.id, search);
      res.status(200).json(users);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/users/:userId/status', async (req, res, next) => {
    try {
      const userId = z.string().trim().min(1).max(80).parse(req.params.userId);
      const updated = await updateAdminUserStatus(
        req.tenantContext!.tenant,
        req.auth!.user,
        userId,
        req.body
      );
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/skills', async (req, res, next) => {
    try {
      const data = await getAdminSkills(req.tenantContext!.tenant.id);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/categories', async (req, res, next) => {
    try {
      const cat = await createAdminCategory(
        req.tenantContext!.tenant.id,
        req.auth!.user,
        req.body
      );
      res.status(201).json(cat);
    } catch (err) {
      next(err);
    }
  });

  router.post('/skills', async (req, res, next) => {
    try {
      const skill = await createAdminSkill(
        req.tenantContext!.tenant.id,
        req.auth!.user,
        req.body
      );
      res.status(201).json(skill);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/skills/:skillId', async (req, res, next) => {
    try {
      const skillId = z.string().trim().min(1).max(80).parse(req.params.skillId);
      const updated = await patchAdminSkill(
        req.tenantContext!.tenant.id,
        req.auth!.user,
        skillId,
        req.body
      );
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/bookings', async (req, res, next) => {
    try {
      const list = await getAdminBookings(req.tenantContext!.tenant.id, req.query);
      res.status(200).json(list);
    } catch (err) {
      next(err);
    }
  });

  router.get('/transactions', async (req, res, next) => {
    try {
      const list = await getAdminTransactions(req.tenantContext!.tenant.id, req.query);
      res.status(200).json(list);
    } catch (err) {
      next(err);
    }
  });

  router.get('/disputes', async (req, res, next) => {
    try {
      const list = await getAdminDisputes(req.tenantContext!.tenant.id);
      res.status(200).json(list);
    } catch (err) {
      next(err);
    }
  });

  router.post('/disputes/:disputeId/resolve', async (req, res, next) => {
    try {
      const disputeId = z.string().trim().min(1).max(80).parse(req.params.disputeId);
      const resolved = await resolveAdminDispute(
        req.tenantContext!.tenant,
        req.auth!.user,
        disputeId,
        req.body
      );
      res.status(200).json(resolved);
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports', async (req, res, next) => {
    try {
      const list = await getAdminReports(req.tenantContext!.tenant.id);
      res.status(200).json(list);
    } catch (err) {
      next(err);
    }
  });

  router.post('/reports/:reportId/action', async (req, res, next) => {
    try {
      const reportId = z.string().trim().min(1).max(80).parse(req.params.reportId);
      const updated = await actionAdminReport(
        req.tenantContext!.tenant,
        req.auth!.user,
        reportId,
        req.body
      );
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit', async (req, res, next) => {
    try {
      const log = await getAdminAuditLog(req.tenantContext!.tenant.id);
      res.status(200).json(log);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
