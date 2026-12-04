import mongoose, { Schema } from 'mongoose';

export interface IdempotencyRecordDocument {
  key: string;
  tenantId: string;
  userId: string;
  responseJson: unknown;
  createdAt: Date;
}

const idempotencySchema = new Schema<IdempotencyRecordDocument>(
  {
    key: { type: String, required: true, unique: true, index: true },
    tenantId: { type: String, required: true },
    userId: { type: String, required: true },
    responseJson: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true, collection: 'idempotency_keys' }
);

idempotencySchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

export const IdempotencyModel = mongoose.model<IdempotencyRecordDocument>(
  'IdempotencyRecord',
  idempotencySchema
);
