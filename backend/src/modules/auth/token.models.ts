import crypto from 'node:crypto';
import mongoose, { Schema } from 'mongoose';
import type { AppConfig } from '../../config/env.ts';

export interface AuthTokenDocument {
  tokenHash: string;
  userId: string;
  tenantId: string;
  type: 'verify' | 'reset';
  expiresAt: Date;
  usedAt?: Date | null;
  createdAt: Date;
}

const authTokenSchema = new Schema<AuthTokenDocument>(
  {
    tokenHash: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    tenantId: { type: String, default: '' },
    type: { type: String, enum: ['verify', 'reset'], required: true, index: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'auth_tokens' }
);

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthTokenModel = mongoose.model<AuthTokenDocument>('AuthToken', authTokenSchema);

export interface MailOutboxDocument {
  id: string;
  to: string;
  subject: string;
  body: string;
  actionType: 'verify' | 'reset' | 'notification';
  actionToken?: string;
  sentAtUtc: string;
}

const mailOutboxSchema = new Schema<MailOutboxDocument>(
  {
    id: { type: String, required: true, unique: true },
    to: { type: String, required: true, index: true },
    subject: { type: String, required: true },
    body: { type: String, required: true },
    actionType: { type: String, enum: ['verify', 'reset', 'notification'], required: true },
    actionToken: { type: String },
    sentAtUtc: { type: String, required: true },
  },
  { collection: 'dev_mail_outbox' }
);

export const MailOutboxModel = mongoose.model<MailOutboxDocument>('MailOutbox', mailOutboxSchema);

export async function dispatchEmail(params: {
  to: string;
  subject: string;
  body: string;
  actionType: 'verify' | 'reset' | 'notification';
  actionToken?: string;
  config: AppConfig;
}): Promise<boolean> {
  // Never store plaintext action tokens in production logs or unguarded API responses.
  // In local development and test environments, persist to the dev_mail_outbox sink for verification.
  if (params.config.nodeEnv !== 'production') {
    await MailOutboxModel.create({
      id: `eml-${crypto.randomUUID()}`,
      to: params.to,
      subject: params.subject,
      body: params.body,
      actionType: params.actionType,
      ...(params.actionToken ? { actionToken: params.actionToken } : {}),
      sentAtUtc: new Date().toISOString(),
    });
    return true;
  }

  const email = params.config.email;
  if (!email) throw new Error('Production email configuration is missing.');

  let text = params.body;
  if (params.actionToken && params.actionType !== 'notification') {
    const verify = params.actionType === 'verify';
    const link = new URL(verify ? '/register' : '/login', email.appOrigin);
    link.hash = new URLSearchParams({
      [verify ? 'verifyToken' : 'resetToken']: params.actionToken,
    }).toString();
    text += '\n\n' + link.href;
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + email.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: email.from, to: [params.to], subject: params.subject, text }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return true;
    console.warn('TimeBank email delivery rejected', { action: params.actionType, status: response.status });
  } catch {
    console.warn('TimeBank email delivery request failed', { action: params.actionType });
  }
  return false;
}
