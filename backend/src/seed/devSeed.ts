import { createInitialSeedState } from '../../../src/api/seedData.ts';
import { connectDatabase, disconnectDatabase } from '../config/db.ts';
import { loadConfig } from '../config/env.ts';
import { createLogger } from '../config/logger.ts';
import { AuthSessionModel, UserModel } from '../modules/auth/auth.models.ts';
import { hashPassword } from '../modules/auth/auth.service.ts';
import { AuthTokenModel, MailOutboxModel } from '../modules/auth/token.models.ts';
import { BookingModel } from '../modules/bookings/booking.models.ts';
import { BookingMessageModel } from '../modules/bookings/message.models.ts';
import { MemberBlockModel, MemberProfileModel } from '../modules/members/member.models.ts';
import { AuditLogModel } from '../modules/moderation/audit.models.ts';
import {
  DisputeModel,
  SafetyReportModel,
  SupportTicketModel,
} from '../modules/moderation/moderation.models.ts';
import { ReviewModel } from '../modules/moderation/review.models.ts';
import { NotificationModel } from '../modules/notifications/notification.models.ts';
import { ElevatedAccessGrantModel } from '../modules/ops/ops.models.ts';
import {
  SkillCategoryModel,
  SkillItemModel,
  TenantMembershipModel,
  TenantModel,
} from '../modules/tenants/tenant.models.ts';
import { IdempotencyModel } from '../modules/wallet/idempotency.models.ts';
import { LedgerTransactionModel, WalletModel } from '../modules/wallet/wallet.models.ts';

export async function seedDatabase(options: { reset?: boolean } = {}): Promise<{
  tenants: number;
  users: number;
  memberships: number;
  profiles: number;
  bookings: number;
  notifications: number;
}> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development seed when NODE_ENV=production.');
  }

  if (options.reset) {
    await Promise.all([
      AuthSessionModel.deleteMany({}),
      AuthTokenModel.deleteMany({}),
      MailOutboxModel.deleteMany({}),
      UserModel.deleteMany({}),
      TenantModel.deleteMany({}),
      TenantMembershipModel.deleteMany({}),
      SkillCategoryModel.deleteMany({}),
      SkillItemModel.deleteMany({}),
      MemberProfileModel.deleteMany({}),
      MemberBlockModel.deleteMany({}),
      WalletModel.deleteMany({}),
      LedgerTransactionModel.deleteMany({}),
      BookingModel.deleteMany({}),
      BookingMessageModel.deleteMany({}),
      ReviewModel.deleteMany({}),
      DisputeModel.deleteMany({}),
      SafetyReportModel.deleteMany({}),
      SupportTicketModel.deleteMany({}),
      ElevatedAccessGrantModel.deleteMany({}),
      IdempotencyModel.deleteMany({}),
      NotificationModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  }

  const seed = createInitialSeedState();

  // Cache password hashes per distinct seed password so seeding stays fast while using real Argon2id
  const hashCache = new Map<string, string>();
  const getHashedPassword = async (plain: string): Promise<string> => {
    const cached = hashCache.get(plain);
    if (cached) return cached;
    const hashed = await hashPassword(plain);
    hashCache.set(plain, hashed);
    return hashed;
  };

  for (const tenant of seed.tenants) {
    await TenantModel.updateOne({ id: tenant.id }, { $set: tenant }, { upsert: true });
  }

  for (const user of seed.users) {
    const { demoPasswordHash, ...identity } = user;
    const passwordHash = await getHashedPassword(demoPasswordHash);
    await UserModel.updateOne(
      { id: identity.id },
      {
        $set: {
          ...identity,
          email: identity.email.toLowerCase(),
          passwordHash,
          failedLoginCount: 0,
          lockUntil: null,
        },
      },
      { upsert: true }
    );
  }

  // Add isolated dev test fixtures for unverified and suspended account checks
  const fixturePasswordHash = await getHashedPassword('DemoPass1!');
  await UserModel.updateOne(
    { id: 'usr-unverified' },
    {
      $set: {
        id: 'usr-unverified',
        name: 'Aarav Unverified',
        email: 'unverified.student@fergusson.edu',
        emailVerified: false,
        platformRole: 'user',
        passwordHash: fixturePasswordHash,
        failedLoginCount: 0,
        lockUntil: null,
      },
    },
    { upsert: true }
  );

  await UserModel.updateOne(
    { id: 'usr-suspended' },
    {
      $set: {
        id: 'usr-suspended',
        name: 'Neha Suspended',
        email: 'suspended.member@fergusson.edu',
        emailVerified: true,
        platformRole: 'user',
        passwordHash: fixturePasswordHash,
        failedLoginCount: 0,
        lockUntil: null,
      },
    },
    { upsert: true }
  );

  const fergusson = seed.tenants.find((t) => t.slug === 'fergusson-campus')!;
  const extraMemberships = [
    {
      userId: 'usr-unverified',
      tenantId: fergusson.id,
      tenantSlug: fergusson.slug,
      tenantName: fergusson.name,
      role: 'member' as const,
      status: 'active' as const,
      joinedAtUtc: new Date().toISOString(),
      authVersion: 1,
    },
    {
      userId: 'usr-suspended',
      tenantId: fergusson.id,
      tenantSlug: fergusson.slug,
      tenantName: fergusson.name,
      role: 'member' as const,
      status: 'suspended' as const,
      suspensionReason: 'Suspended fixture for authorization tests.',
      joinedAtUtc: new Date().toISOString(),
      authVersion: 1,
    },
  ];

  const allMemberships = [...seed.memberships, ...extraMemberships];
  for (const m of allMemberships) {
    await TenantMembershipModel.updateOne(
      { tenantId: m.tenantId, userId: m.userId },
      { $set: m },
      { upsert: true }
    );
  }

  for (const cat of seed.categories) {
    await SkillCategoryModel.updateOne({ id: cat.id }, { $set: cat }, { upsert: true });
  }

  for (const skill of seed.skills) {
    await SkillItemModel.updateOne({ id: skill.id }, { $set: skill }, { upsert: true });
  }

  for (const profile of seed.profiles) {
    await MemberProfileModel.updateOne(
      { tenantId: profile.tenantId, userId: profile.userId },
      { $set: profile },
      { upsert: true }
    );
  }

  for (const wallet of seed.wallets) {
    await WalletModel.updateOne(
      { tenantId: wallet.tenantId, userId: wallet.userId },
      { $set: wallet },
      { upsert: true }
    );
  }

  for (const entry of seed.ledger) {
    await LedgerTransactionModel.updateOne({ id: entry.id }, { $set: entry }, { upsert: true });
  }

  for (const booking of seed.bookings) {
    await BookingModel.updateOne({ id: booking.id }, { $set: booking }, { upsert: true });
  }

  for (const msg of seed.messages) {
    await BookingMessageModel.updateOne({ id: msg.id }, { $set: msg }, { upsert: true });
  }

  for (const review of seed.reviews) {
    await ReviewModel.updateOne({ id: review.id }, { $set: review }, { upsert: true });
  }

  for (const dispute of seed.disputes) {
    await DisputeModel.updateOne({ id: dispute.id }, { $set: dispute }, { upsert: true });
  }

  for (const report of seed.reports) {
    await SafetyReportModel.updateOne({ id: report.id }, { $set: report }, { upsert: true });
  }

  for (const ticket of seed.supportTickets) {
    await SupportTicketModel.updateOne({ id: ticket.id }, { $set: ticket }, { upsert: true });
  }

  for (const notif of seed.notifications) {
    await NotificationModel.updateOne({ id: notif.id }, { $set: notif }, { upsert: true });
  }

  for (const log of seed.auditLogs) {
    await AuditLogModel.updateOne({ id: log.id }, { $set: log }, { upsert: true });
  }

  return {
    tenants: seed.tenants.length,
    users: seed.users.length + 2,
    memberships: allMemberships.length,
    profiles: seed.profiles.length,
    bookings: seed.bookings.length,
    notifications: seed.notifications.length,
  };
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('backend/src/seed/devSeed.ts');

if (isDirectExecution) {
  (async () => {
    const config = loadConfig();
    const logger = createLogger(config.logLevel);
    if (!config.allowDevSeed) {
      throw new Error(
        'ALLOW_DEV_SEED=true is required to run devSeed.ts (and NODE_ENV must not be production).'
      );
    }
    await connectDatabase(config.mongodbUri, logger);
    const reset = process.argv.includes('--reset');
    const summary = await seedDatabase({ reset });
    logger.info({ summary, reset }, 'Development database seed complete');
    await disconnectDatabase(logger);
  })().catch((err) => {
    console.error('Development seed failed:', err);
    process.exit(1);
  });
}
