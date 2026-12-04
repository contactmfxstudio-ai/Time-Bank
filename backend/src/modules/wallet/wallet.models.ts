import mongoose, { Schema } from 'mongoose';
import type { LedgerTransaction, WalletSummary } from '../../../../src/types/domain.ts';

const walletSchema = new Schema<WalletSummary>(
  {
    tenantId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    availableHundredths: { type: Number, required: true, default: 0, min: 0 },
    heldHundredths: { type: Number, required: true, default: 0, min: 0 },
    updatedAtUtc: { type: String, required: true },
  },
  { collection: 'wallets' }
);

walletSchema.index({ tenantId: 1, userId: 1 }, { unique: true });

export const WalletModel = mongoose.model<WalletSummary>('Wallet', walletSchema);

const ledgerTransactionSchema = new Schema<LedgerTransaction>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ['signup_bonus', 'hold', 'release', 'refund', 'earn', 'spend', 'penalty', 'admin_adjustment'],
      required: true,
    },
    amountHundredths: { type: Number, required: true },
    availableDeltaHundredths: { type: Number, required: true },
    heldDeltaHundredths: { type: Number, required: true },
    availableAfterHundredths: { type: Number, required: true },
    heldAfterHundredths: { type: Number, required: true },
    bookingId: { type: String },
    bookingRef: { type: String },
    description: { type: String, required: true },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'ledger_transactions' }
);

ledgerTransactionSchema.index({ tenantId: 1, userId: 1, createdAtUtc: -1 });

export const LedgerTransactionModel = mongoose.model<LedgerTransaction>(
  'LedgerTransaction',
  ledgerTransactionSchema
);

export function toWalletDto(doc: WalletSummary): WalletSummary {
  return {
    tenantId: doc.tenantId,
    userId: doc.userId,
    availableHundredths: doc.availableHundredths,
    heldHundredths: doc.heldHundredths,
    updatedAtUtc: doc.updatedAtUtc,
  };
}
