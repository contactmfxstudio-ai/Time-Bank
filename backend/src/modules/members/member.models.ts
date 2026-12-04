import mongoose, { Schema } from 'mongoose';
import type {
  MemberProfile,
  OfferedSkill,
  WantedSkill,
  WeeklyAvailabilitySlot,
} from '../../../../src/types/domain.ts';

const offeredSkillSchema = new Schema<OfferedSkill>(
  {
    id: { type: String, required: true },
    skillId: { type: String, required: true },
    skillName: { type: String, required: true },
    categoryId: { type: String, required: true },
    categoryName: { type: String, required: true },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], required: true },
    description: { type: String, required: true },
    experienceNote: { type: String, required: true },
  },
  { _id: false }
);

const wantedSkillSchema = new Schema<WantedSkill>(
  {
    id: { type: String, required: true },
    skillId: { type: String, required: true },
    skillName: { type: String, required: true },
    categoryName: { type: String, required: true },
  },
  { _id: false }
);

const availabilitySlotSchema = new Schema<WeeklyAvailabilitySlot>(
  {
    id: { type: String, required: true },
    dayOfWeek: { type: String, enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
  },
  { _id: false }
);

const memberProfileSchema = new Schema<MemberProfile>(
  {
    tenantId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    city: { type: String, required: true },
    timezone: { type: String, required: true },
    bio: { type: String, default: '' },
    languages: { type: [String], default: [] },
    avatarUrl: { type: String },
    offeredSkills: { type: [offeredSkillSchema], default: [] },
    wantedSkills: { type: [wantedSkillSchema], default: [] },
    weeklyAvailability: { type: [availabilitySlotSchema], default: [] },
    ratingAvg: { type: Number, default: null },
    reviewCount: { type: Number, required: true, default: 0 },
    completedSessionsCount: { type: Number, required: true, default: 0 },
    strikesLast90Days: { type: Number, required: true, default: 0 },
    reliabilityLabel: {
      type: String,
      enum: ['Reliable', 'New', 'Needs attention'],
      required: true,
      default: 'New',
    },
  },
  { collection: 'member_profiles' }
);

memberProfileSchema.index({ tenantId: 1, userId: 1 }, { unique: true });

export const MemberProfileModel = mongoose.model<MemberProfile>('MemberProfile', memberProfileSchema);

export interface MemberBlockDocument {
  tenantId: string;
  blockerId: string;
  blockedId: string;
  createdAtUtc: string;
}

const memberBlockSchema = new Schema<MemberBlockDocument>(
  {
    tenantId: { type: String, required: true, index: true },
    blockerId: { type: String, required: true, index: true },
    blockedId: { type: String, required: true, index: true },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'member_blocks' }
);

memberBlockSchema.index({ tenantId: 1, blockerId: 1, blockedId: 1 }, { unique: true });

export const MemberBlockModel = mongoose.model<MemberBlockDocument>('MemberBlock', memberBlockSchema);

export function toMemberProfileDto(doc: MemberProfile): MemberProfile {
  return {
    tenantId: doc.tenantId,
    userId: doc.userId,
    name: doc.name,
    city: doc.city,
    timezone: doc.timezone,
    bio: doc.bio,
    languages: [...doc.languages],
    ...(doc.avatarUrl ? { avatarUrl: doc.avatarUrl } : {}),
    offeredSkills: doc.offeredSkills.map((s) => ({
      id: s.id,
      skillId: s.skillId,
      skillName: s.skillName,
      categoryId: s.categoryId,
      categoryName: s.categoryName,
      level: s.level,
      description: s.description,
      experienceNote: s.experienceNote,
    })),
    wantedSkills: doc.wantedSkills.map((w) => ({
      id: w.id,
      skillId: w.skillId,
      skillName: w.skillName,
      categoryName: w.categoryName,
    })),
    weeklyAvailability: doc.weeklyAvailability.map((a) => ({
      id: a.id,
      dayOfWeek: a.dayOfWeek,
      startTime: a.startTime,
      endTime: a.endTime,
    })),
    ratingAvg: doc.ratingAvg,
    reviewCount: doc.reviewCount,
    completedSessionsCount: doc.completedSessionsCount,
    strikesLast90Days: doc.strikesLast90Days,
    reliabilityLabel: doc.reliabilityLabel,
  };
}
