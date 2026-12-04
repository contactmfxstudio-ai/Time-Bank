import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../middleware/errorHandler.ts';
import { formatCredits } from '../../utils/format.ts';
import { UserModel } from '../auth/auth.models.ts';
import { BookingModel, toBookingDto } from '../bookings/booking.models.ts';
import { MemberProfileModel } from '../members/member.models.ts';
import { AuditLogModel, recordAuditLog } from '../moderation/audit.models.ts';
import {
  DisputeModel,
  SafetyReportModel,
  toDisputeDto,
  toSafetyReportDto,
} from '../moderation/moderation.models.ts';
import { recalculateProfileRatings } from '../moderation/moderation.service.ts';
import { ReviewModel } from '../moderation/review.models.ts';
import {
  SkillCategoryModel,
  SkillItemModel,
  TenantMembershipModel,
} from '../tenants/tenant.models.ts';
import { IdempotencyModel } from '../wallet/idempotency.models.ts';
import { LedgerTransactionModel, WalletModel } from '../wallet/wallet.models.ts';
import {
  applyWalletDeltaInSession,
  pushNotificationInSession,
  toLedgerTransactionDto,
} from '../wallet/wallet.service.ts';
import type {
  AdminDashboardData,
  AdminMemberRecord,
  AuditLogEntry,
  Booking,
  BookingStatus,
  DisputeCase,
  LedgerEntryType,
  LedgerTransaction,
  SafetyReport,
  SkillCategory,
  SkillItem,
  TenantConfig,
  UserIdentity,
} from '../../../../src/types/domain.ts';

export const updateUserStatusSchema = z
  .object({
    status: z.enum(['active', 'suspended']),
    reason: z
      .string()
      .trim()
      .min(5, 'A written reason (min 5 characters) is required for suspension or reactivation.')
      .max(500),
  })
  .strict();

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(2, 'Category name is too short.').max(80),
  })
  .strict();

export const createSkillSchema = z
  .object({
    categoryId: z.string().trim().min(1).max(80),
    name: z.string().trim().min(2, 'Skill name too short.').max(80),
  })
  .strict();

export const patchSkillSchema = z
  .object({
    name: z.string().trim().min(2, 'Invalid skill name.').max(80).optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((v) => v.name !== undefined || v.active !== undefined, {
    message: 'Provide skill name or active flag to update.',
  });

export const adminBookingsQuerySchema = z.object({
  status: z
    .enum([
      'all',
      'Requested',
      'Scheduled',
      'Delivered',
      'Completed',
      'Declined',
      'Expired',
      'Cancelled',
      'Disputed',
      'Resolved',
    ])
    .optional(),
  q: z.string().trim().max(100).optional(),
});

export const adminTransactionsQuerySchema = z.object({
  type: z
    .enum([
      'all',
      'signup_bonus',
      'hold',
      'release',
      'refund',
      'earn',
      'spend',
      'penalty',
      'admin_adjustment',
    ])
    .optional(),
  q: z.string().trim().max(100).optional(),
});

export const resolveDisputeSchema = z
  .object({
    resolution: z.enum(['release_to_teacher', 'refund_learner', 'split_equal']),
    reason: z
      .string()
      .trim()
      .min(10, 'A written audit reason (at least 10 characters) is required to resolve a dispute.')
      .max(1000),
    submissionKey: z.string().trim().min(4).max(120),
  })
  .strict();

export const actionReportSchema = z
  .object({
    action: z.enum(['dismiss', 'warn', 'remove_review', 'suspend_user']),
    note: z.string().trim().min(5, 'A moderation note (min 5 characters) is required.').max(1000),
  })
  .strict();

export async function getAdminDashboard(tenant: TenantConfig): Promise<AdminDashboardData> {
  const [memberships, bookings, wallets, ledger, openDisputes, openReports] = await Promise.all([
    TenantMembershipModel.find({ tenantId: tenant.id }).lean(),
    BookingModel.find({ tenantId: tenant.id }).lean(),
    WalletModel.find({ tenantId: tenant.id }).lean(),
    LedgerTransactionModel.find({ tenantId: tenant.id }).lean(),
    DisputeModel.find({ tenantId: tenant.id, status: { $ne: 'Resolved' } }).lean(),
    SafetyReportModel.find({ tenantId: tenant.id, status: 'Open' }).lean(),
  ]);

  const bookingsByStatus: Record<BookingStatus, number> = {
    Requested: 0,
    Scheduled: 0,
    Delivered: 0,
    Completed: 0,
    Declined: 0,
    Expired: 0,
    Cancelled: 0,
    Disputed: 0,
    Resolved: 0,
  };
  for (const b of bookings) {
    bookingsByStatus[b.status] += 1;
  }

  const completedHoursThisWeek =
    bookings
      .filter((b) => b.status === 'Completed')
      .reduce((acc, b) => acc + b.durationMinutes, 0) / 60;

  const creditsInCirculationHundredths = wallets.reduce(
    (acc, w) => acc + w.availableHundredths + w.heldHundredths,
    0
  );
  const creditsHeldHundredths = wallets.reduce((acc, w) => acc + w.heldHundredths, 0);

  const ledgerByUser = new Map<string, { avail: number; held: number }>();
  for (const tx of ledger) {
    const cur = ledgerByUser.get(tx.userId) ?? { avail: 0, held: 0 };
    cur.avail += tx.availableDeltaHundredths;
    cur.held += tx.heldDeltaHundredths;
    ledgerByUser.set(tx.userId, cur);
  }

  let reconciliationMismatchCount = 0;
  for (const w of wallets) {
    const sum = ledgerByUser.get(w.userId) ?? { avail: 0, held: 0 };
    if (sum.avail !== w.availableHundredths || sum.held !== w.heldHundredths) {
      reconciliationMismatchCount += 1;
    }
  }

  const nowMs = Date.now();
  const overdueDisputesCount = openDisputes.filter(
    (d) => nowMs - new Date(d.openedAtUtc).getTime() > 48 * 3600 * 1000
  ).length;

  const alerts: AdminDashboardData['alerts'] = [];
  if (overdueDisputesCount > 0) {
    alerts.push({
      id: 'al-sla',
      severity: 'error',
      message: `${overdueDisputesCount} open dispute(s) older than 2 business days — SLA attention needed.`,
    });
  } else if (openDisputes.length > 0) {
    alerts.push({
      id: 'al-disp',
      severity: 'warning',
      message: `${openDisputes.length} open dispute case(s) awaiting moderator resolution.`,
    });
  }
  if (openReports.length > 0) {
    alerts.push({
      id: 'al-rep',
      severity: 'info',
      message: `${openReports.length} open safety report(s) in moderation queue.`,
    });
  }

  return {
    tenant,
    totalMembers: memberships.length,
    verifiedMembers: memberships.length,
    activeMembers: memberships.filter((m) => m.status === 'active').length,
    suspendedMembers: memberships.filter((m) => m.status === 'suspended').length,
    bookingsByStatus,
    completedHoursThisWeek,
    creditsInCirculationHundredths,
    creditsHeldHundredths,
    openDisputesCount: openDisputes.length,
    overdueDisputesCount,
    openReportsCount: openReports.length,
    reconciliationMismatchCount,
    alerts,
  };
}

export async function getAdminUsers(
  tenantId: string,
  search?: string
): Promise<AdminMemberRecord[]> {
  const [memberships, profiles, wallets] = await Promise.all([
    TenantMembershipModel.find({ tenantId }).lean(),
    MemberProfileModel.find({ tenantId }).lean(),
    WalletModel.find({ tenantId }).lean(),
  ]);

  const userIds = memberships.map((m) => m.userId);
  const users = await UserModel.find({ id: { $in: userIds } }).lean();
  const userMap = new Map(users.map((u) => [u.id, u]));
  const profileMap = new Map(profiles.map((p) => [p.userId, p]));
  const walletMap = new Map(wallets.map((w) => [w.userId, w]));

  const q = (search ?? '').trim().toLowerCase();
  return memberships
    .map((m): AdminMemberRecord => {
      const u = userMap.get(m.userId);
      const p = profileMap.get(m.userId);
      const w = walletMap.get(m.userId);
      return {
        userId: m.userId,
        name: u?.name ?? p?.name ?? m.userId,
        email: u?.email ?? '',
        role: m.role,
        status: m.status,
        ...(m.suspensionReason ? { suspensionReason: m.suspensionReason } : {}),
        availableHundredths: w?.availableHundredths ?? 0,
        heldHundredths: w?.heldHundredths ?? 0,
        completedSessionsCount: p?.completedSessionsCount ?? 0,
        strikesLast90Days: p?.strikesLast90Days ?? 0,
        joinedAtUtc: m.joinedAtUtc,
      };
    })
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q));
}

export async function updateAdminUserStatus(
  tenant: TenantConfig,
  admin: UserIdentity,
  targetUserId: string,
  rawBody: unknown
): Promise<AdminMemberRecord> {
  const input = updateUserStatusSchema.parse(rawBody);

  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const membership = await TenantMembershipModel.findOne({
        tenantId: tenant.id,
        userId: targetUserId,
      }).session(dbSession);
      if (!membership) {
        throw new AppError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'Member not found in this tenant.',
        });
      }

      const prev = membership.status;
      membership.status = input.status;
      membership.authVersion += 1;
      membership.suspensionReason = input.status === 'suspended' ? input.reason : undefined;
      await membership.save({ session: dbSession });

      if (input.status === 'suspended') {
        const pendingTeaching = await BookingModel.find({
          tenantId: tenant.id,
          teacherId: targetUserId,
          status: 'Requested',
        }).session(dbSession);

        for (const bk of pendingTeaching) {
          bk.status = 'Cancelled';
          bk.outcomeCode = 'teacher_cancel';
          bk.timeline.push({
            id: `tl-${crypto.randomUUID()}`,
            timestampUtc: new Date().toISOString(),
            actorName: 'System',
            title: 'Auto-cancelled (teacher membership suspended)',
          });
          await bk.save({ session: dbSession });

          await applyWalletDeltaInSession({
            session: dbSession,
            tenantId: tenant.id,
            userId: bk.learnerId,
            type: 'refund',
            displayAmountHundredths: bk.creditCostHundredths,
            availableDeltaHundredths: bk.creditCostHundredths,
            heldDeltaHundredths: -bk.creditCostHundredths,
            booking: bk,
            description: `Hold released (teacher suspended) · #${bk.referenceCode}`,
          });
        }
      }

      await AuditLogModel.create(
        [
          {
            id: `aud-${crypto.randomUUID()}`,
            tenantId: tenant.id,
            scope: 'tenant',
            actorId: admin.id,
            actorName: admin.name,
            action: input.status === 'suspended' ? 'MEMBER_SUSPENDED' : 'MEMBER_REACTIVATED',
            objectType: 'Membership',
            objectId: targetUserId,
            beforeValue: prev,
            afterValue: input.status,
            reason: input.reason,
            createdAtUtc: new Date().toISOString(),
          },
        ],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  const all = await getAdminUsers(tenant.id);
  return all.find((u) => u.userId === targetUserId)!;
}

export async function getAdminSkills(
  tenantId: string
): Promise<{ categories: SkillCategory[]; skills: SkillItem[] }> {
  const [categories, skills, profiles] = await Promise.all([
    SkillCategoryModel.find({ tenantId }).lean(),
    SkillItemModel.find({ tenantId }).lean(),
    MemberProfileModel.find({ tenantId }).select('offeredSkills.skillId').lean(),
  ]);

  const counts = new Map<string, number>();
  for (const p of profiles) {
    for (const os of p.offeredSkills) {
      counts.set(os.skillId, (counts.get(os.skillId) ?? 0) + 1);
    }
  }

  return {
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
      teacherCount: counts.get(s.id) ?? 0,
    })),
  };
}

export async function createAdminCategory(
  tenantId: string,
  admin: UserIdentity,
  rawBody: unknown
): Promise<SkillCategory> {
  const input = createCategorySchema.parse(rawBody);
  const existing = await SkillCategoryModel.find({ tenantId }).lean();
  if (existing.some((c) => c.name.toLowerCase() === input.name.toLowerCase())) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'A category with that name already exists.',
    });
  }

  const cat: SkillCategory = {
    id: `cat-${crypto.randomUUID()}`,
    tenantId,
    name: input.name,
    active: true,
  };
  await SkillCategoryModel.create(cat);
  await recordAuditLog({
    tenantId,
    scope: 'tenant',
    actorId: admin.id,
    actorName: admin.name,
    action: 'CATEGORY_CREATED',
    objectType: 'Category',
    objectId: cat.id,
    afterValue: input.name,
  });
  return cat;
}

export async function createAdminSkill(
  tenantId: string,
  admin: UserIdentity,
  rawBody: unknown
): Promise<SkillItem> {
  const input = createSkillSchema.parse(rawBody);
  const category = await SkillCategoryModel.findOne({
    id: input.categoryId,
    tenantId,
  }).lean();
  if (!category) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Category not found.' });
  }

  const existing = await SkillItemModel.find({ tenantId }).lean();
  if (existing.some((s) => s.name.toLowerCase() === input.name.toLowerCase())) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'Duplicate skill name rejected.',
    });
  }

  const skill: SkillItem = {
    id: `sk-${crypto.randomUUID()}`,
    tenantId,
    categoryId: category.id,
    categoryName: category.name,
    name: input.name,
    active: true,
    teacherCount: 0,
  };
  await SkillItemModel.create(skill);
  await recordAuditLog({
    tenantId,
    scope: 'tenant',
    actorId: admin.id,
    actorName: admin.name,
    action: 'SKILL_CREATED',
    objectType: 'Skill',
    objectId: skill.id,
    afterValue: `${input.name} (${category.name})`,
  });
  return skill;
}

export async function patchAdminSkill(
  tenantId: string,
  admin: UserIdentity,
  skillId: string,
  rawBody: unknown
): Promise<SkillItem> {
  const input = patchSkillSchema.parse(rawBody);
  const skill = await SkillItemModel.findOne({ id: skillId, tenantId });
  if (!skill) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Skill not found.' });
  }

  if (input.name !== undefined) {
    const others = await SkillItemModel.find({ tenantId, id: { $ne: skillId } }).lean();
    if (others.some((s) => s.name.toLowerCase() === input.name!.toLowerCase())) {
      throw new AppError({
        status: 409,
        code: 'CONFLICT',
        message: 'Duplicate skill name rejected.',
      });
    }
    const prev = skill.name;
    skill.name = input.name;
    await skill.save();

    await Promise.all([
      MemberProfileModel.updateMany(
        { tenantId, 'offeredSkills.skillId': skill.id },
        { $set: { 'offeredSkills.$[elem].skillName': input.name } },
        { arrayFilters: [{ 'elem.skillId': skill.id }] }
      ),
      MemberProfileModel.updateMany(
        { tenantId, 'wantedSkills.skillId': skill.id },
        { $set: { 'wantedSkills.$[elem].skillName': input.name } },
        { arrayFilters: [{ 'elem.skillId': skill.id }] }
      ),
    ]);

    await recordAuditLog({
      tenantId,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: 'SKILL_RENAMED',
      objectType: 'Skill',
      objectId: skill.id,
      beforeValue: prev,
      afterValue: input.name,
    });
  }

  if (input.active !== undefined) {
    skill.active = input.active;
    await skill.save();
    await recordAuditLog({
      tenantId,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: input.active ? 'SKILL_ACTIVATED' : 'SKILL_DEACTIVATED',
      objectType: 'Skill',
      objectId: skill.id,
      afterValue: String(input.active),
    });
  }

  return {
    id: skill.id,
    tenantId: skill.tenantId,
    categoryId: skill.categoryId,
    categoryName: skill.categoryName,
    name: skill.name,
    active: skill.active,
    teacherCount: skill.teacherCount,
  };
}

export async function getAdminBookings(
  tenantId: string,
  rawQuery: unknown
): Promise<Booking[]> {
  const query = adminBookingsQuerySchema.parse(rawQuery ?? {});
  const filter: Record<string, unknown> = { tenantId };
  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  const docs = await BookingModel.find(filter).sort({ createdAtUtc: -1 }).lean();
  const q = (query.q ?? '').toLowerCase();
  return docs
    .filter(
      (b) =>
        !q ||
        b.referenceCode.toLowerCase().includes(q) ||
        b.learnerName.toLowerCase().includes(q) ||
        b.teacherName.toLowerCase().includes(q) ||
        b.skillName.toLowerCase().includes(q)
    )
    .map(toBookingDto);
}

export async function getAdminTransactions(
  tenantId: string,
  rawQuery: unknown
): Promise<LedgerTransaction[]> {
  const query = adminTransactionsQuerySchema.parse(rawQuery ?? {});
  const filter: Record<string, unknown> = { tenantId };
  if (query.type && query.type !== 'all') {
    filter.type = query.type as LedgerEntryType;
  }

  const [txDocs, users] = await Promise.all([
    LedgerTransactionModel.find(filter).sort({ createdAtUtc: -1 }).lean(),
    UserModel.find({}).select('id name').lean(),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u.name]));
  const q = (query.q ?? '').toLowerCase();

  return txDocs
    .filter((t) => {
      if (!q) return true;
      const uName = userMap.get(t.userId)?.toLowerCase() ?? '';
      return (
        t.description.toLowerCase().includes(q) ||
        (t.bookingRef?.toLowerCase().includes(q) ?? false) ||
        uName.includes(q)
      );
    })
    .map(toLedgerTransactionDto);
}

export async function getAdminDisputes(tenantId: string): Promise<DisputeCase[]> {
  const docs = await DisputeModel.find({ tenantId }).sort({ openedAtUtc: 1 }).lean();
  return docs.map(toDisputeDto);
}

export async function resolveAdminDispute(
  tenant: TenantConfig,
  admin: UserIdentity,
  disputeId: string,
  rawBody: unknown
): Promise<DisputeCase> {
  const input = resolveDisputeSchema.parse(rawBody);
  const idemKey = `resolveDispute:${tenant.id}:${disputeId}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) return existingIdem.responseJson as DisputeCase;

  let result!: DisputeCase;
  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) {
        result = txIdem.responseJson as DisputeCase;
        return;
      }

      const dispute = await DisputeModel.findOne({ id: disputeId, tenantId: tenant.id }).session(
        dbSession
      );
      if (!dispute) {
        throw new AppError({
          status: 403,
          code: 'TENANT_ISOLATION_DENIED',
          message: `Dispute not found within ${tenant.name}.`,
        });
      }
      if (dispute.status === 'Resolved') {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: 'This dispute has already been resolved and cannot be changed.',
        });
      }

      const booking = await BookingModel.findOne({
        id: dispute.bookingId,
        tenantId: tenant.id,
      }).session(dbSession);
      if (!booking) {
        throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Booking not found.' });
      }

      const held = booking.creditCostHundredths;
      if (input.resolution === 'refund_learner') {
        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          type: 'refund',
          displayAmountHundredths: held,
          availableDeltaHundredths: held,
          heldDeltaHundredths: -held,
          booking,
          description: `Dispute #${dispute.caseNumber} resolved: refunded to learner`,
        });
        booking.outcomeCode = 'dispute_refund';
      } else if (input.resolution === 'release_to_teacher') {
        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          type: 'spend',
          displayAmountHundredths: held,
          availableDeltaHundredths: 0,
          heldDeltaHundredths: -held,
          booking,
          description: `Dispute #${dispute.caseNumber} resolved: released to teacher`,
        });
        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.teacherId,
          type: 'earn',
          displayAmountHundredths: held,
          availableDeltaHundredths: held,
          heldDeltaHundredths: 0,
          booking,
          description: `Dispute #${dispute.caseNumber} resolved: awarded to teacher`,
        });
        booking.outcomeCode = 'dispute_release';
      } else {
        const teacherPart = Math.floor(held / 2);
        const learnerPart = held - teacherPart;
        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          type: 'refund',
          displayAmountHundredths: learnerPart,
          availableDeltaHundredths: learnerPart,
          heldDeltaHundredths: -learnerPart,
          booking,
          description: `Dispute #${dispute.caseNumber} resolved: 50% split refund`,
        });
        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          type: 'spend',
          displayAmountHundredths: teacherPart,
          availableDeltaHundredths: 0,
          heldDeltaHundredths: -teacherPart,
          booking,
          description: `Dispute #${dispute.caseNumber} resolved: 50% split released`,
        });
        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.teacherId,
          type: 'earn',
          displayAmountHundredths: teacherPart,
          availableDeltaHundredths: teacherPart,
          heldDeltaHundredths: 0,
          booking,
          description: `Dispute #${dispute.caseNumber} resolved: 50% split awarded`,
        });
        booking.outcomeCode = 'dispute_split';
      }

      const nowIso = new Date().toISOString();
      booking.status = 'Resolved';
      booking.timeline.push({
        id: `tl-${crypto.randomUUID()}`,
        timestampUtc: nowIso,
        actorName: `${admin.name} (Admin)`,
        title: `Dispute #${dispute.caseNumber} resolved (${input.resolution.replace(/_/g, ' ')})`,
        detail: `Reason: ${input.reason}`,
      });
      await booking.save({ session: dbSession });

      dispute.status = 'Resolved';
      dispute.resolution = input.resolution;
      dispute.resolutionReason = input.reason;
      dispute.resolvedByName = admin.name;
      dispute.resolvedAtUtc = nowIso;
      await dispute.save({ session: dbSession });

      await AuditLogModel.create(
        [
          {
            id: `aud-${crypto.randomUUID()}`,
            tenantId: tenant.id,
            scope: 'tenant',
            actorId: admin.id,
            actorName: admin.name,
            action: 'DISPUTE_RESOLVED',
            objectType: 'Dispute',
            objectId: dispute.caseNumber,
            beforeValue: 'Held',
            afterValue: `${input.resolution} (${formatCredits(held)})`,
            reason: input.reason,
            createdAtUtc: nowIso,
          },
        ],
        { session: dbSession }
      );

      await Promise.all([
        pushNotificationInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          eventType: 'dispute_update',
          title: `Dispute #${dispute.caseNumber} resolved`,
          body: `Decision: ${input.resolution.replace(/_/g, ' ')}. Reason: ${input.reason}`,
          bookingId: booking.id,
        }),
        pushNotificationInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.teacherId,
          eventType: 'dispute_update',
          title: `Dispute #${dispute.caseNumber} resolved`,
          body: `Decision: ${input.resolution.replace(/_/g, ' ')}. Reason: ${input.reason}`,
          bookingId: booking.id,
        }),
      ]);

      result = toDisputeDto(dispute.toObject());
      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: admin.id, responseJson: result }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return result;
}

export async function getAdminReports(tenantId: string): Promise<SafetyReport[]> {
  const docs = await SafetyReportModel.find({ tenantId }).sort({ createdAtUtc: 1 }).lean();
  return docs.map(toSafetyReportDto);
}

export async function actionAdminReport(
  tenant: TenantConfig,
  admin: UserIdentity,
  reportId: string,
  rawBody: unknown
): Promise<SafetyReport> {
  const input = actionReportSchema.parse(rawBody);
  const rep = await SafetyReportModel.findOne({ id: reportId, tenantId: tenant.id });
  if (!rep) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Report not found.' });
  }

  rep.status = input.action === 'dismiss' ? 'Dismissed' : 'Actioned';
  rep.moderationAction = input.action;
  rep.moderationNote = input.note;
  rep.updatedAtUtc = new Date().toISOString();
  await rep.save();

  if (input.action === 'remove_review' && rep.targetType === 'review') {
    const rev = await ReviewModel.findOne({ id: rep.targetId, tenantId: tenant.id });
    if (rev) {
      rev.removedByModeration = true;
      await rev.save();
      await recalculateProfileRatings(tenant.id, rev.subjectId);
    }
  }

  if (input.action === 'suspend_user' && rep.targetType === 'user') {
    await updateAdminUserStatus(tenant, admin, rep.targetId, {
      status: 'suspended',
      reason: input.note,
    });
  }

  await recordAuditLog({
    tenantId: tenant.id,
    scope: 'tenant',
    actorId: admin.id,
    actorName: admin.name,
    action: `REPORT_${input.action.toUpperCase()}`,
    objectType: 'SafetyReport',
    objectId: rep.referenceNumber,
    afterValue: rep.status,
    reason: input.note,
  });

  return toSafetyReportDto(rep.toObject());
}

export async function getAdminAuditLog(tenantId: string): Promise<AuditLogEntry[]> {
  const docs = await AuditLogModel.find({ scope: 'tenant', tenantId })
    .sort({ createdAtUtc: -1 })
    .limit(200)
    .lean();

  return docs.map((a) => ({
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
  }));
}
