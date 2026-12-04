import { Router } from 'express';
import { z } from 'zod';
import { NotificationModel, toNotificationDto } from './notification.models.ts';

export function createNotificationsRouter(): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const { tenant } = req.tenantContext!;
      const userId = req.auth!.userId;

      const items = await NotificationModel.find({
        tenantId: tenant.id,
        userId,
      })
        .sort({ createdAtUtc: -1 })
        .limit(50)
        .lean();

      res.status(200).json(items.map(toNotificationDto));
    } catch (err) {
      next(err);
    }
  });

  router.post('/read-all', async (req, res, next) => {
    try {
      const { tenant } = req.tenantContext!;
      await NotificationModel.updateMany(
        { tenantId: tenant.id, userId: req.auth!.userId, read: false },
        { $set: { read: true } }
      );
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/read', async (req, res, next) => {
    try {
      const { tenant } = req.tenantContext!;
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      await NotificationModel.updateOne(
        { id, tenantId: tenant.id, userId: req.auth!.userId },
        { $set: { read: true } }
      );
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
