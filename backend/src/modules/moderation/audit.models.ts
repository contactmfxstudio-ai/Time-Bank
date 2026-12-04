import crypto from 'node:crypto';
import mongoose, { Schema } from 'mongoose';
import type { AuditLogEntry } from '../../../../src/types/domain.ts';

const auditLogSchema = new Schema<AuditLogEntry>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, index: true },
    scope: { type: String, enum: ['tenant', 'platform'], required: true, index: true },
    actorId: { type: String, required: true },
    actorName: { type: String, required: true },
    action: { type: String, required: true },
    objectType: { type: String, required: true },
    objectId: { type: String, required: true },
    beforeValue: { type: String },
    afterValue: { type: String },
    reason: { type: String },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'audit_logs' }
);

auditLogSchema.index({ scope: 1, createdAtUtc: -1 });
auditLogSchema.index({ tenantId: 1, createdAtUtc: -1 });

export const AuditLogModel = mongoose.model<AuditLogEntry>('AuditLog', auditLogSchema);

export async function recordAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAtUtc'>): Promise<void> {
  await AuditLogModel.create({
    id: `aud-${crypto.randomUUID()}`,
    createdAtUtc: new Date().toISOString(),
    ...entry,
  });
}
