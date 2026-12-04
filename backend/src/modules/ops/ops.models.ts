import mongoose, { Schema } from 'mongoose';
import type { ElevatedAccessGrant } from '../../../../src/types/domain.ts';

const elevatedGrantSchema = new Schema<ElevatedAccessGrant>(
  {
    id: { type: String, required: true, unique: true, index: true },
    operatorId: { type: String, required: true, index: true },
    operatorName: { type: String, required: true },
    tenantSlug: { type: String, required: true },
    reason: { type: String, required: true },
    grantedAtUtc: { type: String, required: true },
    expiresAtUtc: { type: String, required: true },
  },
  { collection: 'elevated_access_grants' }
);

export const ElevatedAccessGrantModel = mongoose.model<ElevatedAccessGrant>(
  'ElevatedAccessGrant',
  elevatedGrantSchema
);

export function toElevatedGrantDto(doc: ElevatedAccessGrant): ElevatedAccessGrant {
  return {
    id: doc.id,
    operatorId: doc.operatorId,
    operatorName: doc.operatorName,
    tenantSlug: doc.tenantSlug,
    reason: doc.reason,
    grantedAtUtc: doc.grantedAtUtc,
    expiresAtUtc: doc.expiresAtUtc,
  };
}
