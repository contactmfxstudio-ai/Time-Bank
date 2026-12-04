import { Router } from 'express';
import { z } from 'zod';
import {
  addAvailabilitySlot,
  addOfferedSkill,
  addWantedSkill,
  getBlockedMembers,
  getMyProfile,
  removeAvailabilitySlot,
  removeOfferedSkill,
  removeWantedSkill,
  setMemberBlock,
  updateMyProfile,
} from './member.service.ts';

export function createProfileRouter(): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const profile = await getMyProfile(req.tenantContext!.tenant.id, req.auth!.userId);
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/', async (req, res, next) => {
    try {
      const profile = await updateMyProfile(
        req.tenantContext!.tenant.id,
        req.auth!.userId,
        req.body
      );
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.post('/offered-skills', async (req, res, next) => {
    try {
      const profile = await addOfferedSkill(
        req.tenantContext!.tenant.id,
        req.auth!.userId,
        req.body
      );
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/offered-skills/:offeredSkillId', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.offeredSkillId);
      const profile = await removeOfferedSkill(req.tenantContext!.tenant.id, req.auth!.userId, id);
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.post('/wanted-skills', async (req, res, next) => {
    try {
      const profile = await addWantedSkill(
        req.tenantContext!.tenant.id,
        req.auth!.userId,
        req.body
      );
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/wanted-skills/:wantedSkillId', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.wantedSkillId);
      const profile = await removeWantedSkill(req.tenantContext!.tenant.id, req.auth!.userId, id);
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.post('/availability', async (req, res, next) => {
    try {
      const profile = await addAvailabilitySlot(
        req.tenantContext!.tenant.id,
        req.auth!.userId,
        req.body
      );
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/availability/:slotId', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.slotId);
      const profile = await removeAvailabilitySlot(
        req.tenantContext!.tenant.id,
        req.auth!.userId,
        id
      );
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.get('/blocked', async (req, res, next) => {
    try {
      const list = await getBlockedMembers(req.tenantContext!.tenant.id, req.auth!.userId);
      res.status(200).json(list);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createMemberBlockRouter(): Router {
  const router = Router({ mergeParams: true });

  router.post('/:userId/block', async (req, res, next) => {
    try {
      const targetId = z.string().trim().min(1).max(80).parse(req.params.userId);
      await setMemberBlock(req.tenantContext!.tenant.id, req.auth!.userId, targetId, true);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:userId/block', async (req, res, next) => {
    try {
      const targetId = z.string().trim().min(1).max(80).parse(req.params.userId);
      await setMemberBlock(req.tenantContext!.tenant.id, req.auth!.userId, targetId, false);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
