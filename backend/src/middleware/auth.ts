import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env.ts';
import { AuthSessionModel, canUsePasswordSession, toPublicUserIdentity, UserModel } from '../modules/auth/auth.models.ts';
import { clearSessionCookie } from '../modules/auth/auth.service.ts';
import { TenantMembershipModel, toMembershipDto } from '../modules/tenants/tenant.models.ts';
import { SESSION_COOKIE_NAME, sha256Hex } from './csrf.ts';
import { AppError } from './errorHandler.ts';

export function createOptionalAuthMiddleware(config: AppConfig) {
  return async function attachOptionalAuth(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const rawSid = req.cookies?.[SESSION_COOKIE_NAME];
      if (typeof rawSid !== 'string' || rawSid.length < 16) {
        next();
        return;
      }

      const sidHash = sha256Hex(rawSid);
      const session = await AuthSessionModel.findOne({ sidHash });
      if (!session) {
        clearSessionCookie(res, config);
        req.sessionExpired = true;
        next();
        return;
      }

      const nowMs = Date.now();
      if (nowMs > session.expiresAt.getTime() || nowMs > session.idleExpiresAt.getTime()) {
        await AuthSessionModel.deleteOne({ sidHash });
        clearSessionCookie(res, config);
        req.sessionExpired = true;
        next();
        return;
      }

      const user = await UserModel.findOne({ id: session.userId }).lean();
      if (!user) {
        await AuthSessionModel.deleteOne({ sidHash });
        clearSessionCookie(res, config);
        next();
        return;
      }

      const membershipDocs = await TenantMembershipModel.find({ userId: user.id }).lean();
      const memberships = membershipDocs.map(toMembershipDto);
      if (!canUsePasswordSession(user, memberships, config.nodeEnv === 'production')) {
        await AuthSessionModel.deleteOne({ sidHash });
        clearSessionCookie(res, config);
        next();
        return;
      }

      if (
        user.platformRole !== 'platform_operator' &&
        (memberships.length === 0 || memberships.every((m) => m.status === 'suspended'))
      ) {
        await AuthSessionModel.deleteOne({ sidHash });
        clearSessionCookie(res, config);
        req.suspendedAccount = true;
        next();
        return;
      }

      const nextIdle = new Date(
        Math.min(nowMs + config.sessionIdleMinutes * 60_000, session.expiresAt.getTime())
      );
      if (nextIdle.getTime() - session.idleExpiresAt.getTime() > 5_000 || session.idleExpiresAt < nextIdle) {
        session.idleExpiresAt = nextIdle;
        await session.save();
      }

      const activeValid =
        session.activeTenantSlug &&
        memberships.some((m) => m.tenantSlug === session.activeTenantSlug && m.status === 'active')
          ? session.activeTenantSlug
          : memberships.find((m) => m.status === 'active')?.tenantSlug ?? null;

      req.auth = {
        sid: rawSid,
        sidHash,
        userId: user.id,
        user: toPublicUserIdentity(user),
        platformRole: user.platformRole,
        memberships,
        activeTenantSlug: activeValid,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    if (req.suspendedAccount) {
      next(
        new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Your account membership has been suspended. Please contact community support.',
        })
      );
      return;
    }
    if (req.sessionExpired) {
      next(
        new AppError({
          status: 401,
          code: 'SESSION_EXPIRED',
          message: 'Your session has expired. Please sign in again.',
        })
      );
      return;
    }
    next(
      new AppError({
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in.',
      })
    );
    return;
  }
  next();
}
