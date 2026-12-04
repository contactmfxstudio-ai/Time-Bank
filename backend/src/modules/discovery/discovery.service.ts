import { z } from 'zod';
import { AppError } from '../../middleware/errorHandler.ts';
import { MemberBlockModel, MemberProfileModel, toMemberProfileDto } from '../members/member.models.ts';
import { ReviewModel, toReviewDto } from '../moderation/review.models.ts';
import { SkillCategoryModel, SkillItemModel, TenantMembershipModel } from '../tenants/tenant.models.ts';
import type { ExploreResult } from '../../../../src/api/client.ts';
import type { MemberProfile, PublicTeacherSummary, Review } from '../../../../src/types/domain.ts';

export const exploreQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced', '']).optional(),
  day: z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', '']).optional(),
  language: z.string().trim().max(60).optional(),
  sort: z.enum(['rating', 'sessions', 'recent']).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  pageSize: z.coerce.number().int().min(1).max(50).optional(),
});

export async function getBlockedPartnerIds(tenantId: string, viewerUserId: string): Promise<Set<string>> {
  const blocks = await MemberBlockModel.find({
    tenantId,
    $or: [{ blockerId: viewerUserId }, { blockedId: viewerUserId }],
  }).lean();
  const ids = new Set<string>();
  for (const b of blocks) {
    ids.add(b.blockerId === viewerUserId ? b.blockedId : b.blockerId);
  }
  return ids;
}

export async function isBlockedPair(tenantId: string, a: string, b: string): Promise<boolean> {
  const count = await MemberBlockModel.countDocuments({
    tenantId,
    $or: [
      { blockerId: a, blockedId: b },
      { blockerId: b, blockedId: a },
    ],
  });
  return count > 0;
}

export async function buildTeacherExploreResult(
  tenantId: string,
  viewerUserId: string | null,
  rawQuery: unknown
): Promise<ExploreResult> {
  const query = exploreQuerySchema.parse(rawQuery ?? {});

  const [tenantCategories, tenantSkills, activeMemberships, allCandidateProfiles] = await Promise.all([
    SkillCategoryModel.find({ tenantId, active: true }).lean(),
    SkillItemModel.find({ tenantId, active: true }).lean(),
    TenantMembershipModel.find({ tenantId, status: 'active' }).select('userId').lean(),
    MemberProfileModel.find({
      tenantId,
      'offeredSkills.0': { $exists: true },
      'weeklyAvailability.0': { $exists: true },
    }).lean(),
  ]);

  const activeUserIds = new Set(activeMemberships.map((m) => m.userId));
  const blockedIds = viewerUserId ? await getBlockedPartnerIds(tenantId, viewerUserId) : new Set<string>();

  const viewerProfile = viewerUserId
    ? await MemberProfileModel.findOne({ tenantId, userId: viewerUserId }).lean()
    : null;
  const wantedIds = new Set(viewerProfile?.wantedSkills.map((w) => w.skillId) ?? []);

  const eligibleProfiles = allCandidateProfiles
    .filter((p) => {
      if (!activeUserIds.has(p.userId)) return false;
      if (viewerUserId && p.userId === viewerUserId) return false;
      if (blockedIds.has(p.userId)) return false;
      return true;
    })
    .map(toMemberProfileDto);

  const skillsWithCount = tenantSkills.map((sk) => ({
    id: sk.id,
    tenantId: sk.tenantId,
    categoryId: sk.categoryId,
    categoryName: sk.categoryName,
    name: sk.name,
    active: sk.active,
    teacherCount: eligibleProfiles.filter((p) => p.offeredSkills.some((o) => o.skillId === sk.id)).length,
  }));

  const categories = tenantCategories.map((c) => {
    const activeSkillCount = skillsWithCount.filter((s) => s.categoryId === c.id).length;
    const teacherIds = new Set(
      eligibleProfiles
        .filter((p) => p.offeredSkills.some((o) => o.categoryId === c.id))
        .map((p) => p.userId)
    );
    return {
      id: c.id,
      name: c.name,
      activeSkillCount,
      teacherCount: teacherIds.size,
    };
  });

  const q = (query.q ?? '').trim().toLowerCase();
  const filtered = eligibleProfiles.filter((p) => {
    if (query.category) {
      const catLower = query.category.toLowerCase();
      const hasCat = p.offeredSkills.some(
        (o) => o.categoryName.toLowerCase() === catLower || o.categoryId === query.category
      );
      if (!hasCat) return false;
    }
    if (q.length >= 2) {
      const matches =
        p.name.toLowerCase().includes(q) ||
        p.offeredSkills.some(
          (o) =>
            o.skillName.toLowerCase().includes(q) ||
            o.categoryName.toLowerCase().includes(q) ||
            o.description.toLowerCase().includes(q)
        );
      if (!matches) return false;
    }
    if (query.level) {
      if (!p.offeredSkills.some((o) => o.level === query.level)) return false;
    }
    if (query.day) {
      if (!p.weeklyAvailability.some((a) => a.dayOfWeek === query.day)) return false;
    }
    if (query.language) {
      const langLower = query.language.toLowerCase();
      if (!p.languages.some((l) => l.toLowerCase() === langLower)) return false;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (query.sort === 'sessions') {
      return b.completedSessionsCount - a.completedSessionsCount;
    }
    const ra = a.ratingAvg ?? 0;
    const rb = b.ratingAvg ?? 0;
    if (rb !== ra) return rb - ra;
    return b.completedSessionsCount - a.completedSessionsCount;
  });

  const pageSize = query.pageSize ?? 10;
  const total = sorted.length;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, query.page ?? 1), maxPage);
  const slice = sorted.slice((page - 1) * pageSize, page * pageSize);

  const items: PublicTeacherSummary[] = slice.map((p) => {
    const matchedSkill =
      (query.category &&
        p.offeredSkills.find(
          (o) =>
            o.categoryName.toLowerCase() === query.category!.toLowerCase() ||
            o.categoryId === query.category
        )) ||
      (q.length >= 2 &&
        p.offeredSkills.find(
          (o) => o.skillName.toLowerCase().includes(q) || o.categoryName.toLowerCase().includes(q)
        )) ||
      p.offeredSkills.find((o) => wantedIds.has(o.skillId)) ||
      p.offeredSkills[0];

    const nextSlot = p.weeklyAvailability[0];
    const nextAvailableLabel = nextSlot
      ? `${nextSlot.dayOfWeek} ${nextSlot.startTime}–${nextSlot.endTime}`
      : 'Flexible';
    const wantedMatch = p.offeredSkills.find((o) => wantedIds.has(o.skillId));

    return {
      userId: p.userId,
      name: p.name,
      city: p.city,
      timezone: p.timezone,
      ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
      primarySkillId: matchedSkill.skillId,
      primarySkillName: matchedSkill.skillName,
      categoryName: matchedSkill.categoryName,
      level: matchedSkill.level,
      ratingAvg: p.ratingAvg,
      reviewCount: p.reviewCount,
      completedSessionsCount: p.completedSessionsCount,
      nextAvailableLabel,
      languages: p.languages,
      offeredSkills: p.offeredSkills,
      ...(wantedMatch
        ? { recommendationReason: `Teaches ${wantedMatch.skillName} — on your wanted list` }
        : {}),
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    categories,
    skills: skillsWithCount,
  };
}

export async function getPublicTeacherProfile(
  tenantId: string,
  targetUserId: string
): Promise<MemberProfile> {
  const [profile, membership] = await Promise.all([
    MemberProfileModel.findOne({ tenantId, userId: targetUserId }).lean(),
    TenantMembershipModel.findOne({ tenantId, userId: targetUserId }).lean(),
  ]);
  if (!profile || !membership || membership.status !== 'active') {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Teacher profile not available.',
    });
  }
  return toMemberProfileDto(profile);
}

export async function getMemberTeacherDetail(
  tenantId: string,
  tenantName: string,
  viewerUserId: string,
  targetUserId: string
): Promise<{ profile: MemberProfile; reviews: Review[] }> {
  const [profile, membership] = await Promise.all([
    MemberProfileModel.findOne({ tenantId, userId: targetUserId }).lean(),
    TenantMembershipModel.findOne({ tenantId, userId: targetUserId }).lean(),
  ]);
  if (!profile || !membership || membership.status === 'suspended') {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: `Member profile not found in ${tenantName}.`,
    });
  }

  const [reviewDocs, blockedDoc] = await Promise.all([
    ReviewModel.find({
      tenantId,
      subjectId: targetUserId,
      removedByModeration: false,
    })
      .sort({ createdAtUtc: -1 })
      .lean(),
    MemberBlockModel.findOne({
      tenantId,
      blockerId: viewerUserId,
      blockedId: targetUserId,
    }).lean(),
  ]);

  return {
    profile: {
      ...toMemberProfileDto(profile),
      isBlockedByViewer: Boolean(blockedDoc),
    },
    reviews: reviewDocs.map(toReviewDto),
  };
}
