import mongoose, { Schema } from 'mongoose';
import type { Booking, BookingTimelineEvent, NoShowClaim } from '../../../../src/types/domain.ts';

const timelineSchema = new Schema<BookingTimelineEvent>(
  {
    id: { type: String, required: true },
    timestampUtc: { type: String, required: true },
    actorName: { type: String, required: true },
    title: { type: String, required: true },
    detail: { type: String },
  },
  { _id: false }
);

const noShowClaimSchema = new Schema<NoShowClaim>(
  {
    claimedByUserId: { type: String, required: true },
    claimedByName: { type: String, required: true },
    claimedAtUtc: { type: String, required: true },
    contestDeadlineUtc: { type: String, required: true },
    contested: { type: Boolean, required: true, default: false },
  },
  { _id: false }
);

const bookingSchema = new Schema<Booking>(
  {
    id: { type: String, required: true, unique: true, index: true },
    referenceCode: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    tenantSlug: { type: String, required: true },
    learnerId: { type: String, required: true, index: true },
    learnerName: { type: String, required: true },
    teacherId: { type: String, required: true, index: true },
    teacherName: { type: String, required: true },
    skillId: { type: String, required: true },
    skillName: { type: String, required: true },
    startTimeUtc: { type: String, required: true },
    endTimeUtc: { type: String, required: true },
    durationMinutes: { type: Number, enum: [30, 60, 90, 120], required: true },
    creditCostHundredths: { type: Number, required: true },
    status: {
      type: String,
      enum: [
        'Requested',
        'Scheduled',
        'Delivered',
        'Completed',
        'Declined',
        'Expired',
        'Cancelled',
        'Disputed',
        'Resolved',
      ],
      required: true,
    },
    outcomeCode: { type: String },
    meetingLink: { type: String },
    requestMessage: { type: String },
    declineReason: { type: String },
    teacherConfirmedAtUtc: { type: String },
    learnerConfirmedAtUtc: { type: String },
    deliveredAtUtc: { type: String },
    autoReleaseAtUtc: { type: String },
    disputeDeadlineUtc: { type: String },
    expiresAtUtc: { type: String },
    noShowClaim: { type: noShowClaimSchema, default: undefined },
    submissionKey: { type: String, required: true },
    timeline: { type: [timelineSchema], default: [] },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'bookings' }
);

bookingSchema.index({ tenantId: 1, teacherId: 1, status: 1 });
bookingSchema.index({ tenantId: 1, learnerId: 1, status: 1 });
bookingSchema.index({ tenantId: 1, referenceCode: 1 }, { unique: true });

export const BookingModel = mongoose.model<Booking>('Booking', bookingSchema);

export function toBookingDto(doc: Booking): Booking {
  return {
    id: doc.id,
    referenceCode: doc.referenceCode,
    tenantId: doc.tenantId,
    tenantSlug: doc.tenantSlug,
    learnerId: doc.learnerId,
    learnerName: doc.learnerName,
    teacherId: doc.teacherId,
    teacherName: doc.teacherName,
    skillId: doc.skillId,
    skillName: doc.skillName,
    startTimeUtc: doc.startTimeUtc,
    endTimeUtc: doc.endTimeUtc,
    durationMinutes: doc.durationMinutes,
    creditCostHundredths: doc.creditCostHundredths,
    status: doc.status,
    ...(doc.outcomeCode ? { outcomeCode: doc.outcomeCode } : {}),
    ...(doc.meetingLink ? { meetingLink: doc.meetingLink } : {}),
    ...(doc.requestMessage ? { requestMessage: doc.requestMessage } : {}),
    ...(doc.declineReason ? { declineReason: doc.declineReason } : {}),
    ...(doc.teacherConfirmedAtUtc ? { teacherConfirmedAtUtc: doc.teacherConfirmedAtUtc } : {}),
    ...(doc.learnerConfirmedAtUtc ? { learnerConfirmedAtUtc: doc.learnerConfirmedAtUtc } : {}),
    ...(doc.deliveredAtUtc ? { deliveredAtUtc: doc.deliveredAtUtc } : {}),
    ...(doc.autoReleaseAtUtc ? { autoReleaseAtUtc: doc.autoReleaseAtUtc } : {}),
    ...(doc.disputeDeadlineUtc ? { disputeDeadlineUtc: doc.disputeDeadlineUtc } : {}),
    ...(doc.expiresAtUtc ? { expiresAtUtc: doc.expiresAtUtc } : {}),
    ...(doc.noShowClaim ? { noShowClaim: doc.noShowClaim } : {}),
    submissionKey: doc.submissionKey,
    timeline: doc.timeline.map((t) => ({
      id: t.id,
      timestampUtc: t.timestampUtc,
      actorName: t.actorName,
      title: t.title,
      ...(t.detail ? { detail: t.detail } : {}),
    })),
    createdAtUtc: doc.createdAtUtc,
  };
}
