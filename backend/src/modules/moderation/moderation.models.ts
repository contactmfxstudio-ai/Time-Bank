import mongoose, { Schema } from 'mongoose';
import type {
  DisputeCase,
  DisputeResolution,
  DisputeStatus,
  ReportStatus,
  ReportTargetType,
  SafetyReport,
  SupportTicket,
} from '../../../../src/types/domain.ts';

const disputeSchema = new Schema<DisputeCase>(
  {
    id: { type: String, required: true, unique: true, index: true },
    caseNumber: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    bookingRef: { type: String, required: true },
    skillName: { type: String, required: true },
    learnerId: { type: String, required: true },
    learnerName: { type: String, required: true },
    teacherId: { type: String, required: true },
    teacherName: { type: String, required: true },
    heldHundredths: { type: Number, required: true },
    openedByUserId: { type: String, required: true },
    reasonCategory: {
      type: String,
      enum: ['teacher_no_show', 'learner_no_show_contested', 'not_as_described', 'technical_failure', 'other'],
      required: true,
    },
    openerStatement: { type: String, required: true },
    openerEvidenceUrl: { type: String },
    responderStatement: { type: String },
    responderSubmittedAtUtc: { type: String },
    responseDeadlineUtc: { type: String, required: true },
    status: { type: String, enum: ['Open', 'Responded', 'Resolved'] satisfies DisputeStatus[], required: true },
    resolution: { type: String, enum: ['release_to_teacher', 'refund_learner', 'split_equal'] satisfies DisputeResolution[] },
    resolutionReason: { type: String },
    resolvedByName: { type: String },
    resolvedAtUtc: { type: String },
    openedAtUtc: { type: String, required: true },
  },
  { collection: 'disputes' }
);

disputeSchema.index({ tenantId: 1, bookingId: 1 }, { unique: true });

export const DisputeModel = mongoose.model<DisputeCase>('Dispute', disputeSchema);

export function toDisputeDto(doc: DisputeCase): DisputeCase {
  return {
    id: doc.id,
    caseNumber: doc.caseNumber,
    tenantId: doc.tenantId,
    bookingId: doc.bookingId,
    bookingRef: doc.bookingRef,
    skillName: doc.skillName,
    learnerId: doc.learnerId,
    learnerName: doc.learnerName,
    teacherId: doc.teacherId,
    teacherName: doc.teacherName,
    heldHundredths: doc.heldHundredths,
    openedByUserId: doc.openedByUserId,
    reasonCategory: doc.reasonCategory,
    openerStatement: doc.openerStatement,
    ...(doc.openerEvidenceUrl ? { openerEvidenceUrl: doc.openerEvidenceUrl } : {}),
    ...(doc.responderStatement ? { responderStatement: doc.responderStatement } : {}),
    ...(doc.responderSubmittedAtUtc ? { responderSubmittedAtUtc: doc.responderSubmittedAtUtc } : {}),
    responseDeadlineUtc: doc.responseDeadlineUtc,
    status: doc.status,
    ...(doc.resolution ? { resolution: doc.resolution } : {}),
    ...(doc.resolutionReason ? { resolutionReason: doc.resolutionReason } : {}),
    ...(doc.resolvedByName ? { resolvedByName: doc.resolvedByName } : {}),
    ...(doc.resolvedAtUtc ? { resolvedAtUtc: doc.resolvedAtUtc } : {}),
    openedAtUtc: doc.openedAtUtc,
  };
}

const safetyReportSchema = new Schema<SafetyReport>(
  {
    id: { type: String, required: true, unique: true },
    referenceNumber: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    reporterId: { type: String, required: true, index: true },
    reporterName: { type: String, required: true },
    targetType: {
      type: String,
      enum: ['user', 'profile', 'review', 'booking', 'message'] satisfies ReportTargetType[],
      required: true,
    },
    targetId: { type: String, required: true },
    targetLabel: { type: String, required: true },
    category: { type: String, required: true },
    description: { type: String, required: true },
    status: { type: String, enum: ['Open', 'Actioned', 'Dismissed'] satisfies ReportStatus[], required: true },
    moderationAction: { type: String, enum: ['dismiss', 'warn', 'remove_review', 'suspend_user'] },
    moderationNote: { type: String },
    createdAtUtc: { type: String, required: true },
    updatedAtUtc: { type: String, required: true },
  },
  { collection: 'safety_reports' }
);

safetyReportSchema.index({ tenantId: 1, reporterId: 1, targetId: 1, createdAtUtc: -1 });

export const SafetyReportModel = mongoose.model<SafetyReport>('SafetyReport', safetyReportSchema);

export function toSafetyReportDto(doc: SafetyReport): SafetyReport {
  return {
    id: doc.id,
    referenceNumber: doc.referenceNumber,
    tenantId: doc.tenantId,
    reporterId: doc.reporterId,
    reporterName: doc.reporterName,
    targetType: doc.targetType,
    targetId: doc.targetId,
    targetLabel: doc.targetLabel,
    category: doc.category,
    description: doc.description,
    status: doc.status,
    ...(doc.moderationAction ? { moderationAction: doc.moderationAction } : {}),
    ...(doc.moderationNote ? { moderationNote: doc.moderationNote } : {}),
    createdAtUtc: doc.createdAtUtc,
    updatedAtUtc: doc.updatedAtUtc,
  };
}

const supportTicketSchema = new Schema<SupportTicket>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    referenceNumber: { type: String, required: true, unique: true },
    email: { type: String, required: true },
    subject: { type: String, required: true },
    message: { type: String, required: true },
    status: { type: String, enum: ['Open', 'Reviewed'], required: true, default: 'Open' },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'support_tickets' }
);

export const SupportTicketModel = mongoose.model<SupportTicket>('SupportTicket', supportTicketSchema);
