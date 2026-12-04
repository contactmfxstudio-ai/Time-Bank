import mongoose, { Schema } from 'mongoose';
import type { PlatformRole, UserIdentity } from '../../../../src/types/domain.ts';

export interface UserDocument {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  emailVerified: boolean;
  platformRole: PlatformRole;
  signupBonusGrantedTenantId?: string;
  avatarUrl?: string;
  failedLoginCount: number;
  lockUntil?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    emailVerified: { type: Boolean, required: true, default: false },
    platformRole: { type: String, enum: ['user', 'platform_operator'], required: true, default: 'user' },
    signupBonusGrantedTenantId: { type: String },
    avatarUrl: { type: String },
    failedLoginCount: { type: Number, required: true, default: 0 },
    lockUntil: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

export const UserModel = mongoose.model<UserDocument>('User', userSchema);

export interface AuthSessionDocument {
  sidHash: string;
  userId: string;
  activeTenantSlug: string | null;
  idleExpiresAt: Date;
  expiresAt: Date;
  userAgent?: string;
  ipAddress?: string;
  createdAt: Date;
  updatedAt: Date;
}

const authSessionSchema = new Schema<AuthSessionDocument>(
  {
    sidHash: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    activeTenantSlug: { type: String, default: null },
    idleExpiresAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    userAgent: { type: String },
    ipAddress: { type: String },
  },
  {
    timestamps: true,
    collection: 'auth_sessions',
  }
);

authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthSessionModel = mongoose.model<AuthSessionDocument>('AuthSession', authSessionSchema);

export function toPublicUserIdentity(doc: Pick<UserDocument, 'id' | 'name' | 'email' | 'emailVerified' | 'platformRole' | 'signupBonusGrantedTenantId' | 'avatarUrl'>): UserIdentity {
  return {
    id: doc.id,
    name: doc.name,
    email: doc.email,
    emailVerified: doc.emailVerified,
    platformRole: doc.platformRole,
    ...(doc.signupBonusGrantedTenantId ? { signupBonusGrantedTenantId: doc.signupBonusGrantedTenantId } : {}),
    ...(doc.avatarUrl ? { avatarUrl: doc.avatarUrl } : {}),
  };
}

export function canUsePasswordSession(
  user: Pick<UserDocument, 'emailVerified' | 'platformRole'>,
  memberships: ReadonlyArray<{ role: string }>,
  directMemberAccess: boolean
): boolean {
  return user.emailVerified || (
    directMemberAccess && user.platformRole === 'user' && memberships.every((membership) => membership.role === 'member')
  );
}
