import crypto from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../../middleware/errorHandler.ts';
import { UserModel } from '../auth/auth.models.ts';
import { BookingModel } from '../bookings/booking.models.ts';
import { SkillItemModel, TenantMembershipModel } from '../tenants/tenant.models.ts';
import { MemberBlockModel, MemberProfileModel, toMemberProfileDto } from './member.models.ts';
import type { MemberProfile } from '../../../../src/types/domain.ts';

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be between 2 and 60 characters.')
      .max(60, 'Name must be between 2 and 60 characters.')
      .optional(),
    bio: z.string().trim().max(500, 'Bio cannot exceed 500 characters.').optional(),
    city: z.string().trim().max(80).optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
    languages: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    avatarUrl: z.string().trim().max(500).optional(),
  })
  .strict();

export const addOfferedSkillSchema = z
  .object({
    skillId: z.string().trim().min(1).max(80),
    level: z.enum(['Beginner', 'Intermediate', 'Advanced']),
    description: z.string().trim().min(1, 'Describe what you will teach.').max(300),
    experienceNote: z.string().trim().max(300).default(''),
  })
  .strict();

export const addWantedSkillSchema = z
  .object({
    skillId: z.string().trim().min(1).max(80),
  })
  .strict();

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const addAvailabilitySchema = z
  .object({
    dayOfWeek: z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']),
    startTime: z.string().regex(timeRegex, 'Start time must use HH:mm 24-hour format.'),
    endTime: z.string().regex(timeRegex, 'End time must use HH:mm 24-hour format.'),
  })
  .strict();

export async function getMyProfile(tenantId: string, userId: string): Promise<MemberProfile> {
  const profile = await MemberProfileModel.findOne({ tenantId, userId }).lean();
  if (!profile) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
  }
  return toMemberProfileDto(profile);
}

export async function updateMyProfile(
  tenantId: string,
  userId: string,
  rawBody: unknown
): Promise<MemberProfile> {
  const updates = updateProfileSchema.parse(rawBody);
  const profile = await MemberProfileModel.findOne({ tenantId, userId });
  if (!profile) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
  }

  if (updates.name !== undefined) {
    profile.name = updates.name;
    await Promise.all([
      UserModel.updateOne({ id: userId }, { $set: { name: updates.name } }),
      MemberProfileModel.updateMany({ userId }, { $set: { name: updates.name } }),
    ]);
  }
  if (updates.bio !== undefined) profile.bio = updates.bio;
  if (updates.city !== undefined) profile.city = updates.city;
  if (updates.timezone !== undefined) profile.timezone = updates.timezone;
  if (updates.languages !== undefined) profile.languages = updates.languages;
  if (updates.avatarUrl !== undefined) profile.avatarUrl = updates.avatarUrl || undefined;

  await profile.save();
  return toMemberProfileDto(profile.toObject());
}

export async function addOfferedSkill(
  tenantId: string,
  userId: string,
  rawBody: unknown
): Promise<MemberProfile> {
  const input = addOfferedSkillSchema.parse(rawBody);
  const profile = await MemberProfileModel.findOne({ tenantId, userId });
  if (!profile) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
  }
  if (profile.offeredSkills.length >= 10) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Maximum 10 offered skills allowed.',
    });
  }

  const skill = await SkillItemModel.findOne({
    id: input.skillId,
    tenantId,
    active: true,
  }).lean();
  if (!skill) {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Skill not found in this community catalogue.',
    });
  }

  if (profile.offeredSkills.some((o) => o.skillId === skill.id)) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'You already offer this skill.',
    });
  }

  profile.offeredSkills.push({
    id: `os-${crypto.randomUUID()}`,
    skillId: skill.id,
    skillName: skill.name,
    categoryId: skill.categoryId,
    categoryName: skill.categoryName,
    level: input.level,
    description: input.description,
    experienceNote: input.experienceNote,
  });

  await profile.save();
  return toMemberProfileDto(profile.toObject());
}

export async function removeOfferedSkill(
  tenantId: string,
  userId: string,
  offeredSkillId: string
): Promise<MemberProfile> {
  const profile = await MemberProfileModel.findOne({ tenantId, userId });
  if (!profile) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
  }

  const target = profile.offeredSkills.find((o) => o.id === offeredSkillId);
  if (!target) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Offered skill not found.' });
  }

  const activeBookingCount = await BookingModel.countDocuments({
    tenantId,
    teacherId: userId,
    skillId: target.skillId,
    status: { $in: ['Requested', 'Scheduled', 'Delivered', 'Disputed'] },
  });
  if (activeBookingCount > 0) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'Cannot remove this skill while an active or disputed booking exists for it.',
    });
  }

  profile.offeredSkills = profile.offeredSkills.filter((o) => o.id !== offeredSkillId);
  await profile.save();
  return toMemberProfileDto(profile.toObject());
}

export async function addWantedSkill(
  tenantId: string,
  userId: string,
  rawBody: unknown
): Promise<MemberProfile> {
  const input = addWantedSkillSchema.parse(rawBody);
  const profile = await MemberProfileModel.findOne({ tenantId, userId });
  if (!profile) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
  }
  if (profile.wantedSkills.length >= 10) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Maximum 10 wanted skills allowed.',
    });
  }

  const skill = await SkillItemModel.findOne({
    id: input.skillId,
    tenantId,
    active: true,
  }).lean();
  if (!skill) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Skill not found.' });
  }
  if (profile.wantedSkills.some((w) => w.skillId === skill.id)) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'Skill already in your wanted list.',
    });
  }

  profile.wantedSkills.push({
    id: `ws-${crypto.randomUUID()}`,
    skillId: skill.id,
    skillName: skill.name,
    categoryName: skill.categoryName,
  });

  await profile.save();
  return toMemberProfileDto(profile.toObject());
}

export async function removeWantedSkill(
  tenantId: string,
  userId: string,
  wantedSkillId: string
): Promise<MemberProfile> {
  const profile = await MemberProfileModel.findOne({ tenantId, userId });
  if (!profile) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
  }
  profile.wantedSkills = profile.wantedSkills.filter((w) => w.id !== wantedSkillId);
  await profile.save();
  return toMemberProfileDto(profile.toObject());
}

export async function addAvailabilitySlot(
  tenantId: string,
  userId: string,
  rawBody: unknown
): Promise<MemberProfile> {
  const slot = addAvailabilitySchema.parse(rawBody);
  const profile = await MemberProfileModel.findOne({ tenantId, userId });
  if (!profile) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
  }

  const [sh, sm] = slot.startTime.split(':').map(Number);
  const [eh, em] = slot.endTime.split(':').map(Number);
  const sMins = sh * 60 + sm;
  const eMins = eh * 60 + em;

  if (eMins - sMins < 30) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Availability slot must be at least 30 minutes long with end time after start time.',
    });
  }

  const overlaps = profile.weeklyAvailability.some((existing) => {
    if (existing.dayOfWeek !== slot.dayOfWeek) return false;
    const [xsh, xsm] = existing.startTime.split(':').map(Number);
    const [xeh, xem] = existing.endTime.split(':').map(Number);
    return sMins < xeh * 60 + xem && eMins > xsh * 60 + xsm;
  });

  if (overlaps) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'This slot overlaps an existing weekly availability window.',
    });
  }

  profile.weeklyAvailability.push({
    id: `av-${crypto.randomUUID()}`,
    dayOfWeek: slot.dayOfWeek,
    startTime: slot.startTime,
    endTime: slot.endTime,
  });

  await profile.save();
  return toMemberProfileDto(profile.toObject());
}

export async function removeAvailabilitySlot(
  tenantId: string,
  userId: string,
  slotId: string
): Promise<MemberProfile> {
  const profile = await MemberProfileModel.findOne({ tenantId, userId });
  if (!profile) {
    throw new AppError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
  }
  profile.weeklyAvailability = profile.weeklyAvailability.filter((s) => s.id !== slotId);
  await profile.save();
  return toMemberProfileDto(profile.toObject());
}

export async function setMemberBlock(
  tenantId: string,
  blockerId: string,
  targetUserId: string,
  block: boolean
): Promise<void> {
  if (targetUserId === blockerId) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'You cannot block yourself.',
    });
  }
  const targetMembership = await TenantMembershipModel.findOne({
    tenantId,
    userId: targetUserId,
  }).lean();
  if (!targetMembership) {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Member not found in this community.',
    });
  }

  if (block) {
    await MemberBlockModel.updateOne(
      { tenantId, blockerId, blockedId: targetUserId },
      {
        $setOnInsert: {
          tenantId,
          blockerId,
          blockedId: targetUserId,
          createdAtUtc: new Date().toISOString(),
        },
      },
      { upsert: true }
    );
  } else {
    await MemberBlockModel.deleteOne({ tenantId, blockerId, blockedId: targetUserId });
  }
}

export async function getBlockedMembers(
  tenantId: string,
  blockerId: string
): Promise<Array<{ userId: string; name: string }>> {
  const blocks = await MemberBlockModel.find({ tenantId, blockerId }).lean();
  if (blocks.length === 0) return [];
  const blockedIds = blocks.map((b) => b.blockedId);
  const profiles = await MemberProfileModel.find({
    tenantId,
    userId: { $in: blockedIds },
  })
    .select('userId name')
    .lean();
  const nameById = new Map(profiles.map((p) => [p.userId, p.name]));
  return blockedIds.map((id) => ({ userId: id, name: nameById.get(id) ?? id }));
}
