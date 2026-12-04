import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../middleware/errorHandler.ts';
import { TenantModel, toTenantConfigDto } from '../tenants/tenant.models.ts';
import { buildTeacherExploreResult, getPublicTeacherProfile } from './discovery.service.ts';

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9-]+$/);

export function createPublicRouter(): Router {
  const router = Router();

  router.get('/tenants', async (_req, res, next) => {
    try {
      const tenants = await TenantModel.find({ status: 'active' }).sort({ name: 1 }).lean();
      res.status(200).json(tenants.map(toTenantConfigDto));
    } catch (err) {
      next(err);
    }
  });

  router.get('/t/:slug/explore', async (req, res, next) => {
    try {
      const parsedSlug = slugSchema.safeParse(req.params.slug);
      if (!parsedSlug.success) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Invalid community slug.',
        });
      }
      const tenant = await TenantModel.findOne({
        slug: parsedSlug.data,
        status: 'active',
      }).lean();
      if (!tenant) {
        throw new AppError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Community not found.',
        });
      }
      const result = await buildTeacherExploreResult(tenant.id, null, req.query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/t/:slug/teachers/:userId', async (req, res, next) => {
    try {
      const parsedSlug = slugSchema.safeParse(req.params.slug);
      if (!parsedSlug.success) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Invalid community slug.',
        });
      }
      const userId = z.string().trim().min(1).max(80).parse(req.params.userId);
      const tenant = await TenantModel.findOne({
        slug: parsedSlug.data,
        status: 'active',
      }).lean();
      if (!tenant) {
        throw new AppError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Community not found.',
        });
      }
      const profile = await getPublicTeacherProfile(tenant.id, userId);
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
