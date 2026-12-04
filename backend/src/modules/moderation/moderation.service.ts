import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../middleware/errorHandler.ts';
import { isValidHttpsUrl } from '../../utils/format.ts';
import { BookingModel, toBookingDto } from '../bookings/booking.models.ts';
import { getAuthorizedBookingOrThrow, getBookingDetail } from '../bookings/booking.service.ts';
import { MemberProfileModel } from '../members/member.models.ts';
import { IdempotencyModel } from '../wallet/idempotency.models.ts';
import { pushNotificationInSession } from '../wallet/wallet.service.ts';
import {
  DisputeModel,
  SafetyReportModel,
  SupportTicketModel,
  toSafetyReportDto,
} from './moderation.models.ts';
import { ReviewModel, toReviewDto } from './review.models.ts';
import type { BookingDetailResponse } from '../../../../src/api/client.ts';
import type {
  Booking,
  Review,
  SafetyReport,
  SupportTicket,
  TenantConfig,
  UserIdentity,
} from '../../../../src/types/domain.ts';

export const openDisputeSchema = z
  .object({
    reasonCategory: z.enum([
      'teacher_no_show',
      'learner_no_show_contested',
      'not_as_described',
      'technical_failure',
      'other',
    ]),
    statement: z
      .string()
      .trim()
      .min(10, 'Dispute statement must be between 10 and 1000 characters.')
      .max(1000, 'Dispute statement must be between 10 and 1000 characters.'),
    evidenceUrl: z.string().trim().max(500).optional(),
    submissionKey: z.string().trim().min(4).max(120),
  })
  .strict();

export const statementAndKeySchema = z
  .object({
    statement: z
      .string()
      .trim()
      .min(10, 'Statement must be between 10 and 1000 characters.')
      .max(1000, 'Statement must be between 10 and 1000 characters.'),
    submissionKey: z.string().trim().min(4).max(120),
  })
  .strict();

export const submissionKeySchema = z
  .object({
    submissionKey: z.string().trim().min(4).max(120),
  })
  .strict();

export const submitReviewSchema = z
  .object({
    rating: z.number().int().min(1, 'Rating must be between 1 and 5.').max(5, 'Rating must be between 1 and 5.'),
    comment: z.string().trim().max(500, 'Comment cannot exceed 500 characters.').default(''),
  })
  .strict();

export const submitReportSchema = z
  .object({
    targetType: z.enum(['user', 'profile', 'review', 'booking', 'message']),
    targetId: z.string().trim().min(1).max(80),
    targetLabel: z.string().trim().min(1).max(200),
    category: z.string().trim().min(1).max(80),
    description: z
      .string()
      .trim()
      .min(10, 'Report description must be between 10 and 1000 characters.')
      .max(1000, 'Report description must be between 10 and 1000 characters.'),
  })
  .strict();

export const submitSupportSchema = z
  .object({
    email: z.string().trim().email('Valid contact email required.').max(254),
    subject: z.string().trim().max(200).default('General inquiry'),
    message: z
      .string()
      .trim()
      .min(10, 'Please describe your request (min 10 chars).')
      .max(2000),
  })
  .strict();

export async function reportNoShow(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Booking> {
  const input = submissionKeySchema.parse(rawBody);
  const idemKey = `reportNoShow:${tenant.id}:${bookingId}:${input.submissionKey}`;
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
          message: 'Only the teacher can file a learner no-show claim here.',
        });
      }
      if (booking.status !== 'Scheduled') {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: 'No-show claim is only valid for scheduled sessions.',
        });
      }
      const startPlus15 = new Date(booking.startTimeUtc).getTime() + 15 * 60 * 1000;
      if (Date.now() < startPlus15) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Learner no-show can be reported starting 15 minutes after the scheduled start time.',
        });
      }

      const nowIso = new Date().toISOString();
      const contestDeadlineUtc = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
      booking.noShowClaim = {
        claimedByUserId: user.id,
        claimedByName: user.name,
        claimedAtUtc: nowIso,
        contestDeadlineUtc,
        contested: false,
      };
      booking.timeline.push({
        id: `tl-${crypto.randomUUID()}`,
        timestampUtc: nowIso,
        actorName: user.name,
        title: 'Teacher reported learner no-show',
        detail: 'Learner has 48 hours to contest before credits settle to teacher.',
      });
      await booking.save({ session: dbSession });

      await pushNotificationInSession({
        session: dbSession,
        tenantId: tenant.id,
        userId: booking.learnerId,
        eventType: 'dispute_update',
        title: `No-show claim filed on #${booking.referenceCode}`,
        body: 'You have 48 hours to contest this claim from Booking Details.',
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

export async function openBookingDispute(
  tenant: TenantConfig,
  user: UserIdentity,
  role: 'member' | 'tenant_admin',
  bookingId: string,
  rawBody: unknown
): Promise<BookingDetailResponse> {
  const input = openDisputeSchema.parse(rawBody);
  if (input.evidenceUrl && input.evidenceUrl.length > 0 && !isValidHttpsUrl(input.evidenceUrl)) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Optional evidence link must be a valid HTTPS URL.',
    });
  }

  const idemKey = `openDispute:${tenant.id}:${bookingId}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (existingIdem) {
    return getBookingDetail(tenant, user.id, role, bookingId);
  }

  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const txIdem = await IdempotencyModel.findOne({ key: idemKey }).session(dbSession).lean();
      if (txIdem) return;

      const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId, dbSession);
      if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Only participants can open a session dispute.',
        });
      }
      if (booking.status !== 'Scheduled' && booking.status !== 'Delivered') {
        throw new AppError({
          status: 409,
          code: 'CONFLICT',
          message: `Cannot open a session dispute in ${booking.status} state.`,
        });
      }
      if (booking.disputeDeadlineUtc && Date.now() > new Date(booking.disputeDeadlineUtc).getTime()) {
        throw new AppError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'The 48-hour dispute window has closed. Please contact monitored support.',
        });
      }

      const existingCount = await DisputeModel.countDocuments({}).session(dbSession);
      const caseNumber = `DISP-${110 + existingCount + 1}-${crypto.randomInt(10, 99)}`;
      const nowIso = new Date().toISOString();

      await DisputeModel.create(
        [
          {
            id: `disp-${crypto.randomUUID()}`,
            caseNumber,
            tenantId: tenant.id,
            bookingId: booking.id,
            bookingRef: booking.referenceCode,
            skillName: booking.skillName,
            learnerId: booking.learnerId,
            learnerName: booking.learnerName,
            teacherId: booking.teacherId,
            teacherName: booking.teacherName,
            heldHundredths: booking.creditCostHundredths,
            openedByUserId: user.id,
            reasonCategory: input.reasonCategory,
            openerStatement: input.statement,
            ...(input.evidenceUrl ? { openerEvidenceUrl: input.evidenceUrl } : {}),
            responseDeadlineUtc: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
            status: 'Open',
            openedAtUtc: nowIso,
          },
        ],
        { session: dbSession }
      );

      booking.status = 'Disputed';
      booking.autoReleaseAtUtc = undefined;
      booking.timeline.push({
        id: `tl-${crypto.randomUUID()}`,
        timestampUtc: nowIso,
        actorName: user.name,
        title: `Session dispute opened (#${caseNumber})`,
        detail: `Escrow hold (${(booking.creditCostHundredths / 100).toFixed(2)} cr) frozen until moderator decision.`,
      });
      await booking.save({ session: dbSession });

      const otherId = booking.learnerId === user.id ? booking.teacherId : booking.learnerId;
      await pushNotificationInSession({
        session: dbSession,
        tenantId: tenant.id,
        userId: otherId,
        eventType: 'dispute_update',
        title: `Dispute #${caseNumber} opened on #${booking.referenceCode}`,
        body: 'Credits are frozen in escrow. You have 48 hours to submit your response statement.',
        bookingId: booking.id,
      });

      await IdempotencyModel.create(
        [{ key: idemKey, tenantId: tenant.id, userId: user.id, responseJson: { ok: true } }],
        { session: dbSession }
      );
    });
  } finally {
    await dbSession.endSession();
  }

  return getBookingDetail(tenant, user.id, role, bookingId);
}

export async function contestNoShow(
  tenant: TenantConfig,
  user: UserIdentity,
  role: 'member' | 'tenant_admin',
  bookingId: string,
  rawBody: unknown
): Promise<BookingDetailResponse> {
  const input = statementAndKeySchema.parse(rawBody);
  const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId);
  if (booking.learnerId !== user.id || !booking.noShowClaim) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'No active learner no-show claim to contest.',
    });
  }
  await BookingModel.updateOne(
    { id: booking.id, tenantId: tenant.id },
    { $set: { 'noShowClaim.contested': true } }
  );
  return openBookingDispute(tenant, user, role, bookingId, {
    reasonCategory: 'learner_no_show_contested',
    statement: input.statement,
    submissionKey: input.submissionKey,
  });
}

export async function respondToDispute(
  tenant: TenantConfig,
  user: UserIdentity,
  role: 'member' | 'tenant_admin',
  bookingId: string,
  rawBody: unknown
): Promise<BookingDetailResponse> {
  const input = statementAndKeySchema.parse(rawBody);
  const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId);
  const dispute = await DisputeModel.findOne({ tenantId: tenant.id, bookingId: booking.id });
  if (!dispute) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Dispute case not found.' });
  }
  if (dispute.openedByUserId === user.id) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Only the responding party can attach a reply statement.',
    });
  }
  if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Only booking participants can respond to this dispute.',
    });
  }

  const idemKey = `respondDispute:${tenant.id}:${dispute.id}:${input.submissionKey}`;
  const existingIdem = await IdempotencyModel.findOne({ key: idemKey }).lean();
  if (!existingIdem) {
    const nowIso = new Date().toISOString();
    dispute.responderStatement = input.statement;
    dispute.responderSubmittedAtUtc = nowIso;
    dispute.status = 'Responded';
    await dispute.save();

    booking.timeline.push({
      id: `tl-${crypto.randomUUID()}`,
      timestampUtc: nowIso,
      actorName: user.name,
      title: `Dispute response submitted (#${dispute.caseNumber})`,
    });
    await booking.save();

    await IdempotencyModel.create({
      key: idemKey,
      tenantId: tenant.id,
      userId: user.id,
      responseJson: { ok: true },
    });
  }

  return getBookingDetail(tenant, user.id, role, bookingId);
}

export async function recalculateProfileRatings(
  tenantId: string,
  subjectId: string
): Promise<void> {
  const validReviews = await ReviewModel.find({
    tenantId,
    subjectId,
    removedByModeration: false,
  }).lean();
  const reviewCount = validReviews.length;
  const ratingAvg =
    reviewCount >= 3
      ? Number(
          (validReviews.reduce((acc, r) => acc + r.rating, 0) / reviewCount).toFixed(1)
        )
      : null;

  await MemberProfileModel.updateOne(
    { tenantId, userId: subjectId },
    { $set: { reviewCount, ratingAvg } }
  );
}

export async function submitBookingReview(
  tenant: TenantConfig,
  user: UserIdentity,
  bookingId: string,
  rawBody: unknown
): Promise<Review> {
  const input = submitReviewSchema.parse(rawBody);
  const booking = await getAuthorizedBookingOrThrow(tenant.id, bookingId);
  if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
    throw new AppError({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Only booking participants can review.',
    });
  }
  if (booking.status !== 'Completed') {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Only completed sessions can be rated.',
    });
  }

  const existing = await ReviewModel.findOne({
    tenantId: tenant.id,
    bookingId: booking.id,
    authorId: user.id,
  }).lean();
  if (existing) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'You have already rated this session.',
    });
  }

  const subjectId = booking.learnerId === user.id ? booking.teacherId : booking.learnerId;
  const rev: Review = {
    id: `rev-${crypto.randomUUID()}`,
    tenantId: tenant.id,
    bookingId: booking.id,
    authorId: user.id,
    authorName: user.name,
    subjectId,
    rating: input.rating,
    comment: input.comment,
    removedByModeration: false,
    createdAtUtc: new Date().toISOString(),
  };

  await ReviewModel.create(rev);
  await recalculateProfileRatings(tenant.id, subjectId);

  return toReviewDto(rev);
}

export async function submitSafetyReport(
  tenant: TenantConfig,
  user: UserIdentity,
  rawBody: unknown
): Promise<SafetyReport> {
  const input = submitReportSchema.parse(rawBody);
  const dayAgoIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

  const existing = await SafetyReportModel.findOne({
    tenantId: tenant.id,
    reporterId: user.id,
    targetId: input.targetId,
    createdAtUtc: { $gte: dayAgoIso },
  });

  if (existing) {
    existing.description = `${existing.description}\n[Follow-up]: ${input.description}`.slice(0, 1000);
    existing.updatedAtUtc = new Date().toISOString();
    await existing.save();
    return toSafetyReportDto(existing.toObject());
  }

  const count = await SafetyReportModel.countDocuments({});
  const nowIso = new Date().toISOString();
  const rep: SafetyReport = {
    id: `rep-${crypto.randomUUID()}`,
    referenceNumber: `REP-${400 + count + 1}-${crypto.randomInt(10, 99)}`,
    tenantId: tenant.id,
    reporterId: user.id,
    reporterName: user.name,
    targetType: input.targetType,
    targetId: input.targetId,
    targetLabel: input.targetLabel,
    category: input.category,
    description: input.description,
    status: 'Open',
    createdAtUtc: nowIso,
    updatedAtUtc: nowIso,
  };
  await SafetyReportModel.create(rep);
  return toSafetyReportDto(rep);
}

export async function listMyReports(tenantId: string, userId: string): Promise<SafetyReport[]> {
  const docs = await SafetyReportModel.find({ tenantId, reporterId: userId })
    .sort({ createdAtUtc: -1 })
    .lean();
  return docs.map(toSafetyReportDto);
}

export async function submitSupportTicket(
  tenantId: string,
  rawBody: unknown
): Promise<SupportTicket> {
  const input = submitSupportSchema.parse(rawBody);
  const count = await SupportTicketModel.countDocuments({});
  const ticket: SupportTicket = {
    id: `sup-${crypto.randomUUID()}`,
    tenantId,
    referenceNumber: `SUP-${100 + count + 1}-${crypto.randomInt(10, 99)}`,
    email: input.email.toLowerCase(),
    subject: input.subject || 'General inquiry',
    message: input.message,
    status: 'Open',
    createdAtUtc: new Date().toISOString(),
  };
  await SupportTicketModel.create(ticket);
  return ticket;
}
