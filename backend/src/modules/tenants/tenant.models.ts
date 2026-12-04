import mongoose, { Schema } from 'mongoose';
import type {
  MembershipStatus,
  SkillCategory,
  SkillItem,
  TenantConfig,
  TenantMembership,
  TenantRole,
  TenantStatus,
} from '../../../../src/types/domain.ts';

export interface TenantDocument extends TenantConfig {}

const tenantSchema = new Schema<TenantDocument>(
  {
    id: { type: String, required: true, unique: true, index: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    region: { type: String, required: true, trim: true },
    timezone: { type: String, required: true, trim: true },
    status: { type: String, enum: ['active', 'paused'] satisfies TenantStatus[], required: true, default: 'active' },
    signupBonusHundredths: { type: Number, required: true, default: 200 },
    expiryHours: { type: Number, required: true, default: 48 },
    cancellationWindowHours: { type: Number, required: true, default: 24 },
    minDurationMinutes: { type: Number, required: true, default: 30 },
    maxDurationMinutes: { type: Number, required: true, default: 120 },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'tenants' }
);

export const TenantModel = mongoose.model<TenantDocument>('Tenant', tenantSchema);

export interface TenantMembershipDocument extends TenantMembership {
  userId: string;
}

const tenantMembershipSchema = new Schema<TenantMembershipDocument>(
  {
    userId: { type: String, required: true, index: true },
    tenantId: { type: String, required: true, index: true },
    tenantSlug: { type: String, required: true, index: true },
    tenantName: { type: String, required: true },
    role: { type: String, enum: ['member', 'tenant_admin'] satisfies TenantRole[], required: true, default: 'member' },
    status: { type: String, enum: ['active', 'suspended'] satisfies MembershipStatus[], required: true, default: 'active' },
    suspensionReason: { type: String },
    joinedAtUtc: { type: String, required: true },
    authVersion: { type: Number, required: true, default: 1 },
  },
  { collection: 'tenant_memberships' }
);

tenantMembershipSchema.index({ tenantId: 1, userId: 1 }, { unique: true });
tenantMembershipSchema.index({ tenantSlug: 1, userId: 1 }, { unique: true });

export const TenantMembershipModel = mongoose.model<TenantMembershipDocument>(
  'TenantMembership',
  tenantMembershipSchema
);

const skillCategorySchema = new Schema<SkillCategory>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
  },
  { collection: 'skill_categories' }
);

export const SkillCategoryModel = mongoose.model<SkillCategory>('SkillCategory', skillCategorySchema);

const skillItemSchema = new Schema<SkillItem>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    categoryId: { type: String, required: true },
    categoryName: { type: String, required: true },
    name: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
    teacherCount: { type: Number, required: true, default: 0 },
  },
  { collection: 'skill_items' }
);

export const SkillItemModel = mongoose.model<SkillItem>('SkillItem', skillItemSchema);

export function toTenantConfigDto(doc: TenantDocument): TenantConfig {
  return {
    id: doc.id,
    slug: doc.slug,
    name: doc.name,
    region: doc.region,
    timezone: doc.timezone,
    status: doc.status,
    signupBonusHundredths: doc.signupBonusHundredths,
    expiryHours: doc.expiryHours,
    cancellationWindowHours: doc.cancellationWindowHours,
    minDurationMinutes: doc.minDurationMinutes,
    maxDurationMinutes: doc.maxDurationMinutes,
    createdAtUtc: doc.createdAtUtc,
  };
}

export function toMembershipDto(doc: TenantMembershipDocument): TenantMembership {
  return {
    tenantId: doc.tenantId,
    tenantSlug: doc.tenantSlug,
    tenantName: doc.tenantName,
    role: doc.role,
    status: doc.status,
    ...(doc.suspensionReason ? { suspensionReason: doc.suspensionReason } : {}),
    joinedAtUtc: doc.joinedAtUtc,
    authVersion: doc.authVersion,
  };
}
