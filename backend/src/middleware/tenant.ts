import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { recordAuditLog } from '../modules/moderation/audit.models.ts';
import {
  TenantMembershipModel,
  TenantModel,
  toMembershipDto,
  toTenantConfigDto,
} from '../modules/tenants/tenant.models.ts';
import type { PlatformRole, TenantRole } from '../../../src/types/domain.ts';
import { AppError } from './errorHandler.ts';

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9-]+$/);

export async function resolveTenantContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      next(
        new AppError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Authentication required. Please sign in.',
        })
      );
      return;
    }

    const parsedSlug = slugSchema.safeParse(req.params.slug);
    if (!parsedSlug.success) {
      next(
        new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Invalid community slug parameter.',
          details: { slug: 'Community slug must contain lowercase letters, numbers, or hyphens.' },
        })
      );
      return;
    }

    const slug = parsedSlug.data;
    const tenant = await TenantModel.findOne({ slug }).lean();
    if (!tenant) {
      next(
        new AppError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Community not found.',
        })
      );
      return;
    }

    const membership = await TenantMembershipModel.findOne({
      tenantId: tenant.id,
      userId: req.auth.userId,
    }).lean();

    if (!membership) {
      await recordAuditLog({
        tenantId: tenant.id,
        scope: 'tenant',
        actorId: req.auth.userId,
        actorName: req.auth.user.name,
        action: 'TENANT_ACCESS_DENIED',
        objectType: 'Tenant',
        objectId: tenant.slug,
        reason: 'Cross-tenant request rejected by server tenant boundary',
      });
      next(
        new AppError({
          status: 403,
          code: 'TENANT_ISOLATION_DENIED',
          message: `Access denied: your account does not belong to ${tenant.name}.`,
        })
      );
      return;
    }

    if (membership.status === 'suspended') {
      await recordAuditLog({
        tenantId: tenant.id,
        scope: 'tenant',
        actorId: req.auth.userId,
        actorName: req.auth.user.name,
        action: 'TENANT_ACCESS_DENIED',
        objectType: 'TenantMembership',
        objectId: req.auth.userId,
        reason: 'Suspended membership attempted access',
      });
      next(
        new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Your membership in this community has been suspended.',
        })
      );
      return;
    }

    if (tenant.status !== 'active' && req.auth.platformRole !== 'platform_operator') {
      next(
        new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: `${tenant.name} is currently paused.`,
        })
      );
      return;
    }

    req.tenantContext = {
      tenant: toTenantConfigDto(tenant),
      membership: toMembershipDto(membership),
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireTenantRole(role: TenantRole) {
  return function verifyTenantRole(req: Request, _res: Response, next: NextFunction): void {
    if (!req.tenantContext) {
      next(
        new AppError({
          status: 403,
          code: 'TENANT_ISOLATION_DENIED',
          message: 'Tenant context is required.',
        })
      );
      return;
    }
    if (req.tenantContext.membership.role !== role) {
      next(
        new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: `This action requires ${role.replace('_', ' ')} privileges in ${req.tenantContext.tenant.name}.`,
        })
      );
      return;
    }
    next();
  };
}

export function requirePlatformRole(role: PlatformRole) {
  return function verifyPlatformRole(req: Request, _res: Response, next: NextFunction): void {
    if (!req.auth) {
      next(
        new AppError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Authentication required. Please sign in.',
        })
      );
      return;
    }
    if (req.auth.platformRole !== role) {
      next(
        new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Platform operator privileges are required for this endpoint.',
        })
      );
      return;
    }
    next();
  };
}
