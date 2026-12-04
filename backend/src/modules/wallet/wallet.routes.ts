import { Router } from 'express';
import { getWalletPageData } from './wallet.service.ts';

export function createWalletRouter(): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const data = await getWalletPageData(
        req.tenantContext!.tenant.id,
        req.auth!.userId,
        req.query
      );
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
