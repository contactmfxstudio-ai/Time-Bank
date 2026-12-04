import { AppError } from '../../middleware/errorHandler.ts';
import { BookingModel, toBookingDto } from '../bookings/booking.models.ts';
import { getBlockedPartnerIds } from '../discovery/discovery.service.ts';
import { MemberProfileModel, toMemberProfileDto } from '../members/member.models.ts';
import { NotificationModel } from '../notifications/notification.models.ts';
import { TenantMembershipModel } from '../tenants/tenant.models.ts';
import { toWalletDto, WalletModel } from '../wallet/wallet.models.ts';
import type {
  DemandItem,
  MemberDashboardData,
  PublicTeacherSummary,
  TenantConfig,
  WalletSummary,
} from '../../../../src/types/domain.ts';

export async function getMemberDashboard(
  tenant: TenantConfig,
  userId: string
): Promise<MemberDashboardData> {
  const profileDoc = await MemberProfileModel.findOne({ tenantId: tenant.id, userId }).lean();
  if (!profileDoc) {
    throw new AppError({
      status: 404,
      code: 'NOT_FOUND',
      message: `Member profile not found in ${tenant.name}.`,
    });
  }
  const profile = toMemberProfileDto(profileDoc);

  const walletDoc = await WalletModel.findOne({ tenantId: tenant.id, userId }).lean();
  const wallet: WalletSummary = walletDoc
    ? toWalletDto(walletDoc)
    : {
        tenantId: tenant.id,
        userId,
        availableHundredths: 0,
        heldHundredths: 0,
        updatedAtUtc: new Date().toISOString(),
      };

  const myBookingDocs = await BookingModel.find({
    tenantId: tenant.id,
    $or: [{ learnerId: userId }, { teacherId: userId }],
  })
    .sort({ createdAtUtc: -1 })
    .lean();

  const myBookings = myBookingDocs.map(toBookingDto);
  const incomingRequests = myBookings.filter((b) => b.teacherId === userId && b.status === 'Requested');
  const upcomingSessions = myBookings.filter(
    (b) => b.status === 'Scheduled' || b.status === 'Delivered'
  );
  const recentBookings = myBookings.slice(0, 6);

  const unreadNotificationsCount = await NotificationModel.countDocuments({
    tenantId: tenant.id,
    userId,
    read: false,
  });

  // Active members in this tenant who offer at least one skill (excluding viewer)
  const activeMemberships = await TenantMembershipModel.find({
    tenantId: tenant.id,
    status: 'active',
    userId: { $ne: userId },
  })
    .select('userId')
    .lean();
  const blockedIds = await getBlockedPartnerIds(tenant.id, userId);
  const activeTeacherIds = activeMemberships
    .map((m) => m.userId)
    .filter((id) => !blockedIds.has(id));

  const candidateTeachers = await MemberProfileModel.find({
    tenantId: tenant.id,
    userId: { $in: activeTeacherIds },
    'offeredSkills.0': { $exists: true },
  }).lean();

  const wantedIds = new Set(profile.wantedSkills.map((w) => w.skillId));
  const sortedTeachers = [...candidateTeachers].sort((a, b) => {
    const aMatch = a.offeredSkills.some((o) => wantedIds.has(o.skillId)) ? 1 : 0;
    const bMatch = b.offeredSkills.some((o) => wantedIds.has(o.skillId)) ? 1 : 0;
    if (bMatch !== aMatch) return bMatch - aMatch;
    const ra = a.ratingAvg ?? 0;
    const rb = b.ratingAvg ?? 0;
    if (rb !== ra) return rb - ra;
    return b.completedSessionsCount - a.completedSessionsCount;
  });

  const recommendedTeachers: PublicTeacherSummary[] = sortedTeachers.slice(0, 3).map((doc) => {
    const p = toMemberProfileDto(doc);
    const wantedMatch = p.offeredSkills.find((o) => wantedIds.has(o.skillId));
    const primarySkill = wantedMatch ?? p.offeredSkills[0];
    const nextSlot = p.weeklyAvailability[0];
    return {
      userId: p.userId,
      name: p.name,
      city: p.city,
      timezone: p.timezone,
      ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
      primarySkillId: primarySkill.skillId,
      primarySkillName: primarySkill.skillName,
      categoryName: primarySkill.categoryName,
      level: primarySkill.level,
      ratingAvg: p.ratingAvg,
      reviewCount: p.reviewCount,
      completedSessionsCount: p.completedSessionsCount,
      nextAvailableLabel: nextSlot
        ? `${nextSlot.dayOfWeek} ${nextSlot.startTime}–${nextSlot.endTime}`
        : 'Flexible',
      languages: p.languages,
      offeredSkills: p.offeredSkills,
      ...(wantedMatch
        ? { recommendationReason: `Teaches ${wantedMatch.skillName} — on your wanted list` }
        : {}),
    };
  });

  const demandForMySkills: DemandItem[] = await Promise.all(
    profile.offeredSkills.map(async (os) => {
      const learnerCount = await MemberProfileModel.countDocuments({
        tenantId: tenant.id,
        userId: { $ne: userId },
        'wantedSkills.skillId': os.skillId,
      });
      return {
        skillId: os.skillId,
        skillName: os.skillName,
        learnerCount,
      };
    })
  );

  const completedBookings = myBookings.filter((b) => b.status === 'Completed');
  const hoursTaught =
    completedBookings
      .filter((b) => b.teacherId === userId)
      .reduce((acc, b) => acc + b.durationMinutes, 0) / 60;
  const hoursLearned =
    completedBookings
      .filter((b) => b.learnerId === userId)
      .reduce((acc, b) => acc + b.durationMinutes, 0) / 60;

  const { LedgerTransactionModel } = await import('../wallet/wallet.models.ts');
  const myLedger = await LedgerTransactionModel.find({
    tenantId: tenant.id,
    userId,
    type: { $in: ['earn', 'spend'] },
  }).lean();

  const creditsEarnedHundredths = myLedger
    .filter((t) => t.type === 'earn')
    .reduce((acc, t) => acc + t.amountHundredths, 0);
  const creditsSpentHundredths = myLedger
    .filter((t) => t.type === 'spend')
    .reduce((acc, t) => acc + t.amountHundredths, 0);

  return {
    tenant,
    profile,
    wallet,
    incomingRequests,
    upcomingSessions,
    recentBookings,
    unreadNotificationsCount,
    recommendedTeachers,
    demandForMySkills,
    activitySummary: {
      hoursTaught,
      hoursLearned,
      creditsEarnedHundredths,
      creditsSpentHundredths,
    },
  };
}
