import crypto from 'node:crypto';
import mongoose, { Schema, type ClientSession } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../middleware/errorHandler.ts';
import { durationToHundredths, formatCredits, isValidHttpsUrl } from '../../utils/format.ts';
import { isBlockedPair } from '../discovery/discovery.service.ts';
import { MemberProfileModel } from '../members/member.models.ts';
import { DisputeModel, SafetyReportModel, toDisputeDto } from '../moderation/moderation.models.ts';
import { ReviewModel, toReviewDto } from '../moderation/review.models.ts';
import { TenantMembershipModel } from '../tenants/tenant.models.ts';
import { IdempotencyModel } from '../wallet/idempotency.models.ts';
import {
  applyWalletDeltaInSession,
  pushNotificationInSession,
  settleHoldToTeacherInSession,
} from '../wallet/wallet.service.ts';
import { BookingModel, toBookingDto } from './booking.models.ts';
import { BookingMessageModel, toBookingMessageDto } from './message.models.ts';
import type { BookingDetailResponse } from '../../../../src/api/client.ts';
import type {
  Booking,
  BookingMessage,
  MemberProfile,
  TenantConfig,
  UserIdentity,
  WalletSummary,
  WeeklyAvailabilitySlot,
} from '../../../../src/types/domain.ts';

const counterSchema = new Schema<{ _id: string; seq: number }>(
  { _id: { type: String, required: true }, seq: { type: Number, required: true } },
  { collection: 'counters' }
);
const CounterModel = mongoose.model('Counter', counterSchema);

async function nextBookingRefCode(
  tenantSlug: string,
  session: ClientSession
): Promise<string> {
  const prefix = tenantSlug === 'fergusson-campus' ? 'TB' : 'IM';
  const counterId = `booking_ref_${prefix}`;
  const existing = await CounterModel.findById(counterId).session(session);
  if (!existing) {
    const count = await BookingModel.countDocuments({}).session(session);
    const seq = 2100 + count + 1;
    await CounterModel.create([{ _id: counterId, seq }], { session });
    return `${prefix}-${seq}`;
  }
  const next = await CounterModel.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: 1 } },
    { session, returnDocument: 'after' }
  );
  return `${prefix}-${next!.seq}`;
}

export const bookingListQuerySchema = z.object({
  role: z.enum(['learner', 'teacher', 'all']).optional(),
  tab: z.enum(['pending', 'upcoming', 'past', 'cancelled']).optional(),
});

export const createBookingSchema = z
  .object({
    teacherId: z.string().trim().min(1).max(80),
    skillId: z.string().trim().min(1).max(80),
    startTimeUtc: z.string().trim().min(1).max(60),
    durationMinutes: z.union([z.literal(30), z.literal(60), z.literal(90), z.literal(120)]),
    message: z.string().trim().max(1000).optional(),
    submissionKey: z.string().trim().min(4).max(120),
  })
  .strict();

export const acceptBookingSchema = z
  .object({
    meetingLink: z.string().trim().min(8).max(500),
    submissionKey: z.string().trim().min(4).max(120),
  })
  .strict();

export const declineBookingSchema = z
  .object({
    reason: z.string().trim().max(200, 'Decline reason cannot exceed 200 characters.').default(''),
    submissionKey: z.string().trim().min(4).max(120),
  })
  .strict();

export const submissionKeyOnlySchema = z
  .object({
    submissionKey: z.string().trim().min(4).max(120),
  })
  .strict();

export const meetingLinkOnlySchema = z
  .object({
    meetingLink: z.string().trim().min(8).max(500),
  })
  .strict();

export const sendMessageSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty.')
      .max(1000, 'Message cannot exceed 1000 characters.'),
  })
  .strict();

function isInsideTeacherAvailability(
  profile: Pick<MemberProfile, 'timezone' | 'weeklyAvailability'>,
  startIso: string,
  endIso: string
): boolean {
  const startDate = new Date(startIso);
  const endDate = new Date(endIso);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return false;

  const tz = profile.timezone || 'Asia/Kolkata';
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const startParts = fmt.formatToParts(startDate);
  const endParts = fmt.formatToParts(endDate);
  const dayStr = startParts.find((p) => p.type === 'weekday')?.value as
    | WeeklyAvailabilitySlot['dayOfWeek']
    | undefined;
  const endDayStr = endParts.find((p) => p.type === 'weekday')?.value as
    | WeeklyAvailabilitySlot['dayOfWeek']
    | undefined;
  if (!dayStr || dayStr !== endDayStr) return false;

  const toMins = (parts: Intl.DateTimeFormatPart[]) => {
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return h * 60 + m;
  };
  const sMins = toMins(startParts);
  const eMins = toMins(endParts);

  return profile.weeklyAvailability.some((slot) => {
    if (slot.dayOfWeek !== dayStr) return false;
    const [sh, sm] = slot.startTime.split(':').map(Number);
    const [eh, em] = slot.endTime.split(':').map(Number);
    return sMins >= sh * 60 + sm && eMins <= eh * 60 + em;
  });
}

async function hasCalendarOverlap(
  tenantId: string,
  userId: string,
  startIso: string,
  endIso: string,
  excludeBookingId?: string,
  session?: ClientSession
): Promise<boolean> {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();

  const candidates = await BookingModel.find(
    {
      tenantId,
      ...(excludeBookingId ? { id: { $ne: excludeBookingId } } : {}),
      status: { $in: ['Scheduled', 'Delivered'] },
      $or: [{ learnerId: userId }, { teacherId: userId }],
    },
    null,
    session ? { session } : undefined
  )
    .select('startTimeUtc endTimeUtc')
    .lean();

  return candidates.some(
    (b) =>
      new Date(b.startTimeUtc).getTime() < endMs && new Date(b.endTimeUtc).getTime() > startMs
  );
}

export async function listBookings(
  tenantId: string,
  userId: string,
  rawQuery: unknown
): Promise<Booking[]> {
  const query = bookingListQuerySchema.parse(rawQuery ?? {});

  const filter: Record<string, unknown> = { tenantId };
  if (query.role === 'learner') {
    filter.learnerId = userId;
  } else if (query.role === 'teacher') {
    filter.teacherId = userId;
  } else {
    filter.$or = [{ learnerId: userId }, { teacherId: userId }];
  }

  if (query.tab === 'pending') {
    filter.status = 'Requested';
  } else if (query.tab === 'upcoming') {
    filter.status = { $in: ['Scheduled', 'Delivered'] };
  } else if (query.tab === 'past') {
    filter.status = { $in: ['Completed', 'Disputed', 'Resolved'] };
  } else if (query.tab === 'cancelled') {
    filter.status = { $in: ['Cancelled', 'Declined', 'Expired'] };
  }

  const docs = await BookingModel.find(filter).sort({ createdAtUtc: -1 }).lean();
  return docs.map(toBookingDto);
}

export async function getBookingDetail(
  tenant: TenantConfig,
  userId: string,
  role: 'member' | 'tenant_admin',
  bookingId: string
): Promise<BookingDetailResponse> {
  const bk = await BookingModel.findOne({ id: bookingId }).lean();
  if (!bk || bk.tenantId !== tenant.id) {
    throw new AppError({
      status: 403,
      code: 'TENANT_ISOLATION_DENIED',
      message: 'Access denied: this booking does not exist within the active community.',
    });
  }

  const isParticipant = bk.learnerId === userId || bk.teacherId === userId;
  const isTenantAdmin = role === 'tenant_admin';
  if (!isParticipant && !isTenantAdmin) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: '403 Access Denied: you are not a participant or authorized moderator for this booking.',
    });
  }

  const [disputeDoc, allMessages, reportCount, reviewDocs] = await Promise.all([
    DisputeModel.findOne({ tenantId: tenant.id, bookingId: bk.id }).lean(),
    BookingMessageModel.find({ tenantId: tenant.id, bookingId: bk.id })
      .sort({ createdAtUtc: 1 })
      .lean(),
    SafetyReportModel.countDocuments({ tenantId: tenant.id, targetId: bk.id }),
    ReviewModel.find({
      tenantId: tenant.id,
      bookingId: bk.id,
      removedByModeration: false,
    }).lean(),
  ]);

  const isReported = reportCount > 0;
  const visibleMessages = isParticipant || disputeDoc || isReported ? allMessages.map(toBookingMessageDto) : [];
  const reviews = reviewDocs.map(toReviewDto);
  const alreadyReviewed = reviews.some((r) => r.authorId === userId);
  const canReview = isParticipant && bk.status === 'Completed' && !alreadyReviewed;

  const partnerId = bk.learnerId === userId ? bk.teacherId : bk.learnerId;
  const partnerProfile = await MemberProfileModel.findOne({
    tenantId: tenant.id,
    userId: partnerId,
  }).lean();

  return {
    booking: toBookingDto(bk),
    messages: visibleMessages,
    dispute: disputeDoc ? toDisputeDto(disputeDoc) : null,
    reviews,
    canReview,
    viewerRole: bk.learnerId === userId ? 'learner' : bk.teacherId === userId ? 'teacher' : 'admin',
    partnerProfile: {
      userId: partnerId,
      name: partnerProfile?.name ?? (bk.learnerId === userId ? bk.teacherName : bk.learnerName),
      timezone: partnerProfile?.timezone ?? tenant.timezone,
      ...(partnerProfile?.avatarUrl ? { avatarUrl: partnerProfile.avatarUrl } : {}),
      reliabilityLabel: partnerProfile?.reliabilityLabel ?? 'New',
    },
  };
}

export async function createBooking(
  tenant: TenantConfig,
  user: UserIdentity,
  rawBody: unknown
): Promise<{ booking: Booking; wallet: WalletSummary }> {
  const input = createBookingSchema.parse(rawBody);
  const idemKey = `createBooking:${tenant.id}:${user.id}:${input.submissionKey}`;

  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) {
    return existingIdem.responseJson as { booking: Booking; wallet: WalletSummary };
  }

  if (input.teacherId === user.id) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'You cannot book a session with yourself.',
    });
  }

  if (await isBlockedPair(tenant.id, user.id, input.teacherId)) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Booking unavailable between blocked members.',
    });
  }

  const [teacherMembership, teacherProfile] = await Promise.all([
    TenantMembershipModel.findOne({
      tenantId: tenant.id,
      userId: input.teacherId,
      status: 'active',
    }).lean(),
    MemberProfileModel.findOne({ tenantId: tenant.id, userId: input.teacherId }).lean(),
  ]);

  if (!teacherMembership || !teacherProfile) {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: `Teacher does not belong to ${tenant.name} or is unavailable.`,
    });
  }

  const offeredSkill = teacherProfile.offeredSkills.find((o) => o.skillId === input.skillId);
  if (!offeredSkill) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Selected skill is not offered by this teacher in this community.',
    });
  }

  const startMs = new Date(input.startTimeUtc).getTime();
  if (Number.isNaN(startMs) || startMs <= Date.now()) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Session start time must be in the future.',
    });
  }
  const endIso = new Date(startMs + input.durationMinutes * 60 * 1000).toISOString();

  if (!isInsideTeacherAvailability(teacherProfile, input.startTimeUtc, endIso)) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Requested time falls outside the teacher’s weekly availability slots.',
    });
  }

  const costHundredths = durationToHundredths(input.durationMinutes);
  let result!: { booking: Booking; wallet: WalletSummary };

  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) {
        result = txIdem.responseJson as { booking: Booking; wallet: WalletSummary };
        return;
      }

      if (
        (await hasCalendarOverlap(tenant.id, input.teacherId, input.startTimeUtc, endIso, undefined, dbSession)) ||
        (await hasCalendarOverlap(tenant.id, user.id, input.startTimeUtc, endIso, undefined, dbSession))
      ) {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: 'Requested time overlaps an already scheduled session.',
        });
      }

      const referenceCode = await nextBookingRefCode(tenant.slug, dbSession);
      const bookingId = `bk-${crypto.randomUUID()}`;
      const nowIso = new Date().toISOString();
      const expiryTargetMs = Math.min(Date.now() + tenant.expiryHours * 3600 * 1000, startMs);

      const newBooking: Booking = {
        id: bookingId,
        referenceCode,
        tenantId: tenant.id,
        tenantSlug: tenant.slug,
        learnerId: user.id,
        learnerName: user.name,
        teacherId: teacherProfile.userId,
        teacherName: teacherProfile.name,
        skillId: offeredSkill.skillId,
        skillName: offeredSkill.skillName,
        startTimeUtc: new Date(startMs).toISOString(),
        endTimeUtc: endIso,
        durationMinutes: input.durationMinutes,
        creditCostHundredths: costHundredths,
        status: 'Requested',
        ...(input.message ? { requestMessage: input.message } : {}),
        expiresAtUtc: new Date(expiryTargetMs).toISOString(),
        submissionKey: input.submissionKey,
        timeline: [
          {
            id: `tl-${crypto.randomUUID()}`,
            timestampUtc: nowIso,
            actorName: user.name,
            title: 'Booking requested',
            detail: `${formatCredits(costHundredths)} placed in escrow hold.`,
          },
        ],
        createdAtUtc: nowIso,
      };

      await BookingModel.create([newBooking], { session: dbSession });

      const updatedWallet = await applyWalletDeltaInSession({
        session: dbSession,
        tenantId: tenant.id,
        userId: user.id,
        type: 'hold',
        displayAmountHundredths: costHundredths,
        availableDeltaHundredths: -costHundredths,
        heldDeltaHundredths: costHundredths,
        booking: newBooking,
        description: `Escrow hold · ${offeredSkill.skillName} with ${teacherProfile.name} (#${referenceCode})`,
      });

      if (input.message) {
        await BookingMessageModel.create(
          [
            {
              id: `msg-${crypto.randomUUID()}`,
              tenantId: tenant.id,
              bookingId,
              senderId: user.id,
              senderName: user.name,
              body: input.message,
              createdAtUtc: nowIso,
            },
          ],
          { session: dbSession }
        );
      }

      await pushNotificationInSession({
        session: dbSession,
        tenantId: tenant.id,
        userId: teacherProfile.userId,
        eventType: 'request_received',
        title: `New request #${referenceCode} from ${user.name}`,
        body: `${offeredSkill.skillName} (${input.durationMinutes} min · ${formatCredits(costHundredths)})`,
        bookingId,
      });

      result = { booking: newBooking, wallet: updatedWallet };
      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: user.id, responseJson: result }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return result;
}

export async function getAuthorizedBookingOrThrow(
  tenantId: string,
  bookingId: string,
  session?: ClientSession
) {
  const bk = await BookingModel.findOne({ id: bookingId }, null, session ? { session } : undefined);
  if (!bk || bk.tenantId !== tenantId) {
    throw new AppError({
      status: 403,
      code: 'TENANT_ISOLATION_DENIED',
      message: 'Booking does not belong to the active community.',
    });
  }
  return bk;
}

export async function acceptBooking(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Booking> {
  const input = acceptBookingSchema.parse(rawBody);
  if (!isValidHttpsUrl(input.meetingLink)) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Acceptance requires a valid HTTPS meeting link (e.g., https://meet.jit.si/...).',
    });
  }

  const idemKey = `acceptBooking:${tenant.id}:${bookingId}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) return existingIdem.responseJson as Booking;

  let result!: Booking;
  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) {
        result = txIdem.responseJson as Booking;
        return;
      }

      const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId, dbSession);
      if (booking.teacherId !== user.id) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Only the addressed teacher can accept this request.',
        });
      }
      if (booking.status !== 'Requested') {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: `Cannot accept a booking in ${booking.status} state.`,
        });
      }
      const nowMs = Date.now();
      if (
        (booking.expiresAtUtc && nowMs >= new Date(booking.expiresAtUtc).getTime()) ||
        nowMs >= new Date(booking.startTimeUtc).getTime()
      ) {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: 'This booking request has expired.',
        });
      }

      if (
        (await hasCalendarOverlap(tenant.id, booking.teacherId, booking.startTimeUtc, booking.endTimeUtc, booking.id, dbSession)) ||
        (await hasCalendarOverlap(tenant.id, booking.learnerId, booking.startTimeUtc, booking.endTimeUtc, booking.id, dbSession))
      ) {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: 'Calendar conflict: another scheduled session already occupies this time slot.',
        });
      }

      booking.status = 'Scheduled';
      booking.meetingLink = input.meetingLink.trim();
      booking.disputeDeadlineUtc = new Date(
        new Date(booking.endTimeUtc).getTime() + 48 * 3600 * 1000
      ).toISOString();
      booking.timeline.push({
        id: `tl-${crypto.randomUUID()}`,
        timestampUtc: new Date().toISOString(),
        actorName: user.name,
        title: 'Request accepted',
        detail: 'Private HTTPS meeting link saved.',
      });
      await booking.save({ session: dbSession });

      await pushNotificationInSession({
        session: dbSession,
        tenantId: tenant.id,
        userId: booking.learnerId,
        eventType: 'request_accepted',
        title: `${user.name} accepted #${booking.referenceCode}`,
        body: `Your ${booking.skillName} session is confirmed. Open booking details for the meeting link.`,
        bookingId: booking.id,
      });

      result = toBookingDto(booking.toObject());
      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: user.id, responseJson: result }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return result;
}

export async function declineBooking(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Booking> {
  const input = declineBookingSchema.parse(rawBody);
  const idemKey = `declineBooking:${tenant.id}:${bookingId}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) return existingIdem.responseJson as Booking;

  let result!: Booking;
  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) {
        result = txIdem.responseJson as Booking;
        return;
      }

      const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId, dbSession);
      if (booking.teacherId !== user.id) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Only the addressed teacher can decline this request.',
        });
      }
      if (booking.status !== 'Requested') {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: `Cannot decline a booking in ${booking.status} state.`,
        });
      }

      booking.status = 'Declined';
      booking.outcomeCode = 'declined';
      booking.declineReason = input.reason || undefined;
      booking.timeline.push({
        id: `tl-${crypto.randomUUID()}`,
        timestampUtc: new Date().toISOString(),
        actorName: user.name,
        title: 'Request declined',
        detail: input.reason
          ? `Reason: ${input.reason}. Full hold (${formatCredits(booking.creditCostHundredths)}) released.`
          : `Full hold (${formatCredits(booking.creditCostHundredths)}) released to learner.`,
      });
      await booking.save({ session: dbSession });

      await applyWalletDeltaInSession({
        session: dbSession,
        tenantId: tenant.id,
        userId: booking.learnerId,
        type: 'release',
        displayAmountHundredths: booking.creditCostHundredths,
        availableDeltaHundredths: booking.creditCostHundredths,
        heldDeltaHundredths: -booking.creditCostHundredths,
        booking,
        description: `Hold released (request declined) · ${booking.skillName} (#${booking.referenceCode})`,
      });

      await pushNotificationInSession({
        session: dbSession,
        tenantId: tenant.id,
        userId: booking.learnerId,
        eventType: 'request_declined',
        title: `${user.name} declined #${booking.referenceCode}`,
        body: `${formatCredits(booking.creditCostHundredths)} returned to your available balance.`,
        bookingId: booking.id,
      });

      result = toBookingDto(booking.toObject());
      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: user.id, responseJson: result }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return result;
}

export async function withdrawBooking(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Booking> {
  const input = submissionKeyOnlySchema.parse(rawBody);
  const idemKey = `withdrawBooking:${tenant.id}:${bookingId}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) return existingIdem.responseJson as Booking;

  let result!: Booking;
  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) {
        result = txIdem.responseJson as Booking;
        return;
      }

      const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId, dbSession);
      if (booking.learnerId !== user.id) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Only the learner can withdraw a pending request.',
        });
      }
      if (booking.status !== 'Requested') {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: 'Only pending requests can be withdrawn.',
        });
      }

      booking.status = 'Cancelled';
      booking.outcomeCode = 'learner_cancel_full';
      booking.timeline.push({
        id: `tl-${crypto.randomUUID()}`,
        timestampUtc: new Date().toISOString(),
        actorName: user.name,
        title: 'Request withdrawn',
        detail: `Full hold (${formatCredits(booking.creditCostHundredths)}) returned to learner.`,
      });
      await booking.save({ session: dbSession });

      await applyWalletDeltaInSession({
        session: dbSession,
        tenantId: tenant.id,
        userId: booking.learnerId,
        type: 'refund',
        displayAmountHundredths: booking.creditCostHundredths,
        availableDeltaHundredths: booking.creditCostHundredths,
        heldDeltaHundredths: -booking.creditCostHundredths,
        booking,
        description: `Withdrawn request refund · ${booking.skillName} (#${booking.referenceCode})`,
      });

      result = toBookingDto(booking.toObject());
      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: user.id, responseJson: result }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return result;
}

export async function cancelBooking(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Booking> {
  const input = submissionKeyOnlySchema.parse(rawBody);
  const idemKey = `cancelBooking:${tenant.id}:${bookingId}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) return existingIdem.responseJson as Booking;

  let result!: Booking;
  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) {
        result = txIdem.responseJson as Booking;
        return;
      }

      const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId, dbSession);
      if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Only booking participants can cancel.',
        });
      }
      if (booking.status !== 'Scheduled') {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: `Cannot cancel booking in ${booking.status} state.`,
        });
      }

      const startMs = new Date(booking.startTimeUtc).getTime();
      const nowMs = Date.now();
      if (nowMs >= startMs) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message:
            'Cancellation is not allowed after the scheduled start time. Use the session report / no-show flow instead.',
        });
      }

      const hoursBeforeStart = (startMs - nowMs) / (3600 * 1000);
      const isLearner = booking.learnerId === user.id;

      if (isLearner && hoursBeforeStart < tenant.cancellationWindowHours) {
        const teacherShare = Math.floor(booking.creditCostHundredths / 2);
        const learnerRefund = booking.creditCostHundredths - teacherShare;

        booking.status = 'Cancelled';
        booking.outcomeCode = 'learner_cancel_split';
        booking.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: new Date().toISOString(),
          actorName: user.name,
          title: 'Late cancellation (<24h before start)',
          detail: `Hold split equally: ${formatCredits(learnerRefund)} refunded to learner, ${formatCredits(teacherShare)} awarded to teacher.`,
        });
        await booking.save({ session: dbSession });

        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          type: 'refund',
          displayAmountHundredths: learnerRefund,
          availableDeltaHundredths: learnerRefund,
          heldDeltaHundredths: -learnerRefund,
          booking,
          description: `Late cancellation 50% refund · ${booking.skillName} (#${booking.referenceCode})`,
        });

        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          type: 'penalty',
          displayAmountHundredths: teacherShare,
          availableDeltaHundredths: 0,
          heldDeltaHundredths: -teacherShare,
          booking,
          description: `Late cancellation 50% fee to ${booking.teacherName} (#${booking.referenceCode})`,
        });

        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.teacherId,
          type: 'earn',
          displayAmountHundredths: teacherShare,
          availableDeltaHundredths: teacherShare,
          heldDeltaHundredths: 0,
          booking,
          description: `Late cancellation compensation (50%) from ${booking.learnerName} (#${booking.referenceCode})`,
        });

        await pushNotificationInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.teacherId,
          eventType: 'booking_cancelled',
          title: `Booking #${booking.referenceCode} cancelled late`,
          body: `${user.name} cancelled <24h before start. +${formatCredits(teacherShare)} awarded to you.`,
          bookingId: booking.id,
        });
      } else {
        booking.status = 'Cancelled';
        booking.outcomeCode = isLearner ? 'learner_cancel_full' : 'teacher_cancel';
        booking.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: new Date().toISOString(),
          actorName: user.name,
          title: isLearner ? 'Cancelled (>=24h before start)' : 'Cancelled by teacher',
          detail: `Full hold (${formatCredits(booking.creditCostHundredths)}) refunded to learner.${
            !isLearner ? ' Teacher reliability strike recorded.' : ''
          }`,
        });
        await booking.save({ session: dbSession });

        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          type: 'refund',
          displayAmountHundredths: booking.creditCostHundredths,
          availableDeltaHundredths: booking.creditCostHundredths,
          heldDeltaHundredths: -booking.creditCostHundredths,
          booking,
          description: `Full cancellation refund · ${booking.skillName} (#${booking.referenceCode})`,
        });

        if (!isLearner) {
          const prof = await MemberProfileModel.findOne({
            tenantId: tenant.id,
            userId: booking.teacherId,
          }).session(dbSession);
          if (prof) {
            prof.strikesLast90Days += 1;
            if (prof.strikesLast90Days >= 2) {
              prof.reliabilityLabel = 'Needs attention';
            }
            await prof.save({ session: dbSession });
          }
        }

        const otherUser = isLearner ? booking.teacherId : booking.learnerId;
        await pushNotificationInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: otherUser,
          eventType: 'booking_cancelled',
          title: `Booking #${booking.referenceCode} cancelled`,
          body: isLearner
            ? `${user.name} cancelled well in advance.`
            : `${user.name} cancelled the session. ${formatCredits(booking.creditCostHundredths)} refunded in full.`,
          bookingId: booking.id,
        });
      }

      result = toBookingDto(booking.toObject());
      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: user.id, responseJson: result }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return result;
}

export async function updateMeetingLink(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Booking> {
  const input = meetingLinkOnlySchema.parse(rawBody);
  if (!isValidHttpsUrl(input.meetingLink)) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Meeting link must be a valid HTTPS URL.',
    });
  }

  const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId);
  if (booking.teacherId !== user.id) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Only the teacher can update the meeting link.',
    });
  }
  booking.meetingLink = input.meetingLink.trim();
  booking.timeline.push({
    id: `tl-${crypto.randomUUID()}`,
    timestampUtc: new Date().toISOString(),
    actorName: user.name,
    title: 'Meeting link updated',
  });
  await booking.save();
  return toBookingDto(booking.toObject());
}

export async function confirmDelivery(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Booking> {
  const input = submissionKeyOnlySchema.parse(rawBody);
  const idemKey = `confirmDelivery:${tenant.id}:${bookingId}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) return existingIdem.responseJson as Booking;

  let result!: Booking;
  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) {
        result = txIdem.responseJson as Booking;
        return;
      }

      const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId, dbSession);
      if (booking.teacherId !== user.id) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Only the teacher can confirm delivery.',
        });
      }
      if (['Disputed', 'Cancelled', 'Resolved'].includes(booking.status)) {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: `Cannot confirm delivery in ${booking.status} state.`,
        });
      }
      if (Date.now() < new Date(booking.endTimeUtc).getTime()) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Delivery confirmation opens only after the scheduled session end time.',
        });
      }
      if (booking.teacherConfirmedAtUtc) {
        result = toBookingDto(booking.toObject());
        return;
      }

      const nowIso = new Date().toISOString();
      booking.teacherConfirmedAtUtc = nowIso;
      booking.deliveredAtUtc = nowIso;

      if (booking.learnerConfirmedAtUtc) {
        booking.status = 'Completed';
        booking.outcomeCode = 'mutual_confirmation';
        booking.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: nowIso,
          actorName: user.name,
          title: 'Teacher confirmed delivery — hold settled once',
          detail: `Both parties confirmed. ${formatCredits(booking.creditCostHundredths)} released to ${booking.teacherName}.`,
        });
        await booking.save({ session: dbSession });
        await settleHoldToTeacherInSession(dbSession, booking.toObject(), 'Mutually confirmed session');
      } else {
        booking.status = 'Delivered';
        booking.autoReleaseAtUtc = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
        booking.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: nowIso,
          actorName: user.name,
          title: 'Teacher confirmed delivery',
          detail: 'Waiting for learner receipt confirmation (auto-releases after 48h if no dispute).',
        });
        await booking.save({ session: dbSession });
        await pushNotificationInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.learnerId,
          eventType: 'session_completed',
          title: `${user.name} marked #${booking.referenceCode} delivered`,
          body: 'Please confirm receipt in Booking Details or report an issue within 48 hours.',
          bookingId: booking.id,
        });
      }

      result = toBookingDto(booking.toObject());
      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: user.id, responseJson: result }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return result;
}

export async function confirmReceipt(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Booking> {
  const input = submissionKeyOnlySchema.parse(rawBody);
  const idemKey = `confirmReceipt:${tenant.id}:${bookingId}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) return existingIdem.responseJson as Booking;

  let result!: Booking;
  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) {
        result = txIdem.responseJson as Booking;
        return;
      }

      const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId, dbSession);
      if (booking.learnerId !== user.id) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Only the learner can confirm session receipt.',
        });
      }
      if (['Disputed', 'Cancelled', 'Resolved'].includes(booking.status)) {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: `Cannot confirm receipt in ${booking.status} state.`,
        });
      }
      if (Date.now() < new Date(booking.endTimeUtc).getTime()) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Receipt confirmation opens only after the scheduled session end time.',
        });
      }
      if (booking.learnerConfirmedAtUtc) {
        result = toBookingDto(booking.toObject());
        return;
      }

      const nowIso = new Date().toISOString();
      booking.learnerConfirmedAtUtc = nowIso;

      if (booking.teacherConfirmedAtUtc) {
        booking.status = 'Completed';
        booking.outcomeCode = 'mutual_confirmation';
        booking.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: nowIso,
          actorName: user.name,
          title: 'Learner confirmed receipt — hold settled once',
          detail: `Both parties confirmed. ${formatCredits(booking.creditCostHundredths)} released to ${booking.teacherName}.`,
        });
        await booking.save({ session: dbSession });
        await settleHoldToTeacherInSession(dbSession, booking.toObject(), 'Mutually confirmed session');
      } else {
        booking.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: nowIso,
          actorName: user.name,
          title: 'Learner confirmed receipt',
          detail: 'Waiting for teacher delivery confirmation to release escrow.',
        });
        await booking.save({ session: dbSession });
        await pushNotificationInSession({
          session: dbSession,
          tenantId: tenant.id,
          userId: booking.teacherId,
          eventType: 'session_completed',
          title: `${user.name} confirmed receipt for #${booking.referenceCode}`,
          body: 'Confirm delivery in Booking Details to settle your credits.',
          bookingId: booking.id,
        });
      }

      result = toBookingDto(booking.toObject());
      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: user.id, responseJson: result }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return result;
}

export async function sendBookingMessage(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<BookingMessage[]> {
  const input = sendMessageSchema.parse(rawBody);
  const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId);

  if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Only booking participants can message in this thread.',
    });
  }
  if (await isBlockedPair(tenant.id, booking.learnerId, booking.teacherId)) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Messaging disabled because one party blocked the other.',
    });
  }

  await BookingMessageModel.create({
    id: `msg-${crypto.randomUUID()}`,
    tenantId: tenant.id,
    bookingId: booking.id,
    senderId: user.id,
    senderName: user.name,
    body: input.body,
    createdAtUtc: new Date().toISOString(),
  });

  const otherId = booking.learnerId === user.id ? booking.teacherId : booking.learnerId;
  await pushNotificationInSession({
    tenantId: tenant.id,
    userId: otherId,
    eventType: 'new_message',
    title: `New message on #${booking.referenceCode}`,
    body: `${user.name}: ${input.body.slice(0, 72)}${input.body.length > 72 ? '…' : ''}`,
    bookingId: booking.id,
  });

  const all = await BookingMessageModel.find({
    tenantId: tenant.id,
    bookingId: booking.id,
  })
    .sort({ createdAtUtc: 1 })
    .lean();

  return all.map(toBookingMessageDto);
}
