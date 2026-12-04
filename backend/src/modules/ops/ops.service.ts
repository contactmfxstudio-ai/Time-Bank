import crypto from 'node:crypto';
import { z } from 'zod';
import { getLastWorkerRunUtc } from '../../jobs/bookingSweep.ts';
import { AppError } from '../../middleware/errorHandler.ts';
import { BookingModel, toBookingDto } from '../bookings/booking.models.ts';
import { BookingMessageModel, toBookingMessageDto } from '../bookings/message.models.ts';
import { AuditLogModel, recordAuditLog } from '../moderation/audit.models.ts';
import { DisputeModel, toDisputeDto } from '../moderation/moderation.models.ts';
import { TenantMembershipModel, TenantModel, toTenantConfigDto } from '../tenants/tenant.models.ts';
import { LedgerTransactionModel, WalletModel } from '../wallet/wallet.models.ts';
import { ElevatedAccessGrantModel, toElevatedGrantDto } from './ops.models.ts';
import type { BookingDetailResponse } from '../../../../src/api/client.ts';
import type {
  ElevatedAccessGrant,
  PlatformHealthSummary,
  PlatformTenantSummary,
  TenantConfig,
  UserIdentity,
} from '../../../../src/types/domain.ts';

export const provisionTenantSchema = z
  .object({
    name: z.string().trim().min(3, 'Tenant name must be at least 3 characters.').max(80),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(3, 'Tenant slug must be at least 3 characters.')
      .max(60)
      .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens.'),
    region: z.string().trim().min(1).max(80).default('India'),
    timezone: z.string().trim().min(1).max(80).default('Asia/Kolkata'),
  })
  .strict();

export const updateTenantStatusSchema = z
  .object({
    status: z.enum(['active', 'paused']),
    reason: z
      .string()
      .trim()
      .min(5, 'Operational reason required (min 5 chars).')
      .max(500),
  })
  .strict();

export const requestElevationSchema = z
  .object({
    tenantSlug: z.string().trim().min(1).max(80),
    reason: z
      .string()
      .trim()
      .min(10, 'Support elevation requires an explicit incident/ticket reason (min 10 characters).')
      .max(500),
  })
  .strict();

export async function getOpsOverview(): Promise<PlatformHealthSummary> {
  const [tenants, memberships, bookings, disputes, wallets, ledger, platformAudit] = await Promise.all([
    TenantModel.find({}).sort({ createdAtUtc: 1 }).lean(),
    TenantMembershipModel.find({}).select('tenantId').lean(),
    BookingModel.find({ status: { $in: ['Requested', 'Scheduled', 'Delivered'] } })
      .select('tenantId')
      .lean(),
    DisputeModel.find({ status: { $ne: 'Resolved' } }).select('tenantId').lean(),
    WalletModel.find({}).lean(),
    LedgerTransactionModel.find({}).lean(),
    AuditLogModel.find({ scope: 'platform' }).sort({ createdAtUtc: -1 }).limit(100).lean(),
  ]);

  const ledgerByWallet = new Map<string, { avail: number; held: number }>();
  for (const tx of ledger) {
    const key = `${tx.tenantId}:${tx.userId}`;
    const cur = ledgerByWallet.get(key) ?? { avail: 0, held: 0 };
    cur.avail += tx.availableDeltaHundredths;
    cur.held += tx.heldDeltaHundredths;
    ledgerByWallet.set(key, cur);
  }
  let reconciliationMismatchCount = 0;
  for (const w of wallets) {
    const sum = ledgerByWallet.get(`${w.tenantId}:${w.userId}`) ?? { avail: 0, held: 0 };
    if (sum.avail !== w.availableHundredths || sum.held !== w.heldHundredths) {
      reconciliationMismatchCount += 1;
    }
  }

  const tenantSummaries: PlatformTenantSummary[] = tenants.map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    region: t.region,
    timezone: t.timezone,
    status: t.status,
    memberCount: memberships.filter((m) => m.tenantId === t.id).length,
    activeBookingsCount: bookings.filter((b) => b.tenantId === t.id).length,
    openDisputesCount: disputes.filter((d) => d.tenantId === t.id).length,
    createdAtUtc: t.createdAtUtc,
  }));

  return {
    apiStatus: reconciliationMismatchCount === 0 ? 'healthy' : 'degraded',
    workerLastRunUtc: getLastWorkerRunUtc(),
    outboxQueueDepth: 0,
    emailFailureCount24h: 0,
    reconciliationMismatchCount,
    http5xxCount24h: 0,
    tenants: tenantSummaries,
    platformAuditLog: platformAudit.map((a) => ({
      id: a.id,
      ...(a.tenantId ? { tenantId: a.tenantId } : {}),
      scope: a.scope,
      actorId: a.actorId,
      actorName: a.actorName,
      action: a.action,
      objectType: a.objectType,
      objectId: a.objectId,
      ...(a.beforeValue ? { beforeValue: a.beforeValue } : {}),
      ...(a.afterValue ? { afterValue: a.afterValue } : {}),
      ...(a.reason ? { reason: a.reason } : {}),
      createdAtUtc: a.createdAtUtc,
    })),
  };
}

export async function provisionTenant(
  operator: UserIdentity,
  rawBody: unknown
): Promise<TenantConfig> {
  const input = provisionTenantSchema.parse(rawBody);
  const existing = await TenantModel.findOne({ slug: input.slug }).lean();
  if (existing) {
    throw new AppError({ status: 409, code: 'CONFLICT', message: 'Tenant slug already exists.' });
  }

  const tenant: TenantConfig = {
    id: `tenant-${crypto.randomUUID().slice(0, 8)}`,
    slug: input.slug,
    name: input.name,
    region: input.region,
    timezone: input.timezone,
    status: 'active',
    signupBonusHundredths: 200,
    expiryHours: 48,
    cancellationWindowHours: 24,
    minDurationMinutes: 30,
    maxDurationMinutes: 120,
    createdAtUtc: new Date().toISOString(),
  };

  await TenantModel.create(tenant);
  await recordAuditLog({
    scope: 'platform',
    actorId: operator.id,
    actorName: operator.name,
    action: 'TENANT_PROVISIONED',
    objectType: 'Tenant',
    objectId: tenant.slug,
    afterValue: 'active',
    reason: `Provisioned ${tenant.name} (${tenant.region})`,
  });

  return tenant;
}

export async function updateTenantStatus(
  operator: UserIdentity,
  slug: string,
  rawBody: unknown
): Promise<TenantConfig> {
  const input = updateTenantStatusSchema.parse(rawBody);
  const tenant = await TenantModel.findOne({ slug });
  if (!tenant) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Tenant not found.' });
  }
  const prev = tenant.status;
  tenant.status = input.status;
  await tenant.save();

  await recordAuditLog({
    scope: 'platform',
    actorId: operator.id,
    actorName: operator.name,
    action: 'TENANT_STATUS_CHANGED',
    objectType: 'Tenant',
    objectId: tenant.slug,
    beforeValue: prev,
    afterValue: input.status,
    reason: input.reason,
  });

  return toTenantConfigDto(tenant.toObject());
}

export async function requestElevatedAccess(
  operator: UserIdentity,
  rawBody: unknown
): Promise<ElevatedAccessGrant> {
  const input = requestElevationSchema.parse(rawBody);
  const tenant = await TenantModel.findOne({ slug: input.tenantSlug }).lean();
  if (!tenant) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Target tenant not found.' });
  }

  const grant: ElevatedAccessGrant = {
    id: `grant-${crypto.randomUUID()}`,
    operatorId: operator.id,
    operatorName: operator.name,
    tenantSlug: tenant.slug,
    reason: input.reason,
    grantedAtUtc: new Date().toISOString(),
    expiresAtUtc: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
  };

  await ElevatedAccessGrantModel.create(grant);
  await recordAuditLog({
    scope: 'platform',
    actorId: operator.id,
    actorName: operator.name,
    action: 'SUPPORT_ELEVATION_GRANTED',
    objectType: 'Tenant',
    objectId: tenant.slug,
    afterValue: `Expires in 30m (${grant.id})`,
    reason: input.reason,
  });

  return grant;
}

export async function getElevatedBookingDetail(
  operator: UserIdentity,
  grantId: string,
  tenantSlug: string,
  bookingId: string
): Promise<BookingDetailResponse> {
  const grantDoc = await ElevatedAccessGrantModel.findOne({
    id: grantId,
    operatorId: operator.id,
    tenantSlug,
  }).lean();

  if (!grantDoc || new Date(grantDoc.expiresAtUtc).getTime() <= Date.now()) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Valid, unexpired support elevation grant required to inspect private tenant records.',
    });
  }
  const grant = toElevatedGrantDto(grantDoc);

  const tenant = await TenantModel.findOne({ slug: tenantSlug }).lean();
  if (!tenant) {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Booking not found in target tenant.',
    });
  }

  const bk = await BookingModel.findOne({
    tenantId: tenant.id,
    $or: [{ id: bookingId }, { referenceCode: bookingId }],
  }).lean();
  if (!bk) {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Booking not found in target tenant.',
    });
  }

  const [disputeDoc, messageDocs] = await Promise.all([
    DisputeModel.findOne({ bookingId: bk.id, tenantId: tenant.id }).lean(),
    BookingMessageModel.find({ bookingId: bk.id, tenantId: tenant.id })
      .sort({ createdAtUtc: 1 })
      .lean(),
  ]);

  await recordAuditLog({
    scope: 'platform',
    actorId: operator.id,
    actorName: operator.name,
    action: 'ELEVATED_RECORD_INSPECTED',
    objectType: 'Booking',
    objectId: `${tenant.slug}/${bk.referenceCode}`,
    reason: grant.reason,
  });

  return {
    booking: toBookingDto(bk),
    messages: messageDocs.map(toBookingMessageDto),
    dispute: disputeDoc ? toDisputeDto(disputeDoc) : null,
    reviews: [],
    canReview: false,
    viewerRole: 'admin',
    partnerProfile: {
      userId: bk.teacherId,
      name: bk.teacherName,
      timezone: tenant.timezone,
      reliabilityLabel: 'Verified',
    },
  };
}
