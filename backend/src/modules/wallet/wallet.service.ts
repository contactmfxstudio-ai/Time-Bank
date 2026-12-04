import crypto from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../middleware/errorHandler.ts';
import { formatCredits } from '../../utils/format.ts';
import { MemberProfileModel } from '../members/member.models.ts';
import { NotificationModel } from '../notifications/notification.models.ts';
import { LedgerTransactionModel, toWalletDto, WalletModel } from './wallet.models.ts';
import type { WalletPageData } from '../../../../src/api/client.ts';
import type {
  Booking,
  LedgerEntryType,
  LedgerTransaction,
  NotificationItem,
  WalletSummary,
} from '../../../../src/types/domain.ts';

export const walletQuerySchema = z.object({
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
  page: z.coerce.number().int().min(1).max(1000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

export function toLedgerTransactionDto(doc: LedgerTransaction): LedgerTransaction {
  return {
    id: doc.id,
    tenantId: doc.tenantId,
    userId: doc.userId,
    type: doc.type,
    amountHundredths: doc.amountHundredths,
    availableDeltaHundredths: doc.availableDeltaHundredths,
    heldDeltaHundredths: doc.heldDeltaHundredths,
    availableAfterHundredths: doc.availableAfterHundredths,
    heldAfterHundredths: doc.heldAfterHundredths,
    ...(doc.bookingId ? { bookingId: doc.bookingId } : {}),
    ...(doc.bookingRef ? { bookingRef: doc.bookingRef } : {}),
    description: doc.description,
    createdAtUtc: doc.createdAtUtc,
  };
}

export async function pushNotificationInSession(params: {
  session?: ClientSession;
  tenantId: string;
  userId: string;
  eventType: NotificationItem['eventType'];
  title: string;
  body: string;
  bookingId?: string;
}): Promise<void> {
  await NotificationModel.create(
    [
      {
        id: `not-${crypto.randomUUID()}`,
        tenantId: params.tenantId,
        userId: params.userId,
        eventType: params.eventType,
        title: params.title,
        body: params.body,
        ...(params.bookingId ? { bookingId: params.bookingId } : {}),
        read: false,
        createdAtUtc: new Date().toISOString(),
      },
    ],
    params.session ? { session: params.session } : undefined
  );
}

export async function applyWalletDeltaInSession(params: {
  session: ClientSession;
  tenantId: string;
  userId: string;
  type: LedgerEntryType;
  displayAmountHundredths: number;
  availableDeltaHundredths: number;
  heldDeltaHundredths: number;
  booking?: Pick<Booking, 'id' | 'referenceCode'>;
  description: string;
}): Promise<WalletSummary> {
  const nowIso = new Date().toISOString();

  // Ensure wallet row exists before conditional update
  await WalletModel.updateOne(
    { tenantId: params.tenantId, userId: params.userId },
    {
      $setOnInsert: {
        tenantId: params.tenantId,
        userId: params.userId,
        availableHundredths: 0,
        heldHundredths: 0,
        updatedAtUtc: nowIso,
      },
    },
    { session: params.session, upsert: true }
  );

  const filter: Record<string, unknown> = {
    tenantId: params.tenantId,
    userId: params.userId,
  };
  if (params.availableDeltaHundredths < 0) {
    filter.availableHundredths = { $gte: -params.availableDeltaHundredths };
  }
  if (params.heldDeltaHundredths < 0) {
    filter.heldHundredths = { $gte: -params.heldDeltaHundredths };
  }

  const updated = await WalletModel.findOneAndUpdate(
    filter,
    {
      $inc: {
        availableHundredths: params.availableDeltaHundredths,
        heldHundredths: params.heldDeltaHundredths,
      },
      $set: { updatedAtUtc: nowIso },
    },
    { session: params.session, returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new AppError({
      status: 422,
      code: 'INSUFFICIENT_CREDITS',
      message: 'Insufficient Time Credits or escrow hold to complete this operation.',
    });
  }

  await LedgerTransactionModel.create(
    [
      {
        id: `tx-${crypto.randomUUID()}`,
        tenantId: params.tenantId,
        userId: params.userId,
        type: params.type,
        amountHundredths: params.displayAmountHundredths,
        availableDeltaHundredths: params.availableDeltaHundredths,
        heldDeltaHundredths: params.heldDeltaHundredths,
        availableAfterHundredths: updated.availableHundredths,
        heldAfterHundredths: updated.heldHundredths,
        ...(params.booking ? { bookingId: params.booking.id, bookingRef: params.booking.referenceCode } : {}),
        description: params.description,
        createdAtUtc: nowIso,
      },
    ],
    { session: params.session }
  );

  return toWalletDto(updated);
}

export async function settleHoldToTeacherInSession(
  session: ClientSession,
  booking: Booking,
  label: string
): Promise<void> {
  await applyWalletDeltaInSession({
    session,
    tenantId: booking.tenantId,
    userId: booking.learnerId,
    type: 'spend',
    displayAmountHundredths: booking.creditCostHundredths,
    availableDeltaHundredths: 0,
    heldDeltaHundredths: -booking.creditCostHundredths,
    booking,
    description: `${label} · ${booking.skillName} with ${booking.teacherName} (#${booking.referenceCode})`,
  });

  await applyWalletDeltaInSession({
    session,
    tenantId: booking.tenantId,
    userId: booking.teacherId,
    type: 'earn',
    displayAmountHundredths: booking.creditCostHundredths,
    availableDeltaHundredths: booking.creditCostHundredths,
    heldDeltaHundredths: 0,
    booking,
    description: `${label} · Taught ${booking.skillName} to ${booking.learnerName} (#${booking.referenceCode})`,
  });

  await Promise.all([
    MemberProfileModel.updateOne(
      { tenantId: booking.tenantId, userId: booking.teacherId },
      { $inc: { completedSessionsCount: 1 } },
      { session }
    ),
    MemberProfileModel.updateOne(
      { tenantId: booking.tenantId, userId: booking.learnerId },
      { $inc: { completedSessionsCount: 1 } },
      { session }
    ),
    pushNotificationInSession({
      session,
      tenantId: booking.tenantId,
      userId: booking.teacherId,
      eventType: 'credits_settled',
      title: `+${formatCredits(booking.creditCostHundredths)} earned from #${booking.referenceCode}`,
      body: `${booking.skillName} with ${booking.learnerName} settled.`,
      bookingId: booking.id,
    }),
    pushNotificationInSession({
      session,
      tenantId: booking.tenantId,
      userId: booking.learnerId,
      eventType: 'session_completed',
      title: `Session #${booking.referenceCode} completed`,
      body: `You can now leave a rating for ${booking.teacherName}.`,
      bookingId: booking.id,
    }),
  ]);
}

export async function getWalletPageData(
  tenantId: string,
  userId: string,
  rawQuery: unknown
): Promise<WalletPageData> {
  const query = walletQuerySchema.parse(rawQuery ?? {});
  const pageSize = query.pageSize ?? 20;

  const walletDoc = await WalletModel.findOne({ tenantId, userId }).lean();
  const wallet: WalletSummary = walletDoc
    ? toWalletDto(walletDoc)
    : {
        tenantId,
        userId,
        availableHundredths: 0,
        heldHundredths: 0,
        updatedAtUtc: new Date().toISOString(),
      };

  const filter: Record<string, unknown> = { tenantId, userId };
  if (query.type && query.type !== 'all') {
    filter.type = query.type;
  }

  const total = await LedgerTransactionModel.countDocuments(filter);
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, query.page ?? 1), maxPage);

  const txDocs = await LedgerTransactionModel.find(filter)
    .sort({ createdAtUtc: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean();

  return {
    wallet,
    transactions: txDocs.map(toLedgerTransactionDto),
    total,
    page,
    pageSize,
  };
}
