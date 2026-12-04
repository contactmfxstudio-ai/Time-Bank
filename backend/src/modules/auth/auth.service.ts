import crypto from 'node:crypto';
import argon2 from 'argon2';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { AppConfig } from '../../config/env.ts';
import { AppError } from '../../middleware/errorHandler.ts';
import { SESSION_COOKIE_NAME, sha256Hex } from '../../middleware/csrf.ts';
import { formatCredits } from '../../utils/format.ts';
import { MemberProfileModel } from '../members/member.models.ts';
import { recordAuditLog } from '../moderation/audit.models.ts';
import { TenantMembershipModel, TenantModel, toMembershipDto } from '../tenants/tenant.models.ts';
import { LedgerTransactionModel, WalletModel } from '../wallet/wallet.models.ts';
import { AuthSessionModel, canUsePasswordSession, toPublicUserIdentity, UserModel } from './auth.models.ts';
import { AuthTokenModel, dispatchEmail } from './token.models.ts';
import type { SessionState } from '../../../../src/types/domain.ts';

export const loginSchema = z
  .object({
    email: z.string().trim().email('Enter a valid email address.').max(254),
    password: z.string().min(1, 'Password is required.').max(200),
    tenantSlug: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]+$/, 'Invalid community identifier.')
      .max(80)
      .optional(),
  })
  .strict();

export const switchTenantSchema = z
  .object({
    tenantSlug: z
      .string()
      .trim()
      .min(1, 'Community slug is required.')
      .max(80)
      .regex(/^[a-z0-9-]+$/, 'Invalid community identifier.'),
  })
  .strict();

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

export function setSessionCookie(res: Response, config: AppConfig, rawSid: string): void {
  res.cookie(SESSION_COOKIE_NAME, rawSid, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    path: '/',
    maxAge: config.sessionAbsoluteHours * 3600 * 1000,
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    path: '/',
  });
}

export async function loginWithPassword(
  req: Request,
  res: Response,
  config: AppConfig,
  rawBody: unknown
): Promise<SessionState> {
  const input = loginSchema.parse(rawBody);
  const normalizedEmail = input.email.toLowerCase();
  const now = Date.now();

  const user = await UserModel.findOne({ email: normalizedEmail });

  if (user?.lockUntil && user.lockUntil.getTime() > now) {
    await recordAuditLog({
      scope: 'platform',
      actorId: user.id,
      actorName: user.name,
      action: 'AUTH_LOGIN_LOCKED',
      objectType: 'UserIdentity',
      objectId: user.id,
      reason: 'Account temporarily locked after repeated failed sign-in attempts.',
    });
    throw new AppError({
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Too many failed sign-in attempts. Account temporarily locked for 15 minutes.',
    });
  }

  const passwordValid = user ? await verifyPassword(user.passwordHash, input.password) : false;

  if (!user || !passwordValid) {
    if (user) {
      const nextCount = (user.failedLoginCount ?? 0) + 1;
      const shouldLock = nextCount >= config.loginLockoutThreshold;
      user.failedLoginCount = nextCount;
      user.lockUntil = shouldLock ? new Date(now + config.loginLockoutMinutes * 60_000) : null;
      await user.save();

      await recordAuditLog({
        scope: 'platform',
        actorId: user.id,
        actorName: user.name,
        action: shouldLock ? 'AUTH_LOGIN_LOCKED' : 'AUTH_LOGIN_FAILED',
        objectType: 'UserIdentity',
        objectId: user.id,
        afterValue: `failedCount=${nextCount}`,
      });

      if (shouldLock) {
        throw new AppError({
          status: 429,
          code: 'RATE_LIMITED',
          message: 'Too many failed sign-in attempts. Account temporarily locked for 15 minutes.',
        });
      }
    } else {
      await recordAuditLog({
        scope: 'platform',
        actorId: 'anonymous',
        actorName: 'Anonymous',
        action: 'AUTH_LOGIN_FAILED',
        objectType: 'UserIdentity',
        objectId: normalizedEmail,
      });
    }

    throw new AppError({
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Invalid email or password. Please check your credentials and try again.',
    });
  }

  const membershipDocs = await TenantMembershipModel.find({ userId: user.id }).lean();
  const memberships = membershipDocs.map(toMembershipDto);

  if (!canUsePasswordSession(user, memberships, config.nodeEnv === 'production')) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Please verify your email address before signing in. You can resend the verification link below.',
    });
  }

  if (
    user.platformRole !== 'platform_operator' &&
    (memberships.length === 0 || memberships.every((m) => m.status === 'suspended'))
  ) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Your account membership has been suspended. Please contact community support.',
    });
  }

  let activeTenantSlug: string | null = null;
  if (input.tenantSlug) {
    const requestedTenant = await TenantModel.findOne({ slug: input.tenantSlug }).lean();
    if (!requestedTenant) {
      throw new AppError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'Community not found.',
      });
    }
    const matched = memberships.find((m) => m.tenantSlug === input.tenantSlug);
    if (!matched) {
      await recordAuditLog({
        tenantId: requestedTenant.id,
        scope: 'tenant',
        actorId: user.id,
        actorName: user.name,
        action: 'TENANT_ACCESS_DENIED',
        objectType: 'Tenant',
        objectId: requestedTenant.slug,
        reason: 'Login requested for unauthorized community',
      });
      throw new AppError({
        status: 403,
        code: 'TENANT_ISOLATION_DENIED',
        message: 'You are not a member of the requested community.',
      });
    }
    if (matched.status !== 'active') {
      throw new AppError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Your membership in the requested community is suspended.',
      });
    }
    activeTenantSlug = matched.tenantSlug;
  } else {
    activeTenantSlug = memberships.find((m) => m.status === 'active')?.tenantSlug ?? null;
  }

  if (user.failedLoginCount > 0 || user.lockUntil) {
    user.failedLoginCount = 0;
    user.lockUntil = null;
    await user.save();
  }

  // Regenerate session on login: revoke any prior session cookie first
  const priorSid = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof priorSid === 'string' && priorSid.length >= 16) {
    await AuthSessionModel.deleteOne({ sidHash: sha256Hex(priorSid) });
  }

  const rawSid = crypto.randomBytes(32).toString('base64url');
  const sidHash = sha256Hex(rawSid);
  const idleExpiresAt = new Date(now + config.sessionIdleMinutes * 60_000);
  const expiresAt = new Date(now + config.sessionAbsoluteHours * 3600_000);

  await AuthSessionModel.create({
    sidHash,
    userId: user.id,
    activeTenantSlug,
    idleExpiresAt: idleExpiresAt > expiresAt ? expiresAt : idleExpiresAt,
    expiresAt,
    userAgent: req.header('user-agent')?.slice(0, 250),
    ipAddress: req.ip,
  });

  setSessionCookie(res, config, rawSid);

  await recordAuditLog({
    scope: 'platform',
    actorId: user.id,
    actorName: user.name,
    action: 'AUTH_LOGIN_SUCCESS',
    objectType: 'AuthSession',
    objectId: user.id,
    ...(activeTenantSlug ? { afterValue: `activeTenant=${activeTenantSlug}` } : {}),
  });

  return {
    authenticated: true,
    user: toPublicUserIdentity(user),
    memberships,
    activeTenantSlug,
  };
}

export async function logoutSession(req: Request, res: Response, config: AppConfig): Promise<void> {
  const rawSid = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof rawSid === 'string' && rawSid.length >= 16) {
    const sidHash = sha256Hex(rawSid);
    const deleted = await AuthSessionModel.findOneAndDelete({ sidHash }).lean();
    if (deleted) {
      const user = await UserModel.findOne({ id: deleted.userId }).lean();
      await recordAuditLog({
        scope: 'platform',
        actorId: deleted.userId,
        actorName: user?.name ?? deleted.userId,
        action: 'AUTH_LOGOUT',
        objectType: 'AuthSession',
        objectId: deleted.userId,
      });
    }
  }
  clearSessionCookie(res, config);
}

export async function switchActiveTenant(req: Request, rawBody: unknown): Promise<SessionState> {
  if (!req.auth) {
    throw new AppError({
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required. Please sign in.',
    });
  }

  const input = switchTenantSchema.parse(rawBody);
  const tenant = await TenantModel.findOne({ slug: input.tenantSlug }).lean();
  if (!tenant) {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Community not found.',
    });
  }

  const membership = req.auth.memberships.find((m) => m.tenantSlug === tenant.slug);
  if (!membership) {
    await recordAuditLog({
      tenantId: tenant.id,
      scope: 'tenant',
      actorId: req.auth.userId,
      actorName: req.auth.user.name,
      action: 'TENANT_ACCESS_DENIED',
      objectType: 'Tenant',
      objectId: tenant.slug,
      reason: 'Switch tenant attempted without membership',
    });
    throw new AppError({
      status: 403,
      code: 'TENANT_ISOLATION_DENIED',
      message: 'You are not authorized to switch to that community.',
    });
  }

  if (membership.status !== 'active') {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Your membership in this community is suspended.',
    });
  }

  await AuthSessionModel.updateOne(
    { sidHash: req.auth.sidHash },
    { $set: { activeTenantSlug: tenant.slug } }
  );

  req.auth.activeTenantSlug = tenant.slug;

  return {
    authenticated: true,
    user: req.auth.user,
    memberships: req.auth.memberships,
    activeTenantSlug: tenant.slug,
  };
}

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters with uppercase, lowercase, and a digit.')
  .max(200)
  .regex(
    /(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}/,
    'Password must be at least 8 characters with uppercase, lowercase, and a digit.'
  );

export const registerSchema = z
  .object({
    tenantSlug: z
      .string()
      .trim()
      .min(1, 'Select a campus or community.')
      .max(80)
      .regex(/^[a-z0-9-]+$/, 'Invalid community identifier.'),
    name: z
      .string()
      .trim()
      .min(2, 'Name must be between 2 and 60 characters.')
      .max(60, 'Name must be between 2 and 60 characters.'),
    email: z.string().trim().email('Enter a valid email address.').max(254),
    password: strongPasswordSchema,
    ageConfirmed: z
      .boolean()
      .refine((v) => v === true, 'You must confirm that you are 18 or older.'),
    termsAccepted: z
      .boolean()
      .refine((v) => v === true, 'You must accept the Terms of Use and Privacy Policy.'),
  })
  .strict();

export const verifyEmailSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid verification token.').max(256),
  })
  .strict();

export const emailOnlySchema = z
  .object({
    email: z.string().trim().email('Enter a valid email address.').max(254),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid reset token.').max(256),
    newPassword: strongPasswordSchema,
  })
  .strict();

export async function registerMember(
  config: AppConfig,
  rawBody: unknown
): Promise<{ message: string; directSignIn?: boolean }> {
  const input = registerSchema.parse(rawBody);
  const normalizedEmail = input.email.toLowerCase();

  const tenant = await TenantModel.findOne({ slug: input.tenantSlug, status: 'active' }).lean();
  if (!tenant) {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Selected community is unavailable.',
    });
  }

  const existing = await UserModel.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'An account with this email already exists. Please sign in or reset your password.',
    });
  }

  const userId = `usr-${crypto.randomUUID()}`;
  const passwordHash = await hashPassword(input.password);
  const nowIso = new Date().toISOString();
  const directSignIn = config.nodeEnv === 'production';
  const rawToken = `verify_${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);

  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      await UserModel.create(
        [
          {
            id: userId,
            name: input.name,
            email: normalizedEmail,
            passwordHash,
            emailVerified: false,
            platformRole: 'user',
            failedLoginCount: 0,
            lockUntil: null,
          },
        ],
        { session: dbSession }
      );

      await TenantMembershipModel.create(
        [
          {
            userId,
            tenantId: tenant.id,
            tenantSlug: tenant.slug,
            tenantName: tenant.name,
            role: 'member',
            status: 'active',
            joinedAtUtc: nowIso,
            authVersion: 1,
          },
        ],
        { session: dbSession }
      );

      await MemberProfileModel.create(
        [
          {
            tenantId: tenant.id,
            userId,
            name: input.name,
            city: tenant.region,
            timezone: tenant.timezone,
            bio: '',
            languages: ['English'],
            offeredSkills: [],
            wantedSkills: [],
            weeklyAvailability: [],
            ratingAvg: null,
            reviewCount: 0,
            completedSessionsCount: 0,
            strikesLast90Days: 0,
            reliabilityLabel: 'New',
          },
        ],
        { session: dbSession }
      );

      await WalletModel.create(
        [
          {
            tenantId: tenant.id,
            userId,
            availableHundredths: 0,
            heldHundredths: 0,
            updatedAtUtc: nowIso,
          },
        ],
        { session: dbSession }
      );

      if (directSignIn) return;
      await AuthTokenModel.create(
        [
          {
            tokenHash,
            userId,
            tenantId: tenant.id,
            type: 'verify',
            expiresAt,
            usedAt: null,
          },
        ],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  const verificationSent = !directSignIn && await dispatchEmail({
    to: normalizedEmail,
    subject: `Verify your TimeBank email for ${tenant.name}`,
    body: `Welcome ${input.name}! Verify your email to activate your membership in ${tenant.name} and claim your one-time ${formatCredits(tenant.signupBonusHundredths)} starter bonus.`,
    actionType: 'verify',
    actionToken: rawToken,
    config,
  });

  await recordAuditLog({
    tenantId: tenant.id,
    scope: 'tenant',
    actorId: userId,
    actorName: input.name,
    action: 'AUTH_REGISTER',
    objectType: 'UserIdentity',
    objectId: userId,
  });

  if (directSignIn) return { message: 'Account created. Sign in with your email and password.', directSignIn: true };

  return {
    message: verificationSent
      ? `Account created for ${normalizedEmail}. Check your email inbox to complete verification.`
      : 'Account created, but the email could not be sent. Use Resend verification to try again.',
  };
}

export async function verifyEmailToken(
  req: Request,
  res: Response,
  config: AppConfig,
  rawBody: unknown
): Promise<{ message: string; bonusGranted: boolean; tenantName: string }> {
  const input = verifyEmailSchema.parse(rawBody);
  const tokenHash = sha256Hex(input.token);
  const now = new Date();
  const nowIso = now.toISOString();

  let bonusGranted = false;
  let tenantName = 'TimeBank';
  let activeTenantSlug: string | null = null;
  let verifiedUserId = '';
  let verifiedUserName = '';

  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const tokenDoc = await AuthTokenModel.findOneAndUpdate(
        {
          tokenHash,
          type: 'verify',
          usedAt: null,
          expiresAt: { $gt: now },
        },
        { $set: { usedAt: now } },
        { session: dbSession, returnDocument: 'after' }
      );

      if (!tokenDoc) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Verification link is invalid, expired, or has already been used.',
        });
      }

      const user = await UserModel.findOne({ id: tokenDoc.userId }).session(dbSession);
      if (!user) {
        throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Account not found.' });
      }

      const tenant = await TenantModel.findOne({ id: tokenDoc.tenantId }).session(dbSession);
      if (!tenant) {
        throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Community not found.' });
      }

      tenantName = tenant.name;
      activeTenantSlug = tenant.slug;
      verifiedUserId = user.id;
      verifiedUserName = user.name;
      user.emailVerified = true;

      if (!user.signupBonusGrantedTenantId && tenant.signupBonusHundredths > 0) {
        user.signupBonusGrantedTenantId = tenant.id;
        const wallet = await WalletModel.findOneAndUpdate(
          { tenantId: tenant.id, userId: user.id },
          {
            $inc: { availableHundredths: tenant.signupBonusHundredths },
            $set: { updatedAtUtc: nowIso },
            $setOnInsert: { heldHundredths: 0 },
          },
          { session: dbSession, upsert: true, returnDocument: 'after' }
        );

        await LedgerTransactionModel.create(
          [
            {
              id: `tx-${crypto.randomUUID()}`,
              tenantId: tenant.id,
              userId: user.id,
              type: 'signup_bonus',
              amountHundredths: tenant.signupBonusHundredths,
              availableDeltaHundredths: tenant.signupBonusHundredths,
              heldDeltaHundredths: 0,
              availableAfterHundredths: wallet.availableHundredths,
              heldAfterHundredths: wallet.heldHundredths,
              description: `Verified member signup bonus (${tenant.name})`,
              createdAtUtc: nowIso,
            },
          ],
          { session: dbSession }
        );

        bonusGranted = true;
      }

      await user.save({ session: dbSession });
    });
  } finally {
    await dbSession.endSession();
  }

  // Create authenticated session after verification
  const rawSid = crypto.randomBytes(32).toString('base64url');
  const sidHash = sha256Hex(rawSid);
  const nowMs = Date.now();
  const idleExpiresAt = new Date(nowMs + config.sessionIdleMinutes * 60_000);
  const expiresAt = new Date(nowMs + config.sessionAbsoluteHours * 3600_000);

  await AuthSessionModel.create({
    sidHash,
    userId: verifiedUserId,
    activeTenantSlug,
    idleExpiresAt: idleExpiresAt > expiresAt ? expiresAt : idleExpiresAt,
    expiresAt,
    userAgent: req.header('user-agent')?.slice(0, 250),
    ipAddress: req.ip,
  });
  setSessionCookie(res, config, rawSid);

  await recordAuditLog({
    scope: 'platform',
    actorId: verifiedUserId,
    actorName: verifiedUserName,
    action: 'AUTH_EMAIL_VERIFIED',
    objectType: 'UserIdentity',
    objectId: verifiedUserId,
    afterValue: `bonusGranted=${bonusGranted}`,
  });

  return {
    message: bonusGranted
      ? `Email verified! ${formatCredits(200)} starter bonus added to your ${tenantName} wallet.`
      : `Email verified for ${tenantName}.`,
    bonusGranted,
    tenantName,
  };
}

export async function resendVerificationEmail(
  config: AppConfig,
  rawBody: unknown
): Promise<{ message: string }> {
  const input = emailOnlySchema.parse(rawBody);
  const normalizedEmail = input.email.toLowerCase();

  const user = await UserModel.findOne({ email: normalizedEmail }).lean();
  if (user) {
    const oneHourAgo = new Date(Date.now() - 3600 * 1000);
    const recentCount = await AuthTokenModel.countDocuments({
      userId: user.id,
      type: 'verify',
      createdAt: { $gte: oneHourAgo },
    });
    if (recentCount >= 3) {
      throw new AppError({
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Verification resend limit reached (max 3 per hour). Please wait before trying again.',
      });
    }

    if (!user.emailVerified) {
      const membership = await TenantMembershipModel.findOne({ userId: user.id }).lean();
      const tenant =
        (membership ? await TenantModel.findOne({ id: membership.tenantId }).lean() : null) ??
        (await TenantModel.findOne({ status: 'active' }).lean());
      if (tenant) {
        const rawToken = `verify_${crypto.randomBytes(24).toString('base64url')}`;
        await AuthTokenModel.create({
          tokenHash: sha256Hex(rawToken),
          userId: user.id,
          tenantId: tenant.id,
          type: 'verify',
          expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
          usedAt: null,
        });
        await dispatchEmail({
          to: normalizedEmail,
          subject: 'Resent: Verify your TimeBank email',
          body: `Click to verify your email address for ${tenant.name}.`,
          actionType: 'verify',
          actionToken: rawToken,
          config,
        });
      }
    }
  }

  return {
    message:
      'If an unverified account matches that email, a fresh verification message has been dispatched.',
  };
}

export async function requestPasswordReset(
  config: AppConfig,
  rawBody: unknown
): Promise<{ message: string }> {
  const input = emailOnlySchema.parse(rawBody);
  const normalizedEmail = input.email.toLowerCase();
  const user = await UserModel.findOne({ email: normalizedEmail }).lean();

  if (user) {
    const rawToken = `reset_${crypto.randomBytes(24).toString('base64url')}`;
    await AuthTokenModel.create({
      tokenHash: sha256Hex(rawToken),
      userId: user.id,
      tenantId: '',
      type: 'reset',
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      usedAt: null,
    });
    await dispatchEmail({
      to: normalizedEmail,
      subject: 'TimeBank password reset request',
      body: 'Single-use password reset link valid for 60 minutes.',
      actionType: 'reset',
      actionToken: rawToken,
      config,
    });
  }

  return {
    message:
      'If an account matches that email address, a single-use password reset link has been sent (valid 60 minutes).',
  };
}

export async function resetPasswordWithToken(
  res: Response,
  config: AppConfig,
  rawBody: unknown
): Promise<{ message: string }> {
  const input = resetPasswordSchema.parse(rawBody);
  const tokenHash = sha256Hex(input.token);
  const now = new Date();
  const newHash = await hashPassword(input.newPassword);

  let targetUserId = '';
  let targetUserName = '';

  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const tokenDoc = await AuthTokenModel.findOneAndUpdate(
        {
          tokenHash,
          type: 'reset',
          usedAt: null,
          expiresAt: { $gt: now },
        },
        { $set: { usedAt: now } },
        { session: dbSession, returnDocument: 'after' }
      );

      if (!tokenDoc) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Reset link is invalid, expired, or has already been used.',
        });
      }

      const user = await UserModel.findOne({ id: tokenDoc.userId }).session(dbSession);
      if (!user) {
        throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Account not found.' });
      }

      user.passwordHash = newHash;
      user.failedLoginCount = 0;
      user.lockUntil = null;
      await user.save({ session: dbSession });

      // Invalidate all existing sessions across devices
      await AuthSessionModel.deleteMany({ userId: user.id }, { session: dbSession });

      targetUserId = user.id;
      targetUserName = user.name;
    });
  } finally {
    await dbSession.endSession();
  }

  clearSessionCookie(res, config);

  await recordAuditLog({
    scope: 'platform',
    actorId: targetUserId,
    actorName: targetUserName,
    action: 'AUTH_PASSWORD_RESET',
    objectType: 'UserIdentity',
    objectId: targetUserId,
  });

  return {
    message: 'Password updated. All previous sessions have been invalidated; please sign in.',
  };
}
