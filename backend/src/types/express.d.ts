import type { PlatformRole, TenantConfig, TenantMembership, UserIdentity } from '../../../src/types/domain.ts';

export interface AuthRequestContext {
  sid: string;
  sidHash: string;
  userId: string;
  user: UserIdentity;
  platformRole: PlatformRole;
  memberships: TenantMembership[];
  activeTenantSlug: string | null;
}

export interface TenantRequestContext {
  tenant: TenantConfig;
  membership: TenantMembership;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      auth?: AuthRequestContext;
      sessionExpired?: boolean;
      suspendedAccount?: boolean;
      tenantContext?: TenantRequestContext;
    }
  }
}

export {};
