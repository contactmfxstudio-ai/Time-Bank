import { Router } from 'express';
import { z } from 'zod';
import { SkillCategoryModel, SkillItemModel } from '../tenants/tenant.models.ts';
import { buildTeacherExploreResult, getMemberTeacherDetail } from './discovery.service.ts';

export function createDiscoveryRouter(): Router {
  const router = Router();

  router.get('/explore', async (req, res, next) => {
    try {
      const { tenant } = req.tenantContext!;
      const result = await buildTeacherExploreResult(tenant.id, req.auth!.userId, req.query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/categories', async (req, res, next) => {
    try {
      const { tenant } = req.tenantContext!;
      const [categories, skills] = await Promise.all([
        SkillCategoryModel.find({ tenantId: tenant.id, active: true }).lean(),
        SkillItemModel.find({ tenantId: tenant.id, active: true }).lean(),
      ]);
      res.status(200).json({
        categories: categories.map((c) => ({
          id: c.id,
          tenantId: c.tenantId,
          name: c.name,
          active: c.active,
        })),
        skills: skills.map((s) => ({
          id: s.id,
          tenantId: s.tenantId,
          categoryId: s.categoryId,
          categoryName: s.categoryName,
          name: s.name,
          active: s.active,
          teacherCount: s.teacherCount,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/members/:userId', async (req, res, next) => {
    try {
      const { tenant } = req.tenantContext!;
      const targetUserId = z.string().trim().min(1).max(80).parse(req.params.userId);
      const detail = await getMemberTeacherDetail(
        tenant.id,
        tenant.name,
        req.auth!.userId,
        targetUserId
      );
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
