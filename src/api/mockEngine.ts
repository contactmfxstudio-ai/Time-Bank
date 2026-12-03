import {
  AdminDashboardData,
  AdminMemberRecord,
  ApiError,
  AuditLogEntry,
  Booking,
  BookingMessage,
  BookingStatus,
  DisputeCase,
  DisputeResolution,
  ElevatedAccessGrant,
  LedgerEntryType,
  LedgerTransaction,
  MemberDashboardData,
  MemberProfile,
  NetworkSimMode,
  NotificationItem,
  PlatformHealthSummary,
  PublicTeacherSummary,
  ReportTargetType,
  Review,
  SafetyReport,
  SessionState,
  SimulatedEmailPreview,
  SkillCategory,
  SkillItem,
  SkillLevel,
  SupportTicket,
  TenantConfig,
  TenantMembership,
  TenantStatus,
  UserIdentity,
  WalletSummary,
  WeeklyAvailabilitySlot,
} from '../types/domain';
import {
  BookingDetailResponse,
  CreateBookingPayload,
  ExploreQuery,
  ExploreResult,
  RegisterPayload,
  TimeBankApiClient,
  WalletPageData,
} from './client';
import { createInitialSeedState, MockDatabaseState, TenantMembershipWithUser } from './seedData';
import { durationToHundredths, formatCredits, isValidHttpsUrl } from '../utils/format';

const DAY_NAMES: WeeklyAvailabilitySlot['dayOfWeek'][] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface PendingTokenRecord {
  token: string;
  userId: string;
  tenantId: string;
  type: 'verify' | 'reset';
  expiresAtMs: number;
  used: boolean;
}

export class MockApiAdapter implements TimeBankApiClient {
  readonly mode = 'mock' as const;

  private db: MockDatabaseState;
  private currentUserId: string | null = 'usr-maviya';
  private activeTenantSlug: string | null = 'fergusson-campus';
  private sessionExpiredFlag = false;
  private networkMode: NetworkSimMode = 'normal';
  private failedLogins = new Map<string, { count: number; lockUntilMs: number }>();
  private resendCounts = new Map<string, number[]>();
  private pendingTokens: PendingTokenRecord[] = [];
  private simulatedEmails: SimulatedEmailPreview[] = [];
  private elevatedGrants: ElevatedAccessGrant[] = [];
  private seqCounter = 3000;

  constructor(initialUserId: string | null = 'usr-maviya', initialTenantSlug: string | null = 'fergusson-campus') {
    this.db = createInitialSeedState();
    this.currentUserId = initialUserId;
    this.activeTenantSlug = initialTenantSlug;
  }

  private nowMs(): number {
    return Date.now() + this.db.nowOffsetMs;
  }

  private nowIso(): string {
    return new Date(this.nowMs()).toISOString();
  }

  private nextId(prefix: string): string {
    this.seqCounter += 1;
    return `${prefix}-${this.seqCounter}`;
  }

  private async simulateNetwork(isWrite = false): Promise<void> {
    if (this.networkMode === 'offline') {
      throw new ApiError({
        status: 0,
        code: 'OFFLINE',
        message: 'Simulated offline state: no network connection. Reconnect and retry safely.',
      });
    }
    const delay = this.networkMode === 'slow' ? 650 : 90;
    await new Promise((r) => setTimeout(r, delay));
    if (isWrite && this.networkMode === 'timeout_next') {
      this.networkMode = 'normal';
      throw new ApiError({
        status: 0,
        code: 'NETWORK_TIMEOUT',
        message:
          'Simulated network timeout while waiting for server confirmation. Fetch the latest state before retrying with the same submission key.',
      });
    }
  }

  demoSetNetworkMode(mode: NetworkSimMode): void {
    this.networkMode = mode;
  }

  demoGetNetworkMode(): NetworkSimMode {
    return this.networkMode;
  }

  demoExpireSession(): void {
    this.sessionExpiredFlag = true;
    this.currentUserId = null;
  }

  demoGetSimulatedEmails(): SimulatedEmailPreview[] {
    return [...this.simulatedEmails].reverse();
  }

  async demoReset(): Promise<SessionState> {
    this.db = createInitialSeedState();
    this.currentUserId = 'usr-maviya';
    this.activeTenantSlug = 'fergusson-campus';
    this.sessionExpiredFlag = false;
    this.networkMode = 'normal';
    this.failedLogins.clear();
    this.resendCounts.clear();
    this.pendingTokens = [];
    this.simulatedEmails = [];
    this.elevatedGrants = [];
    return this.getSession();
  }

  async demoSwitchPersona(email: string, preferredTenantSlug?: string): Promise<SessionState> {
    const user = this.db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (!user) {
      throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Demo persona not found.' });
    }
    this.currentUserId = user.id;
    this.sessionExpiredFlag = false;
    const memberships = this.getUserMemberships(user.id);
    if (preferredTenantSlug && memberships.some((m) => m.tenantSlug === preferredTenantSlug)) {
      this.activeTenantSlug = preferredTenantSlug;
    } else {
      this.activeTenantSlug = memberships[0]?.tenantSlug ?? null;
    }
    return this.getSession();
  }

  async demoRunScheduledSweep(): Promise<{ expiredCount: number; autoReleasedCount: number }> {
    // Advance demo clock by 48 hours and run expiry + auto-release jobs
    this.db.nowOffsetMs += 48 * 3600 * 1000;
    const now = this.nowMs();
    let expiredCount = 0;
    let autoReleasedCount = 0;

    for (const bk of this.db.bookings) {
      // 1. Expire unanswered Requested bookings past 48h or past startTime
      if (bk.status === 'Requested') {
        const expMs = bk.expiresAtUtc ? new Date(bk.expiresAtUtc).getTime() : Infinity;
        const startMs = new Date(bk.startTimeUtc).getTime();
        if (now >= Math.min(expMs, startMs)) {
          bk.status = 'Expired';
          bk.outcomeCode = 'expired';
          bk.timeline.push({
            id: this.nextId('tl'),
            timestampUtc: this.nowIso(),
            actorName: 'System Worker',
            title: 'Request expired (48h / start time reached)',
            detail: `${formatCredits(bk.creditCostHundredths)} released from escrow to learner.`,
          });
          this.applyWalletDelta(
            bk.tenantId,
            bk.learnerId,
            'release',
            bk.creditCostHundredths,
            bk.creditCostHundredths,
            -bk.creditCostHundredths,
            bk,
            `Hold released (request expired) · ${bk.skillName} (#${bk.referenceCode})`
          );
          this.pushNotification(
            bk.tenantId,
            bk.learnerId,
            'request_expired',
            `Booking #${bk.referenceCode} expired`,
            `${formatCredits(bk.creditCostHundredths)} returned to your available balance.`,
            bk.id
          );
          expiredCount += 1;
        }
      }

      // 2. Auto-release Delivered bookings past 48h without dispute
      if (bk.status === 'Delivered' && bk.autoReleaseAtUtc && now >= new Date(bk.autoReleaseAtUtc).getTime()) {
        bk.status = 'Completed';
        bk.outcomeCode = 'auto_release';
        bk.timeline.push({
          id: this.nextId('tl'),
          timestampUtc: this.nowIso(),
          actorName: 'System Worker',
          title: 'Auto-released after 48h without dispute',
          detail: `${formatCredits(bk.creditCostHundredths)} settled to ${bk.teacherName}.`,
        });
        this.settleHoldToTeacher(bk, 'Auto-released settlement');
        autoReleasedCount += 1;
      }

      // 3. Uncontested learner no-show after 48h
      if (
        bk.status === 'Scheduled' &&
        bk.noShowClaim &&
        !bk.noShowClaim.contested &&
        now >= new Date(bk.noShowClaim.contestDeadlineUtc).getTime()
      ) {
        bk.status = 'Completed';
        bk.outcomeCode = 'no_show_uncontested';
        bk.timeline.push({
          id: this.nextId('tl'),
          timestampUtc: this.nowIso(),
          actorName: 'System Worker',
          title: 'Uncontested no-show settled',
          detail: `${formatCredits(bk.creditCostHundredths)} released to teacher; strike recorded for learner.`,
        });
        this.settleHoldToTeacher(bk, 'Uncontested no-show settlement');
        const prof = this.db.profiles.find((p) => p.tenantId === bk.tenantId && p.userId === bk.learnerId);
        if (prof) {
          prof.strikesLast90Days += 1;
          prof.reliabilityLabel = prof.strikesLast90Days >= 2 ? 'Needs attention' : prof.reliabilityLabel;
        }
        autoReleasedCount += 1;
      }
    }

    return { expiredCount, autoReleasedCount };
  }

  // ---- Internal Auth & Policy Helpers ----

  private getUserMemberships(userId: string): TenantMembership[] {
    return this.db.memberships
      .filter((m) => m.userId === userId)
      .map(({ userId: _u, ...rest }) => ({ ...rest }));
  }

  private requireAuth(): UserIdentity & { demoPasswordHash: string } {
    if (!this.currentUserId) {
      throw new ApiError({
        status: 401,
        code: this.sessionExpiredFlag ? 'SESSION_EXPIRED' : 'UNAUTHORIZED',
        message: this.sessionExpiredFlag
          ? 'Your session expired due to inactivity. Please sign in again to continue.'
          : 'Authentication required. Please sign in.',
      });
    }
    const user = this.db.users.find((u) => u.id === this.currentUserId);
    if (!user) {
      throw new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'Session user not found.' });
    }
    return user;
  }

  private requireTenantContext(
    tenantSlug: string,
    requiredRole?: 'tenant_admin'
  ): { user: UserIdentity; tenant: TenantConfig; membership: TenantMembershipWithUser } {
    const user = this.requireAuth();
    const tenant = this.db.tenants.find((t) => t.slug === tenantSlug);
    if (!tenant) {
      throw new ApiError({
        status: 404,
        code: 'NOT_FOUND',
        message: `Community "${tenantSlug}" was not found or the link is stale.`,
      });
    }
    const membership = this.db.memberships.find(
      (m) => m.tenantId === tenant.id && m.userId === user.id
    );
    if (!membership) {
      throw new ApiError({
        status: 403,
        code: 'TENANT_ISOLATION_DENIED',
        message: `Access denied: your account does not belong to "${tenant.name}". Cross-tenant access is blocked.`,
      });
    }
    if (membership.status === 'suspended') {
      throw new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        message: `Your membership in ${tenant.name} is suspended${
          membership.suspensionReason ? `: ${membership.suspensionReason}` : '.'
        } Contact community support.`,
      });
    }
    if (requiredRole === 'tenant_admin' && membership.role !== 'tenant_admin') {
      throw new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        message: `403 Access Denied: Tenant Admin permissions for ${tenant.name} are required.`,
      });
    }
    return { user, tenant, membership };
  }

  private requirePlatformOperator(): UserIdentity {
    const user = this.requireAuth();
    if (user.platformRole !== 'platform_operator') {
      throw new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        message: '403 Access Denied: Platform Operations is restricted to platform operators.',
      });
    }
    return user;
  }

  private getOrCreateWallet(tenantId: string, userId: string): WalletSummary {
    let w = this.db.wallets.find((x) => x.tenantId === tenantId && x.userId === userId);
    if (!w) {
      w = {
        tenantId,
        userId,
        availableHundredths: 0,
        heldHundredths: 0,
        updatedAtUtc: this.nowIso(),
      };
      this.db.wallets.push(w);
    }
    return w;
  }

  private applyWalletDelta(
    tenantId: string,
    userId: string,
    type: LedgerEntryType,
    displayAmountHundredths: number,
    availableDeltaHundredths: number,
    heldDeltaHundredths: number,
    booking: Booking | undefined,
    description: string
  ): WalletSummary {
    const wallet = this.getOrCreateWallet(tenantId, userId);
    const nextAvail = wallet.availableHundredths + availableDeltaHundredths;
    const nextHeld = wallet.heldHundredths + heldDeltaHundredths;
    if (nextAvail < 0 || nextHeld < 0) {
      throw new ApiError({
        status: 422,
        code: 'INSUFFICIENT_CREDITS',
        message: 'Wallet invariant failed: balances cannot become negative.',
      });
    }
    wallet.availableHundredths = nextAvail;
    wallet.heldHundredths = nextHeld;
    wallet.updatedAtUtc = this.nowIso();

    this.db.ledger.unshift({
      id: this.nextId('tx'),
      tenantId,
      userId,
      type,
      amountHundredths: displayAmountHundredths,
      availableDeltaHundredths,
      heldDeltaHundredths,
      availableAfterHundredths: nextAvail,
      heldAfterHundredths: nextHeld,
      bookingId: booking?.id,
      bookingRef: booking?.referenceCode,
      description,
      createdAtUtc: this.nowIso(),
    });

    return { ...wallet };
  }

  private settleHoldToTeacher(bk: Booking, label: string): void {
    // Learner spend (-held)
    this.applyWalletDelta(
      bk.tenantId,
      bk.learnerId,
      'spend',
      bk.creditCostHundredths,
      0,
      -bk.creditCostHundredths,
      bk,
      `${label} · ${bk.skillName} with ${bk.teacherName} (#${bk.referenceCode})`
    );
    // Teacher earn (+available)
    this.applyWalletDelta(
      bk.tenantId,
      bk.teacherId,
      'earn',
      bk.creditCostHundredths,
      bk.creditCostHundredths,
      0,
      bk,
      `${label} · Taught ${bk.skillName} to ${bk.learnerName} (#${bk.referenceCode})`
    );

    const teacherProf = this.db.profiles.find(
      (p) => p.tenantId === bk.tenantId && p.userId === bk.teacherId
    );
    if (teacherProf) teacherProf.completedSessionsCount += 1;
    const learnerProf = this.db.profiles.find(
      (p) => p.tenantId === bk.tenantId && p.userId === bk.learnerId
    );
    if (learnerProf) learnerProf.completedSessionsCount += 1;

    this.pushNotification(
      bk.tenantId,
      bk.teacherId,
      'credits_settled',
      `+${formatCredits(bk.creditCostHundredths)} earned from #${bk.referenceCode}`,
      `${bk.skillName} with ${bk.learnerName} settled.`,
      bk.id
    );
    this.pushNotification(
      bk.tenantId,
      bk.learnerId,
      'session_completed',
      `Session #${bk.referenceCode} completed`,
      `You can now leave a rating for ${bk.teacherName}.`,
      bk.id
    );
  }

  private pushNotification(
    tenantId: string,
    userId: string,
    eventType: NotificationItem['eventType'],
    title: string,
    body: string,
    bookingId?: string
  ): void {
    this.db.notifications.unshift({
      id: this.nextId('not'),
      tenantId,
      userId,
      eventType,
      title,
      body,
      bookingId,
      read: false,
      createdAtUtc: this.nowIso(),
    });
  }

  private writeAudit(entry: Omit<AuditLogEntry, 'id' | 'createdAtUtc'>): void {
    this.db.auditLogs.unshift({
      id: this.nextId('aud'),
      createdAtUtc: this.nowIso(),
      ...entry,
    });
  }

  private isBlockedPair(tenantId: string, a: string, b: string): boolean {
    return this.db.blocks.some(
      (bl) =>
        bl.tenantId === tenantId &&
        ((bl.blockerId === a && bl.blockedId === b) || (bl.blockerId === b && bl.blockedId === a))
    );
  }

  private hasCalendarOverlap(tenantId: string, userId: string, startIso: string, endIso: string, excludeBookingId?: string): boolean {
    const start = new Date(startIso).getTime();
    const end = new Date(endIso).getTime();
    return this.db.bookings.some(
      (b) =>
        b.id !== excludeBookingId &&
        b.tenantId === tenantId &&
        (b.status === 'Scheduled' || b.status === 'Delivered') &&
        (b.learnerId === userId || b.teacherId === userId) &&
        new Date(b.startTimeUtc).getTime() < end &&
        new Date(b.endTimeUtc).getTime() > start
    );
  }

  private isInsideTeacherAvailability(profile: MemberProfile, startIso: string, endIso: string): boolean {
    const startDate = new Date(startIso);
    const endDate = new Date(endIso);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return false;

    const tz = profile.timezone || 'Asia/Kolkata';
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const startParts = fmt.formatToParts(startDate);
    const endParts = fmt.formatToParts(endDate);
    const dayStr = startParts.find((p) => p.type === 'weekday')?.value as WeeklyAvailabilitySlot['dayOfWeek'] | undefined;
    const endDayStr = endParts.find((p) => p.type === 'weekday')?.value as WeeklyAvailabilitySlot['dayOfWeek'] | undefined;
    if (!dayStr || dayStr !== endDayStr) return false;

    const toMins = (parts: Intl.DateTimeFormatPart[]) => {
      const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
      const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
      return h * 60 + m;
    };
    const sMins = toMins(startParts);
    const eMins = toMins(endParts);

    return profile.weeklyAvailability.some((slot) => {
      if (slot.dayOfWeek !== dayStr) return false;
      const [sh, sm] = slot.startTime.split(':').map(Number);
      const [eh, em] = slot.endTime.split(':').map(Number);
      return sMins >= sh * 60 + sm && eMins <= eh * 60 + em;
    });
  }

  private buildTeacherSummaries(tenantId: string, viewerUserId: string | null, query: ExploreQuery): ExploreResult {
    const tenantSkills = this.db.skills.filter((s) => s.tenantId === tenantId && s.active);
    const tenantCategories = this.db.categories.filter((c) => c.tenantId === tenantId && c.active);

    const activeUserIds = new Set(
      this.db.memberships
        .filter((m) => m.tenantId === tenantId && m.status === 'active')
        .map((m) => m.userId)
    );

    const viewerProfile = viewerUserId
      ? this.db.profiles.find((p) => p.tenantId === tenantId && p.userId === viewerUserId)
      : undefined;
    const wantedIds = new Set(viewerProfile?.wantedSkills.map((w) => w.skillId) ?? []);

    const eligibleProfiles = this.db.profiles.filter((p) => {
      if (p.tenantId !== tenantId) return false;
      if (!activeUserIds.has(p.userId)) return false;
      if (viewerUserId && p.userId === viewerUserId) return false;
      if (viewerUserId && this.isBlockedPair(tenantId, viewerUserId, p.userId)) return false;
      if (p.offeredSkills.length === 0 || p.weeklyAvailability.length === 0) return false;
      return true;
    });

    // Compute live teacher counts per skill & category
    const skillsWithCount = tenantSkills.map((sk) => ({
      ...sk,
      teacherCount: eligibleProfiles.filter((p) => p.offeredSkills.some((o) => o.skillId === sk.id)).length,
    }));

    const catSummaries = tenantCategories.map((c) => {
      const catSkills = skillsWithCount.filter((s) => s.categoryId === c.id);
      const teacherIds = new Set(
        eligibleProfiles
          .filter((p) => p.offeredSkills.some((o) => o.categoryId === c.id))
          .map((p) => p.userId)
      );
      return {
        id: c.id,
        name: c.name,
        activeSkillCount: catSkills.length,
        teacherCount: teacherIds.size,
      };
    });

    const q = (query.q ?? '').trim().toLowerCase();
    const filtered = eligibleProfiles.filter((p) => {
      if (query.category) {
        const hasCat = p.offeredSkills.some(
          (o) => o.categoryName.toLowerCase() === query.category!.toLowerCase() || o.categoryId === query.category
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
        if (!p.languages.some((l) => l.toLowerCase() === query.language!.toLowerCase())) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (query.sort === 'sessions') return b.completedSessionsCount - a.completedSessionsCount;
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
            (o) => o.categoryName.toLowerCase() === query.category!.toLowerCase() || o.categoryId === query.category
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
        avatarUrl: p.avatarUrl,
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
        recommendationReason: wantedMatch
          ? `Teaches ${wantedMatch.skillName} — on your wanted list`
          : undefined,
      };
    });

    return {
      items,
      total,
      page,
      pageSize,
      categories: catSummaries,
      skills: skillsWithCount,
    };
  }

  // ---- Public & Auth ----

  async getPublicTenants(): Promise<TenantConfig[]> {
    await this.simulateNetwork();
    return this.db.tenants.filter((t) => t.status === 'active').map((t) => ({ ...t }));
  }

  async getPublicExplore(tenantSlug: string, query: ExploreQuery): Promise<ExploreResult> {
    await this.simulateNetwork();
    const tenant = this.db.tenants.find((t) => t.slug === tenantSlug);
    if (!tenant) {
      throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Community not found.' });
    }
    return this.buildTeacherSummaries(tenant.id, null, query);
  }

  async getPublicTeacher(tenantSlug: string, userId: string): Promise<MemberProfile> {
    await this.simulateNetwork();
    const tenant = this.db.tenants.find((t) => t.slug === tenantSlug);
    if (!tenant) {
      throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Community not found.' });
    }
    const prof = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === userId);
    const membership = this.db.memberships.find((m) => m.tenantId === tenant.id && m.userId === userId);
    if (!prof || !membership || membership.status === 'suspended') {
      throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Teacher profile not available.' });
    }
    // Never return private contact details
    return { ...prof };
  }

  async getSession(): Promise<SessionState> {
    await this.simulateNetwork();
    if (!this.currentUserId) {
      return {
        authenticated: false,
        user: null,
        memberships: [],
        activeTenantSlug: null,
        sessionExpired: this.sessionExpiredFlag,
      };
    }
    const user = this.db.users.find((u) => u.id === this.currentUserId);
    if (!user) {
      return { authenticated: false, user: null, memberships: [], activeTenantSlug: null };
    }
    const memberships = this.getUserMemberships(user.id);
    const { demoPasswordHash: _pw, ...publicIdentity } = user;
    return {
      authenticated: true,
      user: publicIdentity,
      memberships,
      activeTenantSlug: this.activeTenantSlug ?? memberships[0]?.tenantSlug ?? null,
    };
  }

  async login(email: string, password: string, tenantSlug?: string): Promise<SessionState> {
    await this.simulateNetwork(true);
    const key = email.trim().toLowerCase();
    const lock = this.failedLogins.get(key);
    if (lock && lock.lockUntilMs > this.nowMs()) {
      throw new ApiError({
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Too many failed sign-in attempts. Account temporarily locked for 15 minutes.',
      });
    }

    const user = this.db.users.find((u) => u.email.toLowerCase() === key);
    if (!user || user.demoPasswordHash !== password) {
      const nextCount = (lock?.count ?? 0) + 1;
      this.failedLogins.set(key, {
        count: nextCount,
        lockUntilMs: nextCount >= 5 ? this.nowMs() + 15 * 60 * 1000 : 0,
      });
      throw new ApiError({
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Invalid email or password. Please check your credentials and try again.',
      });
    }

    if (!user.emailVerified) {
      throw new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Please verify your email address before signing in. You can resend the verification link below.',
      });
    }

    const memberships = this.getUserMemberships(user.id);
    if (user.platformRole !== 'platform_operator' && memberships.every((m) => m.status === 'suspended')) {
      throw new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Your account membership has been suspended. Please contact community support.',
      });
    }

    this.failedLogins.delete(key);
    this.currentUserId = user.id;
    this.sessionExpiredFlag = false;
    this.activeTenantSlug =
      (tenantSlug && memberships.some((m) => m.tenantSlug === tenantSlug) ? tenantSlug : memberships[0]?.tenantSlug) ??
      null;

    this.writeAudit({
      scope: 'platform',
      actorId: user.id,
      actorName: user.name,
      action: 'LOGIN_SUCCESS',
      objectType: 'Session',
      objectId: user.id,
    });

    return this.getSession();
  }

  async register(payload: RegisterPayload): Promise<{ message: string; simulatedEmail?: SimulatedEmailPreview }> {
    await this.simulateNetwork(true);
    const errors: Record<string, string> = {};
    const name = payload.name.trim();
    const email = payload.email.trim().toLowerCase();

    if (name.length < 2 || name.length > 60) errors.name = 'Name must be between 2 and 60 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address.';
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}/.test(payload.password)) {
      errors.password = 'Password must be at least 8 characters with uppercase, lowercase, and a digit.';
    }
    if (!payload.ageConfirmed) errors.ageConfirmed = 'You must confirm that you are 18 or older.';
    if (!payload.termsAccepted) errors.termsAccepted = 'You must accept the Terms of Use and Privacy Policy.';

    if (Object.keys(errors).length > 0) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Please fix the highlighted fields.', details: errors });
    }

    const tenant = this.db.tenants.find((t) => t.slug === payload.tenantSlug && t.status === 'active');
    if (!tenant) {
      throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Selected community is unavailable.' });
    }

    if (this.db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new ApiError({
        status: 409,
        code: 'CONFLICT',
        message: 'An account with this email already exists. Please sign in or reset your password.',
      });
    }

    const userId = this.nextId('usr');
    this.db.users.push({
      id: userId,
      name,
      email,
      emailVerified: false,
      platformRole: 'user',
      demoPasswordHash: payload.password,
    });

    this.db.memberships.push({
      userId,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantName: tenant.name,
      role: 'member',
      status: 'active',
      joinedAtUtc: this.nowIso(),
      authVersion: 1,
    });

    this.db.profiles.push({
      tenantId: tenant.id,
      userId,
      name,
      city: tenant.region,
      timezone: tenant.timezone,
      bio: '',
      languages: ['English'],
      offeredSkills: [],
      wantedSkills: [],
      weeklyAvailability: [],
      ratingAvg: null,
      reviewCount: 0,
      completedSessionsCount: 0,
      strikesLast90Days: 0,
      reliabilityLabel: 'New',
    });

    this.getOrCreateWallet(tenant.id, userId);

    const token = `verify_${userId}_${Math.random().toString(36).slice(2, 10)}`;
    this.pendingTokens.push({
      token,
      userId,
      tenantId: tenant.id,
      type: 'verify',
      expiresAtMs: this.nowMs() + 24 * 3600 * 1000,
      used: false,
    });

    const emailPreview: SimulatedEmailPreview = {
      id: this.nextId('eml'),
      to: email,
      subject: `Verify your TimeBank email for ${tenant.name}`,
      body: `Welcome ${name}! Click verify to activate your membership in ${tenant.name} and claim your one-time 2.00 Time Credit starter bonus (valid 24 hours).`,
      actionLabel: 'Verify email now',
      actionToken: token,
      actionType: 'verify',
      sentAtUtc: this.nowIso(),
    };
    this.simulatedEmails.push(emailPreview);

    return {
      message: `Account created for ${email}. Check the simulated inbox panel to complete verification.`,
      simulatedEmail: emailPreview,
    };
  }

  async verifyEmail(token: string): Promise<{ message: string; bonusGranted: boolean; tenantName: string }> {
    await this.simulateNetwork(true);
    const rec = this.pendingTokens.find((t) => t.token === token && t.type === 'verify');
    if (!rec || rec.used || rec.expiresAtMs < this.nowMs()) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Verification link is invalid, already used, or expired. Request a new verification email.',
      });
    }
    const user = this.db.users.find((u) => u.id === rec.userId);
    const tenant = this.db.tenants.find((t) => t.id === rec.tenantId);
    if (!user || !tenant) {
      throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Account not found.' });
    }

    rec.used = true;
    user.emailVerified = true;

    // Platform-wide single signup bonus guard
    let bonusGranted = false;
    if (!user.signupBonusGrantedTenantId) {
      user.signupBonusGrantedTenantId = tenant.id;
      this.applyWalletDelta(
        tenant.id,
        user.id,
        'signup_bonus',
        tenant.signupBonusHundredths,
        tenant.signupBonusHundredths,
        0,
        undefined,
        `Verified member signup bonus (${tenant.name})`
      );
      bonusGranted = true;
    }

    // Automatically sign in the verified member for smooth demo onboarding
    this.currentUserId = user.id;
    this.activeTenantSlug = tenant.slug;
    this.sessionExpiredFlag = false;

    return {
      message: bonusGranted
        ? `Email verified! ${formatCredits(tenant.signupBonusHundredths)} starter bonus added to your ${tenant.name} wallet.`
        : `Email verified for ${tenant.name}.`,
      bonusGranted,
      tenantName: tenant.name,
    };
  }

  async resendVerification(email: string): Promise<{ message: string; simulatedEmail?: SimulatedEmailPreview }> {
    await this.simulateNetwork(true);
    const clean = email.trim().toLowerCase();
    const recent = (this.resendCounts.get(clean) ?? []).filter((ts) => ts > this.nowMs() - 3600 * 1000);
    if (recent.length >= 3) {
      throw new ApiError({
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Verification resend limit reached (max 3 per hour). Please wait before trying again.',
      });
    }
    recent.push(this.nowMs());
    this.resendCounts.set(clean, recent);

    const user = this.db.users.find((u) => u.email.toLowerCase() === clean);
    if (!user || user.emailVerified) {
      return {
        message: 'If an unverified account matches that email, a fresh verification message has been dispatched.',
      };
    }

    const membership = this.db.memberships.find((m) => m.userId === user.id);
    const tenant = this.db.tenants.find((t) => t.id === membership?.tenantId) ?? this.db.tenants[0];
    const token = `verify_${user.id}_${Math.random().toString(36).slice(2, 10)}`;
    this.pendingTokens.push({
      token,
      userId: user.id,
      tenantId: tenant.id,
      type: 'verify',
      expiresAtMs: this.nowMs() + 24 * 3600 * 1000,
      used: false,
    });

    const emailPreview: SimulatedEmailPreview = {
      id: this.nextId('eml'),
      to: clean,
      subject: `Resent: Verify your TimeBank email`,
      body: `Click below to verify your email address for ${tenant.name}.`,
      actionLabel: 'Verify email now',
      actionToken: token,
      actionType: 'verify',
      sentAtUtc: this.nowIso(),
    };
    this.simulatedEmails.push(emailPreview);

    return {
      message: 'Verification email resent (simulated delivery).',
      simulatedEmail: emailPreview,
    };
  }

  async forgotPassword(email: string): Promise<{ message: string; simulatedEmail?: SimulatedEmailPreview }> {
    await this.simulateNetwork(true);
    const clean = email.trim().toLowerCase();
    const user = this.db.users.find((u) => u.email.toLowerCase() === clean);
    let emailPreview: SimulatedEmailPreview | undefined;

    if (user) {
      const token = `reset_${user.id}_${Math.random().toString(36).slice(2, 10)}`;
      this.pendingTokens.push({
        token,
        userId: user.id,
        tenantId: '',
        type: 'reset',
        expiresAtMs: this.nowMs() + 3600 * 1000,
        used: false,
      });
      emailPreview = {
        id: this.nextId('eml'),
        to: clean,
        subject: 'TimeBank password reset request',
        body: 'Single-use password reset link valid for 60 minutes.',
        actionLabel: 'Open password reset',
        actionToken: token,
        actionType: 'reset',
        sentAtUtc: this.nowIso(),
      };
      this.simulatedEmails.push(emailPreview);
    }

    // Identical non-enumerating response whether email exists or not (FR-AUTH-05)
    return {
      message: 'If an account matches that email address, a single-use password reset link has been sent (valid 60 minutes).',
      simulatedEmail: emailPreview,
    };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    await this.simulateNetwork(true);
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}/.test(newPassword)) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'New password must be at least 8 characters with uppercase, lowercase, and a digit.',
      });
    }
    const rec = this.pendingTokens.find((t) => t.token === token && t.type === 'reset');
    if (!rec || rec.used || rec.expiresAtMs < this.nowMs()) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Reset link is invalid, expired, or has already been used.',
      });
    }
    const user = this.db.users.find((u) => u.id === rec.userId);
    if (!user) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Account not found.' });

    rec.used = true;
    user.demoPasswordHash = newPassword;
    // Invalidate existing sessions on reset
    if (this.currentUserId === user.id) {
      this.currentUserId = null;
    }
    return { message: 'Password updated. All previous sessions have been invalidated; please sign in.' };
  }

  async logout(): Promise<void> {
    await this.simulateNetwork(true);
    this.currentUserId = null;
    this.sessionExpiredFlag = false;
  }

  async switchTenant(tenantSlug: string): Promise<SessionState> {
    await this.simulateNetwork();
    this.requireTenantContext(tenantSlug);
    this.activeTenantSlug = tenantSlug;
    return this.getSession();
  }

  // ---- Member Exchange ----

  async getMemberDashboard(tenantSlug: string): Promise<MemberDashboardData> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id)!;
    const wallet = this.getOrCreateWallet(tenant.id, user.id);

    const myBookings = this.db.bookings.filter(
      (b) => b.tenantId === tenant.id && (b.learnerId === user.id || b.teacherId === user.id)
    );

    const incomingRequests = myBookings.filter((b) => b.teacherId === user.id && b.status === 'Requested');
    const upcomingSessions = myBookings.filter((b) => b.status === 'Scheduled' || b.status === 'Delivered');
    const recentBookings = myBookings.slice(0, 6);

    const unreadNotificationsCount = this.db.notifications.filter(
      (n) => n.tenantId === tenant.id && n.userId === user.id && !n.read
    ).length;

    const explore = this.buildTeacherSummaries(tenant.id, user.id, { page: 1, pageSize: 3 });

    // Demand counts per offered skill (anonymised counts only)
    const demandForMySkills = profile.offeredSkills.map((os) => {
      const count = this.db.profiles.filter(
        (p) =>
          p.tenantId === tenant.id &&
          p.userId !== user.id &&
          p.wantedSkills.some((w) => w.skillId === os.skillId)
      ).length;
      return { skillId: os.skillId, skillName: os.skillName, learnerCount: count };
    });

    const myCompleted = myBookings.filter((b) => b.status === 'Completed');
    const hoursTaught =
      myCompleted
        .filter((b) => b.teacherId === user.id)
        .reduce((acc, b) => acc + b.durationMinutes, 0) / 60;
    const hoursLearned =
      myCompleted
        .filter((b) => b.learnerId === user.id)
        .reduce((acc, b) => acc + b.durationMinutes, 0) / 60;

    const myTx = this.db.ledger.filter((t) => t.tenantId === tenant.id && t.userId === user.id);
    const creditsEarnedHundredths = myTx
      .filter((t) => t.type === 'earn')
      .reduce((acc, t) => acc + t.amountHundredths, 0);
    const creditsSpentHundredths = myTx
      .filter((t) => t.type === 'spend')
      .reduce((acc, t) => acc + t.amountHundredths, 0);

    return {
      tenant: { ...tenant },
      profile: { ...profile },
      wallet: { ...wallet },
      incomingRequests,
      upcomingSessions,
      recentBookings,
      unreadNotificationsCount,
      recommendedTeachers: explore.items,
      demandForMySkills,
      activitySummary: {
        hoursTaught,
        hoursLearned,
        creditsEarnedHundredths,
        creditsSpentHundredths,
      },
    };
  }

  async exploreTeachers(tenantSlug: string, query: ExploreQuery): Promise<ExploreResult> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    return this.buildTeacherSummaries(tenant.id, user.id, query);
  }

  async getTeacherProfile(tenantSlug: string, userId: string): Promise<{ profile: MemberProfile; reviews: Review[] }> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === userId);
    const targetMembership = this.db.memberships.find((m) => m.tenantId === tenant.id && m.userId === userId);
    if (!profile || !targetMembership || targetMembership.status === 'suspended') {
      throw new ApiError({
        status: 404,
        code: 'NOT_FOUND',
        message: `Member profile not found in ${tenant.name}.`,
      });
    }
    const reviews = this.db.reviews.filter(
      (r) => r.tenantId === tenant.id && r.subjectId === userId && !r.removedByModeration
    );
    const isBlockedByViewer = this.db.blocks.some(
      (bl) => bl.tenantId === tenant.id && bl.blockerId === user.id && bl.blockedId === userId
    );
    return {
      profile: { ...profile, isBlockedByViewer },
      reviews,
    };
  }

  async getMyProfile(tenantSlug: string): Promise<MemberProfile> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id);
    if (!profile) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Profile not found.' });
    return { ...profile };
  }

  async updateMyProfile(
    tenantSlug: string,
    updates: Partial<Pick<MemberProfile, 'name' | 'bio' | 'city' | 'timezone' | 'languages' | 'avatarUrl'>>
  ): Promise<MemberProfile> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id)!;

    if (updates.bio !== undefined && updates.bio.length > 500) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Bio cannot exceed 500 characters.',
      });
    }
    if (updates.name !== undefined) {
      const trimmed = updates.name.trim();
      if (trimmed.length < 2 || trimmed.length > 60) {
        throw new ApiError({
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Name must be between 2 and 60 characters.',
        });
      }
      profile.name = trimmed;
      const userObj = this.db.users.find((u) => u.id === user.id);
      if (userObj) userObj.name = trimmed;
    }
    if (updates.bio !== undefined) profile.bio = updates.bio.trim();
    if (updates.city !== undefined) profile.city = updates.city.trim();
    if (updates.timezone !== undefined) profile.timezone = updates.timezone;
    if (updates.languages !== undefined) profile.languages = updates.languages;
    if (updates.avatarUrl !== undefined) profile.avatarUrl = updates.avatarUrl;

    return { ...profile };
  }

  async addOfferedSkill(
    tenantSlug: string,
    payload: { skillId: string; level: SkillLevel; description: string; experienceNote: string }
  ): Promise<MemberProfile> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id)!;

    if (profile.offeredSkills.length >= 10) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Maximum 10 offered skills allowed.' });
    }
    const skill = this.db.skills.find((s) => s.id === payload.skillId && s.tenantId === tenant.id && s.active);
    if (!skill) {
      throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Skill not found in this community catalogue.' });
    }
    if (profile.offeredSkills.some((o) => o.skillId === skill.id)) {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'You already offer this skill.' });
    }

    profile.offeredSkills.push({
      id: this.nextId('os'),
      skillId: skill.id,
      skillName: skill.name,
      categoryId: skill.categoryId,
      categoryName: skill.categoryName,
      level: payload.level,
      description: payload.description.trim(),
      experienceNote: payload.experienceNote.trim(),
    });
    return { ...profile };
  }

  async removeOfferedSkill(tenantSlug: string, offeredSkillId: string): Promise<MemberProfile> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id)!;
    const target = profile.offeredSkills.find((o) => o.id === offeredSkillId);
    if (!target) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Offered skill not found.' });

    const hasActiveBooking = this.db.bookings.some(
      (b) =>
        b.tenantId === tenant.id &&
        b.teacherId === user.id &&
        b.skillId === target.skillId &&
        (b.status === 'Requested' || b.status === 'Scheduled' || b.status === 'Delivered' || b.status === 'Disputed')
    );
    if (hasActiveBooking) {
      throw new ApiError({
        status: 409,
        code: 'CONFLICT',
        message: 'Cannot remove this skill while an active or disputed booking exists for it.',
      });
    }
    profile.offeredSkills = profile.offeredSkills.filter((o) => o.id !== offeredSkillId);
    return { ...profile };
  }

  async addWantedSkill(tenantSlug: string, skillId: string): Promise<MemberProfile> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id)!;
    if (profile.wantedSkills.length >= 10) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Maximum 10 wanted skills allowed.' });
    }
    const skill = this.db.skills.find((s) => s.id === skillId && s.tenantId === tenant.id && s.active);
    if (!skill) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Skill not found.' });
    if (profile.wantedSkills.some((w) => w.skillId === skill.id)) {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'Skill already in your wanted list.' });
    }
    profile.wantedSkills.push({
      id: this.nextId('ws'),
      skillId: skill.id,
      skillName: skill.name,
      categoryName: skill.categoryName,
    });
    return { ...profile };
  }

  async removeWantedSkill(tenantSlug: string, wantedSkillId: string): Promise<MemberProfile> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id)!;
    profile.wantedSkills = profile.wantedSkills.filter((w) => w.id !== wantedSkillId);
    return { ...profile };
  }

  async addAvailabilitySlot(tenantSlug: string, slot: Omit<WeeklyAvailabilitySlot, 'id'>): Promise<MemberProfile> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id)!;

    const [sh, sm] = slot.startTime.split(':').map(Number);
    const [eh, em] = slot.endTime.split(':').map(Number);
    const sMins = sh * 60 + sm;
    const eMins = eh * 60 + em;

    if (eMins - sMins < 30) {
      throw new ApiError({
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
      throw new ApiError({
        status: 409,
        code: 'CONFLICT',
        message: 'This slot overlaps an existing weekly availability window.',
      });
    }

    profile.weeklyAvailability.push({ id: this.nextId('av'), ...slot });
    return { ...profile };
  }

  async removeAvailabilitySlot(tenantSlug: string, slotId: string): Promise<MemberProfile> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const profile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === user.id)!;
    profile.weeklyAvailability = profile.weeklyAvailability.filter((s) => s.id !== slotId);
    return { ...profile };
  }

  async toggleBlockMember(tenantSlug: string, targetUserId: string, block: boolean): Promise<void> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    if (targetUserId === user.id) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'You cannot block yourself.' });
    }
    this.db.blocks = this.db.blocks.filter(
      (b) => !(b.tenantId === tenant.id && b.blockerId === user.id && b.blockedId === targetUserId)
    );
    if (block) {
      this.db.blocks.push({ tenantId: tenant.id, blockerId: user.id, blockedId: targetUserId });
    }
  }

  async getBlockedMembers(tenantSlug: string): Promise<Array<{ userId: string; name: string }>> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    return this.db.blocks
      .filter((b) => b.tenantId === tenant.id && b.blockerId === user.id)
      .map((b) => {
        const p = this.db.profiles.find((pr) => pr.tenantId === tenant.id && pr.userId === b.blockedId);
        return { userId: b.blockedId, name: p?.name ?? b.blockedId };
      });
  }

  // ---- Bookings & Fulfillment ----

  async getBookings(
    tenantSlug: string,
    params?: { role?: 'learner' | 'teacher' | 'all'; tab?: 'pending' | 'upcoming' | 'past' | 'cancelled' }
  ): Promise<Booking[]> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);

    let list = this.db.bookings.filter(
      (b) => b.tenantId === tenant.id && (b.learnerId === user.id || b.teacherId === user.id)
    );

    if (params?.role === 'learner') list = list.filter((b) => b.learnerId === user.id);
    if (params?.role === 'teacher') list = list.filter((b) => b.teacherId === user.id);

    if (params?.tab === 'pending') list = list.filter((b) => b.status === 'Requested');
    if (params?.tab === 'upcoming') list = list.filter((b) => b.status === 'Scheduled' || b.status === 'Delivered');
    if (params?.tab === 'past') {
      list = list.filter((b) => b.status === 'Completed' || b.status === 'Disputed' || b.status === 'Resolved');
    }
    if (params?.tab === 'cancelled') {
      list = list.filter((b) => b.status === 'Cancelled' || b.status === 'Declined' || b.status === 'Expired');
    }

    return list.map((b) => ({ ...b }));
  }

  async getBookingDetail(tenantSlug: string, bookingId: string): Promise<BookingDetailResponse> {
    await this.simulateNetwork();
    const { user, tenant, membership } = this.requireTenantContext(tenantSlug);
    const bk = this.db.bookings.find((b) => b.id === bookingId);

    if (!bk || bk.tenantId !== tenant.id) {
      throw new ApiError({
        status: 403,
        code: 'TENANT_ISOLATION_DENIED',
        message: 'Access denied: this booking does not exist within the active community.',
      });
    }

    const isParticipant = bk.learnerId === user.id || bk.teacherId === user.id;
    const isTenantAdmin = membership.role === 'tenant_admin';
    if (!isParticipant && !isTenantAdmin) {
      throw new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        message: '403 Access Denied: you are not a participant or authorized moderator for this booking.',
      });
    }

    const dispute = this.db.disputes.find((d) => d.bookingId === bk.id && d.tenantId === tenant.id) ?? null;
    const allMessages = this.db.messages.filter((m) => m.bookingId === bk.id && m.tenantId === tenant.id);
    // Admins can only view messages if disputed or reported
    const isReported = this.db.reports.some((r) => r.tenantId === tenant.id && r.targetId === bk.id);
    const visibleMessages = isParticipant || dispute || isReported ? allMessages : [];

    const reviews = this.db.reviews.filter(
      (r) => r.tenantId === tenant.id && r.bookingId === bk.id && !r.removedByModeration
    );
    const alreadyReviewed = reviews.some((r) => r.authorId === user.id);
    const canReview = isParticipant && bk.status === 'Completed' && !alreadyReviewed;

    const partnerId = bk.learnerId === user.id ? bk.teacherId : bk.learnerId;
    const partnerProfile = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === partnerId);

    return {
      booking: { ...bk, timeline: [...bk.timeline] },
      messages: visibleMessages,
      dispute: dispute ? { ...dispute } : null,
      reviews,
      canReview,
      viewerRole: bk.learnerId === user.id ? 'learner' : bk.teacherId === user.id ? 'teacher' : 'admin',
      partnerProfile: {
        userId: partnerId,
        name: partnerProfile?.name ?? (bk.learnerId === user.id ? bk.teacherName : bk.learnerName),
        timezone: partnerProfile?.timezone ?? tenant.timezone,
        avatarUrl: partnerProfile?.avatarUrl,
        reliabilityLabel: partnerProfile?.reliabilityLabel ?? 'New',
      },
    };
  }

  async createBooking(
    tenantSlug: string,
    payload: CreateBookingPayload
  ): Promise<{ booking: Booking; wallet: WalletSummary }> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);

    const idemKey = `createBooking:${tenant.id}:${user.id}:${payload.submissionKey}`;
    if (this.db.processedKeys[idemKey]) {
      return this.db.processedKeys[idemKey] as { booking: Booking; wallet: WalletSummary };
    }

    if (payload.teacherId === user.id) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'You cannot book a session with yourself.' });
    }
    if (![30, 60, 90, 120].includes(payload.durationMinutes)) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Duration must be 30, 60, 90, or 120 minutes.' });
    }
    if (this.isBlockedPair(tenant.id, user.id, payload.teacherId)) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Booking unavailable between blocked members.' });
    }

    const teacherMembership = this.db.memberships.find(
      (m) => m.tenantId === tenant.id && m.userId === payload.teacherId && m.status === 'active'
    );
    const teacherProfile = this.db.profiles.find(
      (p) => p.tenantId === tenant.id && p.userId === payload.teacherId
    );
    if (!teacherMembership || !teacherProfile) {
      throw new ApiError({
        status: 404,
        code: 'NOT_FOUND',
        message: `Teacher does not belong to ${tenant.name} or is unavailable.`,
      });
    }

    const offeredSkill = teacherProfile.offeredSkills.find((o) => o.skillId === payload.skillId);
    if (!offeredSkill) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Selected skill is not offered by this teacher in this community.',
      });
    }

    const startMs = new Date(payload.startTimeUtc).getTime();
    if (Number.isNaN(startMs) || startMs <= this.nowMs()) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Session start time must be in the future.',
      });
    }
    const endIso = new Date(startMs + payload.durationMinutes * 60 * 1000).toISOString();

    if (!this.isInsideTeacherAvailability(teacherProfile, payload.startTimeUtc, endIso)) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Requested time falls outside the teacher’s weekly availability slots.',
      });
    }

    if (
      this.hasCalendarOverlap(tenant.id, payload.teacherId, payload.startTimeUtc, endIso) ||
      this.hasCalendarOverlap(tenant.id, user.id, payload.startTimeUtc, endIso)
    ) {
      throw new ApiError({
        status: 409,
        code: 'CONFLICT',
        message: 'Requested time overlaps an already scheduled session.',
      });
    }

    const costHundredths = durationToHundredths(payload.durationMinutes);
    const wallet = this.getOrCreateWallet(tenant.id, user.id);
    if (wallet.availableHundredths < costHundredths) {
      throw new ApiError({
        status: 422,
        code: 'INSUFFICIENT_CREDITS',
        message: `Insufficient Time Credits: this session requires ${formatCredits(costHundredths)}, but you have ${formatCredits(wallet.availableHundredths)} available in ${tenant.name}.`,
      });
    }

    const refNum = 2100 + this.db.bookings.length + 1;
    const referenceCode = tenant.slug === 'fergusson-campus' ? `TB-${refNum}` : `IM-${refNum}`;
    const expiryTargetMs = Math.min(this.nowMs() + tenant.expiryHours * 3600 * 1000, startMs);

    const newBooking: Booking = {
      id: this.nextId('bk'),
      referenceCode,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      learnerId: user.id,
      learnerName: user.name,
      teacherId: teacherProfile.userId,
      teacherName: teacherProfile.name,
      skillId: offeredSkill.skillId,
      skillName: offeredSkill.skillName,
      startTimeUtc: new Date(startMs).toISOString(),
      endTimeUtc: endIso,
      durationMinutes: payload.durationMinutes,
      creditCostHundredths: costHundredths,
      status: 'Requested',
      requestMessage: payload.message?.trim() || undefined,
      expiresAtUtc: new Date(expiryTargetMs).toISOString(),
      submissionKey: payload.submissionKey,
      createdAtUtc: this.nowIso(),
      timeline: [
        {
          id: this.nextId('tl'),
          timestampUtc: this.nowIso(),
          actorName: user.name,
          title: 'Booking requested',
          detail: `${formatCredits(costHundredths)} placed in escrow hold.`,
        },
      ],
    };

    this.db.bookings.unshift(newBooking);

    const updatedWallet = this.applyWalletDelta(
      tenant.id,
      user.id,
      'hold',
      costHundredths,
      -costHundredths,
      costHundredths,
      newBooking,
      `Escrow hold · ${offeredSkill.skillName} with ${teacherProfile.name} (#${referenceCode})`
    );

    if (payload.message?.trim()) {
      this.db.messages.push({
        id: this.nextId('msg'),
        tenantId: tenant.id,
        bookingId: newBooking.id,
        senderId: user.id,
        senderName: user.name,
        body: payload.message.trim().slice(0, 1000),
        createdAtUtc: this.nowIso(),
      });
    }

    this.pushNotification(
      tenant.id,
      teacherProfile.userId,
      'request_received',
      `New request #${referenceCode} from ${user.name}`,
      `${offeredSkill.skillName} (${payload.durationMinutes} min · ${formatCredits(costHundredths)})`,
      newBooking.id
    );

    const result = { booking: { ...newBooking }, wallet: updatedWallet };
    this.db.processedKeys[idemKey] = result;
    return result;
  }

  private getAuthorizedBooking(tenantSlug: string, bookingId: string): { user: UserIdentity; tenant: TenantConfig; booking: Booking } {
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const bk = this.db.bookings.find((b) => b.id === bookingId);
    if (!bk || bk.tenantId !== tenant.id) {
      throw new ApiError({
        status: 403,
        code: 'TENANT_ISOLATION_DENIED',
        message: 'Booking does not belong to the active community.',
      });
    }
    return { user, tenant, booking: bk };
  }

  async acceptBooking(
    tenantSlug: string,
    bookingId: string,
    meetingLink: string,
    submissionKey: string
  ): Promise<Booking> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);

    const idemKey = `acceptBooking:${tenant.id}:${booking.id}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) return this.db.processedKeys[idemKey] as Booking;

    if (booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only the addressed teacher can accept this request.' });
    }
    if (booking.status !== 'Requested') {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: `Cannot accept a booking in ${booking.status} state.` });
    }
    if (
      (booking.expiresAtUtc && this.nowMs() >= new Date(booking.expiresAtUtc).getTime()) ||
      this.nowMs() >= new Date(booking.startTimeUtc).getTime()
    ) {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'This booking request has expired.' });
    }
    if (!isValidHttpsUrl(meetingLink)) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Acceptance requires a valid HTTPS meeting link (e.g., https://meet.jit.si/...).',
      });
    }

    if (
      this.hasCalendarOverlap(tenant.id, booking.teacherId, booking.startTimeUtc, booking.endTimeUtc, booking.id) ||
      this.hasCalendarOverlap(tenant.id, booking.learnerId, booking.startTimeUtc, booking.endTimeUtc, booking.id)
    ) {
      throw new ApiError({
        status: 409,
        code: 'CONFLICT',
        message: 'Calendar conflict: another scheduled session already occupies this time slot.',
      });
    }

    booking.status = 'Scheduled';
    booking.meetingLink = meetingLink.trim();
    booking.disputeDeadlineUtc = new Date(new Date(booking.endTimeUtc).getTime() + 48 * 3600 * 1000).toISOString();
    booking.timeline.push({
      id: this.nextId('tl'),
      timestampUtc: this.nowIso(),
      actorName: user.name,
      title: 'Request accepted',
      detail: 'Private HTTPS meeting link saved.',
    });

    this.pushNotification(
      tenant.id,
      booking.learnerId,
      'request_accepted',
      `${user.name} accepted #${booking.referenceCode}`,
      `Your ${booking.skillName} session is confirmed. Open booking details for the meeting link.`,
      booking.id
    );

    const copy = { ...booking };
    this.db.processedKeys[idemKey] = copy;
    return copy;
  }

  async declineBooking(
    tenantSlug: string,
    bookingId: string,
    reason: string,
    submissionKey: string
  ): Promise<Booking> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);

    const idemKey = `declineBooking:${tenant.id}:${booking.id}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) return this.db.processedKeys[idemKey] as Booking;

    if (booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only the addressed teacher can decline this request.' });
    }
    if (booking.status !== 'Requested') {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: `Cannot decline a booking in ${booking.status} state.` });
    }
    if (reason.trim().length > 200) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Decline reason cannot exceed 200 characters.' });
    }

    booking.status = 'Declined';
    booking.outcomeCode = 'declined';
    booking.declineReason = reason.trim() || undefined;
    booking.timeline.push({
      id: this.nextId('tl'),
      timestampUtc: this.nowIso(),
      actorName: user.name,
      title: 'Request declined',
      detail: reason.trim()
        ? `Reason: ${reason.trim()}. Full hold (${formatCredits(booking.creditCostHundredths)}) released.`
        : `Full hold (${formatCredits(booking.creditCostHundredths)}) released to learner.`,
    });

    this.applyWalletDelta(
      tenant.id,
      booking.learnerId,
      'release',
      booking.creditCostHundredths,
      booking.creditCostHundredths,
      -booking.creditCostHundredths,
      booking,
      `Hold released (request declined) · ${booking.skillName} (#${booking.referenceCode})`
    );

    this.pushNotification(
      tenant.id,
      booking.learnerId,
      'request_declined',
      `${user.name} declined #${booking.referenceCode}`,
      `${formatCredits(booking.creditCostHundredths)} returned to your available balance.`,
      booking.id
    );

    const copy = { ...booking };
    this.db.processedKeys[idemKey] = copy;
    return copy;
  }

  async withdrawBooking(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);

    const idemKey = `withdrawBooking:${tenant.id}:${booking.id}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) return this.db.processedKeys[idemKey] as Booking;

    if (booking.learnerId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only the learner can withdraw a pending request.' });
    }
    if (booking.status !== 'Requested') {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'Only pending requests can be withdrawn.' });
    }

    booking.status = 'Cancelled';
    booking.outcomeCode = 'learner_cancel_full';
    booking.timeline.push({
      id: this.nextId('tl'),
      timestampUtc: this.nowIso(),
      actorName: user.name,
      title: 'Request withdrawn',
      detail: `Full hold (${formatCredits(booking.creditCostHundredths)}) returned to learner.`,
    });

    this.applyWalletDelta(
      tenant.id,
      booking.learnerId,
      'refund',
      booking.creditCostHundredths,
      booking.creditCostHundredths,
      -booking.creditCostHundredths,
      booking,
      `Withdrawn request refund · ${booking.skillName} (#${booking.referenceCode})`
    );

    const copy = { ...booking };
    this.db.processedKeys[idemKey] = copy;
    return copy;
  }

  async cancelBooking(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);

    const idemKey = `cancelBooking:${tenant.id}:${booking.id}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) return this.db.processedKeys[idemKey] as Booking;

    if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only booking participants can cancel.' });
    }
    if (booking.status !== 'Scheduled') {
      throw new ApiError({
        status: 409,
        code: 'CONFLICT',
        message: `Cannot cancel booking in ${booking.status} state.`,
      });
    }

    const startMs = new Date(booking.startTimeUtc).getTime();
    if (this.nowMs() >= startMs) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Cancellation is not allowed after the scheduled start time. Use the session report / no-show flow instead.',
      });
    }

    const hoursBeforeStart = (startMs - this.nowMs()) / (3600 * 1000);
    const isLearner = booking.learnerId === user.id;

    if (isLearner && hoursBeforeStart < tenant.cancellationWindowHours) {
      // Late learner cancellation (<24h): split hold equally!
      const teacherShare = Math.floor(booking.creditCostHundredths / 2);
      const learnerRefund = booking.creditCostHundredths - teacherShare;

      booking.status = 'Cancelled';
      booking.outcomeCode = 'learner_cancel_split';
      booking.timeline.push({
        id: this.nextId('tl'),
        timestampUtc: this.nowIso(),
        actorName: user.name,
        title: 'Late cancellation (<24h before start)',
        detail: `Hold split equally: ${formatCredits(learnerRefund)} refunded to learner, ${formatCredits(teacherShare)} awarded to teacher.`,
      });

      // 1. Refund learner's 50% from held -> available
      this.applyWalletDelta(
        tenant.id,
        booking.learnerId,
        'refund',
        learnerRefund,
        learnerRefund,
        -learnerRefund,
        booking,
        `Late cancellation 50% refund · ${booking.skillName} (#${booking.referenceCode})`
      );
      // 2. Release teacher's 50% from learner held -> spend, and earn to teacher available
      this.applyWalletDelta(
        tenant.id,
        booking.learnerId,
        'penalty',
        teacherShare,
        0,
        -teacherShare,
        booking,
        `Late cancellation 50% fee to ${booking.teacherName} (#${booking.referenceCode})`
      );
      this.applyWalletDelta(
        tenant.id,
        booking.teacherId,
        'earn',
        teacherShare,
        teacherShare,
        0,
        booking,
        `Late cancellation compensation (50%) from ${booking.learnerName} (#${booking.referenceCode})`
      );

      this.pushNotification(
        tenant.id,
        booking.teacherId,
        'booking_cancelled',
        `Booking #${booking.referenceCode} cancelled late`,
        `${user.name} cancelled <24h before start. +${formatCredits(teacherShare)} awarded to you.`,
        booking.id
      );
    } else {
      // Early learner cancel (>=24h) OR teacher cancel before start: 100% refund
      booking.status = 'Cancelled';
      booking.outcomeCode = isLearner ? 'learner_cancel_full' : 'teacher_cancel';
      booking.timeline.push({
        id: this.nextId('tl'),
        timestampUtc: this.nowIso(),
        actorName: user.name,
        title: isLearner ? 'Cancelled (>=24h before start)' : 'Cancelled by teacher',
        detail: `Full hold (${formatCredits(booking.creditCostHundredths)}) refunded to learner.${
          !isLearner ? ' Teacher reliability strike recorded.' : ''
        }`,
      });

      this.applyWalletDelta(
        tenant.id,
        booking.learnerId,
        'refund',
        booking.creditCostHundredths,
        booking.creditCostHundredths,
        -booking.creditCostHundredths,
        booking,
        `Full cancellation refund · ${booking.skillName} (#${booking.referenceCode})`
      );

      if (!isLearner) {
        const prof = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === booking.teacherId);
        if (prof) {
          prof.strikesLast90Days += 1;
          prof.reliabilityLabel = prof.strikesLast90Days >= 2 ? 'Needs attention' : prof.reliabilityLabel;
        }
      }

      const otherUser = isLearner ? booking.teacherId : booking.learnerId;
      this.pushNotification(
        tenant.id,
        otherUser,
        'booking_cancelled',
        `Booking #${booking.referenceCode} cancelled`,
        isLearner
          ? `${user.name} cancelled well in advance.`
          : `${user.name} cancelled the session. ${formatCredits(booking.creditCostHundredths)} refunded in full.`,
        booking.id
      );
    }

    const copy = { ...booking };
    this.db.processedKeys[idemKey] = copy;
    return copy;
  }

  async updateMeetingLink(tenantSlug: string, bookingId: string, meetingLink: string): Promise<Booking> {
    await this.simulateNetwork(true);
    const { user, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);
    if (booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only the teacher can update the meeting link.' });
    }
    if (!isValidHttpsUrl(meetingLink)) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Meeting link must be a valid HTTPS URL.' });
    }
    booking.meetingLink = meetingLink.trim();
    booking.timeline.push({
      id: this.nextId('tl'),
      timestampUtc: this.nowIso(),
      actorName: user.name,
      title: 'Meeting link updated',
    });
    return { ...booking };
  }

  async confirmDelivery(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);

    const idemKey = `confirmDelivery:${tenant.id}:${booking.id}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) return this.db.processedKeys[idemKey] as Booking;

    if (booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only the teacher can confirm delivery.' });
    }
    if (booking.status === 'Disputed' || booking.status === 'Cancelled' || booking.status === 'Resolved') {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: `Cannot confirm delivery in ${booking.status} state.` });
    }
    if (this.nowMs() < new Date(booking.endTimeUtc).getTime()) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Delivery confirmation opens only after the scheduled session end time.',
      });
    }
    if (booking.teacherConfirmedAtUtc) {
      const copy = { ...booking };
      this.db.processedKeys[idemKey] = copy;
      return copy;
    }

    booking.teacherConfirmedAtUtc = this.nowIso();
    booking.deliveredAtUtc = booking.teacherConfirmedAtUtc;

    if (booking.learnerConfirmedAtUtc) {
      booking.status = 'Completed';
      booking.outcomeCode = 'mutual_confirmation';
      booking.timeline.push({
        id: this.nextId('tl'),
        timestampUtc: this.nowIso(),
        actorName: user.name,
        title: 'Teacher confirmed delivery — hold settled once',
        detail: `Both parties confirmed. ${formatCredits(booking.creditCostHundredths)} released to ${booking.teacherName}.`,
      });
      this.settleHoldToTeacher(booking, 'Mutually confirmed session');
    } else {
      booking.status = 'Delivered';
      booking.autoReleaseAtUtc = new Date(this.nowMs() + 48 * 3600 * 1000).toISOString();
      booking.timeline.push({
        id: this.nextId('tl'),
        timestampUtc: this.nowIso(),
        actorName: user.name,
        title: 'Teacher confirmed delivery',
        detail: 'Waiting for learner receipt confirmation (auto-releases after 48h if no dispute).',
      });
      this.pushNotification(
        tenant.id,
        booking.learnerId,
        'session_completed',
        `${user.name} marked #${booking.referenceCode} delivered`,
        'Please confirm receipt in Booking Details or report an issue within 48 hours.',
        booking.id
      );
    }

    const copy = { ...booking };
    this.db.processedKeys[idemKey] = copy;
    return copy;
  }

  async confirmReceipt(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);

    const idemKey = `confirmReceipt:${tenant.id}:${booking.id}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) return this.db.processedKeys[idemKey] as Booking;

    if (booking.learnerId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only the learner can confirm session receipt.' });
    }
    if (booking.status === 'Disputed' || booking.status === 'Cancelled' || booking.status === 'Resolved') {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: `Cannot confirm receipt in ${booking.status} state.` });
    }
    if (this.nowMs() < new Date(booking.endTimeUtc).getTime()) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Receipt confirmation opens only after the scheduled session end time.',
      });
    }
    if (booking.learnerConfirmedAtUtc) {
      const copy = { ...booking };
      this.db.processedKeys[idemKey] = copy;
      return copy;
    }

    booking.learnerConfirmedAtUtc = this.nowIso();

    if (booking.teacherConfirmedAtUtc) {
      booking.status = 'Completed';
      booking.outcomeCode = 'mutual_confirmation';
      booking.timeline.push({
        id: this.nextId('tl'),
        timestampUtc: this.nowIso(),
        actorName: user.name,
        title: 'Learner confirmed receipt — hold settled once',
        detail: `Both parties confirmed. ${formatCredits(booking.creditCostHundredths)} released to ${booking.teacherName}.`,
      });
      this.settleHoldToTeacher(booking, 'Mutually confirmed session');
    } else {
      booking.timeline.push({
        id: this.nextId('tl'),
        timestampUtc: this.nowIso(),
        actorName: user.name,
        title: 'Learner confirmed receipt',
        detail: 'Waiting for teacher delivery confirmation to release escrow.',
      });
      this.pushNotification(
        tenant.id,
        booking.teacherId,
        'session_completed',
        `${user.name} confirmed receipt for #${booking.referenceCode}`,
        'Confirm delivery in Booking Details to settle your credits.',
        booking.id
      );
    }

    const copy = { ...booking };
    this.db.processedKeys[idemKey] = copy;
    return copy;
  }

  async reportNoShow(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);

    const idemKey = `reportNoShow:${tenant.id}:${booking.id}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) return this.db.processedKeys[idemKey] as Booking;

    if (booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only the teacher can file a learner no-show claim here.' });
    }
    if (booking.status !== 'Scheduled') {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'No-show claim is only valid for scheduled sessions.' });
    }
    const startPlus15 = new Date(booking.startTimeUtc).getTime() + 15 * 60 * 1000;
    if (this.nowMs() < startPlus15) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Learner no-show can be reported starting 15 minutes after the scheduled start time.',
      });
    }

    const contestDeadlineUtc = new Date(this.nowMs() + 48 * 3600 * 1000).toISOString();
    booking.noShowClaim = {
      claimedByUserId: user.id,
      claimedByName: user.name,
      claimedAtUtc: this.nowIso(),
      contestDeadlineUtc,
      contested: false,
    };
    booking.timeline.push({
      id: this.nextId('tl'),
      timestampUtc: this.nowIso(),
      actorName: user.name,
      title: 'Teacher reported learner no-show',
      detail: 'Learner has 48 hours to contest before credits settle to teacher.',
    });
    this.pushNotification(
      tenant.id,
      booking.learnerId,
      'dispute_update',
      `No-show claim filed on #${booking.referenceCode}`,
      'You have 48 hours to contest this claim from Booking Details.',
      booking.id
    );

    const copy = { ...booking };
    this.db.processedKeys[idemKey] = copy;
    return copy;
  }

  async contestNoShow(
    tenantSlug: string,
    bookingId: string,
    statement: string,
    submissionKey: string
  ): Promise<BookingDetailResponse> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);
    if (booking.learnerId !== user.id || !booking.noShowClaim) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'No active learner no-show claim to contest.' });
    }
    if (statement.trim().length < 10) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Please provide an explanation (at least 10 characters) to contest the no-show claim.',
      });
    }

    booking.noShowClaim.contested = true;
    return this.openDispute(
      tenantSlug,
      bookingId,
      {
        reasonCategory: 'learner_no_show_contested',
        statement: statement.trim(),
      },
      submissionKey
    );
  }

  async openDispute(
    tenantSlug: string,
    bookingId: string,
    payload: { reasonCategory: DisputeCase['reasonCategory']; statement: string; evidenceUrl?: string },
    submissionKey: string
  ): Promise<BookingDetailResponse> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);

    const idemKey = `openDispute:${tenant.id}:${booking.id}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) {
      return this.getBookingDetail(tenantSlug, bookingId);
    }

    if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only participants can open a session dispute.' });
    }
    if (booking.status !== 'Scheduled' && booking.status !== 'Delivered') {
      throw new ApiError({
        status: 409,
        code: 'CONFLICT',
        message: `Cannot open a session dispute in ${booking.status} state.`,
      });
    }
    if (booking.disputeDeadlineUtc && this.nowMs() > new Date(booking.disputeDeadlineUtc).getTime()) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'The 48-hour dispute window has closed. Please contact monitored support.',
      });
    }
    const cleanStatement = payload.statement.trim();
    if (cleanStatement.length < 10 || cleanStatement.length > 1000) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Dispute statement must be between 10 and 1000 characters.',
      });
    }
    if (payload.evidenceUrl && payload.evidenceUrl.trim() && !isValidHttpsUrl(payload.evidenceUrl)) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Optional evidence link must be a valid HTTPS URL.',
      });
    }

    const caseNum = `DISP-${110 + this.db.disputes.length}`;
    const dispute: DisputeCase = {
      id: this.nextId('disp'),
      caseNumber: caseNum,
      tenantId: tenant.id,
      bookingId: booking.id,
      bookingRef: booking.referenceCode,
      skillName: booking.skillName,
      learnerId: booking.learnerId,
      learnerName: booking.learnerName,
      teacherId: booking.teacherId,
      teacherName: booking.teacherName,
      heldHundredths: booking.creditCostHundredths,
      openedByUserId: user.id,
      reasonCategory: payload.reasonCategory,
      openerStatement: cleanStatement,
      openerEvidenceUrl: payload.evidenceUrl?.trim() || undefined,
      responseDeadlineUtc: new Date(this.nowMs() + 48 * 3600 * 1000).toISOString(),
      status: 'Open',
      openedAtUtc: this.nowIso(),
    };

    this.db.disputes.unshift(dispute);
    booking.status = 'Disputed';
    booking.autoReleaseAtUtc = undefined;
    booking.timeline.push({
      id: this.nextId('tl'),
      timestampUtc: this.nowIso(),
      actorName: user.name,
      title: `Session dispute opened (#${caseNum})`,
      detail: `Escrow hold (${formatCredits(booking.creditCostHundredths)}) frozen until moderator decision.`,
    });

    const otherId = booking.learnerId === user.id ? booking.teacherId : booking.learnerId;
    this.pushNotification(
      tenant.id,
      otherId,
      'dispute_update',
      `Dispute #${caseNum} opened on #${booking.referenceCode}`,
      'Credits are frozen in escrow. You have 48 hours to submit your response statement.',
      booking.id
    );

    this.db.processedKeys[idemKey] = dispute;
    return this.getBookingDetail(tenantSlug, bookingId);
  }

  async respondToDispute(
    tenantSlug: string,
    bookingId: string,
    statement: string,
    submissionKey: string
  ): Promise<BookingDetailResponse> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);
    const dispute = this.db.disputes.find((d) => d.bookingId === booking.id && d.tenantId === tenant.id);
    if (!dispute) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Dispute case not found.' });
    if (dispute.openedByUserId === user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only the responding party can attach a reply statement.' });
    }
    const clean = statement.trim();
    if (clean.length < 10 || clean.length > 1000) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Response statement must be between 10 and 1000 characters.',
      });
    }

    const idemKey = `respondDispute:${tenant.id}:${dispute.id}:${submissionKey}`;
    if (!this.db.processedKeys[idemKey]) {
      dispute.responderStatement = clean;
      dispute.responderSubmittedAtUtc = this.nowIso();
      dispute.status = 'Responded';
      booking.timeline.push({
        id: this.nextId('tl'),
        timestampUtc: this.nowIso(),
        actorName: user.name,
        title: `Dispute response submitted (#${dispute.caseNumber})`,
      });
      this.db.processedKeys[idemKey] = true;
    }

    return this.getBookingDetail(tenantSlug, bookingId);
  }

  async sendBookingMessage(tenantSlug: string, bookingId: string, body: string): Promise<BookingMessage[]> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);
    if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only booking participants can message in this thread.' });
    }
    if (this.isBlockedPair(tenant.id, booking.learnerId, booking.teacherId)) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Messaging disabled because one party blocked the other.' });
    }
    const clean = body.trim();
    if (!clean || clean.length > 1000) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Message cannot be empty and must be at most 1000 characters.',
      });
    }

    const msg: BookingMessage = {
      id: this.nextId('msg'),
      tenantId: tenant.id,
      bookingId: booking.id,
      senderId: user.id,
      senderName: user.name,
      body: clean,
      createdAtUtc: this.nowIso(),
    };
    this.db.messages.push(msg);

    const otherId = booking.learnerId === user.id ? booking.teacherId : booking.learnerId;
    this.pushNotification(
      tenant.id,
      otherId,
      'new_message',
      `New message on #${booking.referenceCode}`,
      `${user.name}: ${clean.slice(0, 72)}${clean.length > 72 ? '…' : ''}`,
      booking.id
    );

    return this.db.messages.filter((m) => m.bookingId === booking.id && m.tenantId === tenant.id);
  }

  async submitReview(
    tenantSlug: string,
    bookingId: string,
    payload: { rating: number; comment: string }
  ): Promise<Review> {
    await this.simulateNetwork(true);
    const { user, tenant, booking } = this.getAuthorizedBooking(tenantSlug, bookingId);
    if (booking.learnerId !== user.id && booking.teacherId !== user.id) {
      throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Only booking participants can review.' });
    }
    if (booking.status !== 'Completed') {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Only completed sessions can be rated.' });
    }
    if (payload.rating < 1 || payload.rating > 5) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Rating must be between 1 and 5.' });
    }
    if (payload.comment.trim().length > 500) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Comment cannot exceed 500 characters.' });
    }
    if (this.db.reviews.some((r) => r.bookingId === booking.id && r.authorId === user.id && r.tenantId === tenant.id)) {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'You have already rated this session.' });
    }

    const subjectId = booking.learnerId === user.id ? booking.teacherId : booking.learnerId;
    const rev: Review = {
      id: this.nextId('rev'),
      tenantId: tenant.id,
      bookingId: booking.id,
      authorId: user.id,
      authorName: user.name,
      subjectId,
      rating: payload.rating,
      comment: payload.comment.trim(),
      removedByModeration: false,
      createdAtUtc: this.nowIso(),
    };
    this.db.reviews.unshift(rev);

    // Recalculate subject average
    const subjectReviews = this.db.reviews.filter(
      (r) => r.tenantId === tenant.id && r.subjectId === subjectId && !r.removedByModeration
    );
    const subjProf = this.db.profiles.find((p) => p.tenantId === tenant.id && p.userId === subjectId);
    if (subjProf) {
      subjProf.reviewCount = subjectReviews.length;
      subjProf.ratingAvg =
        subjectReviews.length >= 3
          ? Number((subjectReviews.reduce((acc, r) => acc + r.rating, 0) / subjectReviews.length).toFixed(1))
          : null;
    }

    return rev;
  }

  // ---- Wallet, Notifications, Safety, Support ----

  async getWallet(
    tenantSlug: string,
    params?: { type?: LedgerEntryType | 'all'; page?: number; pageSize?: number }
  ): Promise<WalletPageData> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const wallet = this.getOrCreateWallet(tenant.id, user.id);

    let list = this.db.ledger.filter((t) => t.tenantId === tenant.id && t.userId === user.id);
    if (params?.type && params.type !== 'all') {
      list = list.filter((t) => t.type === params.type);
    }

    const pageSize = params?.pageSize ?? 20;
    const total = list.length;
    const maxPage = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(1, params?.page ?? 1), maxPage);
    const transactions = list.slice((page - 1) * pageSize, page * pageSize);

    return { wallet: { ...wallet }, transactions, total, page, pageSize };
  }

  async getNotifications(tenantSlug: string): Promise<NotificationItem[]> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    return this.db.notifications
      .filter((n) => n.tenantId === tenant.id && n.userId === user.id)
      .map((n) => ({ ...n }));
  }

  async markNotificationRead(tenantSlug: string, notificationId: string): Promise<void> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const item = this.db.notifications.find(
      (n) => n.id === notificationId && n.tenantId === tenant.id && n.userId === user.id
    );
    if (item) item.read = true;
  }

  async markAllNotificationsRead(tenantSlug: string): Promise<void> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    this.db.notifications.forEach((n) => {
      if (n.tenantId === tenant.id && n.userId === user.id) n.read = true;
    });
  }

  async submitSafetyReport(
    tenantSlug: string,
    payload: {
      targetType: ReportTargetType;
      targetId: string;
      targetLabel: string;
      category: string;
      description: string;
    }
  ): Promise<SafetyReport> {
    await this.simulateNetwork(true);
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    const cleanDesc = payload.description.trim();
    if (cleanDesc.length < 10 || cleanDesc.length > 1000) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Report description must be between 10 and 1000 characters.',
      });
    }

    // Merge duplicate reports on the same item by the same member within 24h (FR-SAFE-01)
    const existing = this.db.reports.find(
      (r) =>
        r.tenantId === tenant.id &&
        r.reporterId === user.id &&
        r.targetId === payload.targetId &&
        this.nowMs() - new Date(r.createdAtUtc).getTime() < 24 * 3600 * 1000
    );
    if (existing) {
      existing.description = `${existing.description}\n[Follow-up]: ${cleanDesc}`.slice(0, 1000);
      existing.updatedAtUtc = this.nowIso();
      return { ...existing };
    }

    const rep: SafetyReport = {
      id: this.nextId('rep'),
      referenceNumber: `REP-${400 + this.db.reports.length + 1}`,
      tenantId: tenant.id,
      reporterId: user.id,
      reporterName: user.name,
      targetType: payload.targetType,
      targetId: payload.targetId,
      targetLabel: payload.targetLabel,
      category: payload.category,
      description: cleanDesc,
      status: 'Open',
      createdAtUtc: this.nowIso(),
      updatedAtUtc: this.nowIso(),
    };
    this.db.reports.unshift(rep);
    // Note: general safety reports do NOT freeze escrow credits!
    return { ...rep };
  }

  async getMyReports(tenantSlug: string): Promise<SafetyReport[]> {
    await this.simulateNetwork();
    const { user, tenant } = this.requireTenantContext(tenantSlug);
    return this.db.reports.filter((r) => r.tenantId === tenant.id && r.reporterId === user.id);
  }

  async submitSupportTicket(
    tenantSlug: string,
    payload: { email: string; subject: string; message: string }
  ): Promise<SupportTicket> {
    await this.simulateNetwork(true);
    const { tenant } = this.requireTenantContext(tenantSlug);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim())) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Valid contact email required.' });
    }
    if (payload.message.trim().length < 10) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Please describe your request (min 10 chars).' });
    }
    const ticket: SupportTicket = {
      id: this.nextId('sup'),
      tenantId: tenant.id,
      referenceNumber: `SUP-${100 + this.db.supportTickets.length + 1}`,
      email: payload.email.trim(),
      subject: payload.subject.trim() || 'General inquiry',
      message: payload.message.trim(),
      status: 'Open',
      createdAtUtc: this.nowIso(),
    };
    this.db.supportTickets.unshift(ticket);
    return ticket;
  }

  // ---- Tenant Admin ----

  async getAdminDashboard(tenantSlug: string): Promise<AdminDashboardData> {
    await this.simulateNetwork();
    const { tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const tenantMemberships = this.db.memberships.filter((m) => m.tenantId === tenant.id);
    const tenantBookings = this.db.bookings.filter((b) => b.tenantId === tenant.id);
    const tenantWallets = this.db.wallets.filter((w) => w.tenantId === tenant.id);
    const tenantDisputes = this.db.disputes.filter((d) => d.tenantId === tenant.id && d.status !== 'Resolved');
    const tenantReports = this.db.reports.filter((r) => r.tenantId === tenant.id && r.status === 'Open');

    const bookingsByStatus: Record<BookingStatus, number> = {
      Requested: 0,
      Scheduled: 0,
      Delivered: 0,
      Completed: 0,
      Declined: 0,
      Expired: 0,
      Cancelled: 0,
      Disputed: 0,
      Resolved: 0,
    };
    tenantBookings.forEach((b) => {
      bookingsByStatus[b.status] += 1;
    });

    const completedHoursThisWeek =
      tenantBookings
        .filter((b) => b.status === 'Completed')
        .reduce((acc, b) => acc + b.durationMinutes, 0) / 60;

    const creditsInCirculationHundredths = tenantWallets.reduce(
      (acc, w) => acc + w.availableHundredths + w.heldHundredths,
      0
    );
    const creditsHeldHundredths = tenantWallets.reduce((acc, w) => acc + w.heldHundredths, 0);

    // Reconciliation check per wallet
    let mismatchCount = 0;
    for (const w of tenantWallets) {
      const txList = this.db.ledger.filter((l) => l.tenantId === tenant.id && l.userId === w.userId);
      const sumAvail = txList.reduce((a, t) => a + t.availableDeltaHundredths, 0);
      const sumHeld = txList.reduce((a, t) => a + t.heldDeltaHundredths, 0);
      if (sumAvail !== w.availableHundredths || sumHeld !== w.heldHundredths) {
        mismatchCount += 1;
      }
    }

    const overdueDisputesCount = tenantDisputes.filter(
      (d) => this.nowMs() - new Date(d.openedAtUtc).getTime() > 48 * 3600 * 1000
    ).length;

    const alerts: AdminDashboardData['alerts'] = [];
    if (overdueDisputesCount > 0) {
      alerts.push({
        id: 'al-sla',
        severity: 'error',
        message: `${overdueDisputesCount} open dispute(s) older than 2 business days — SLA attention needed.`,
      });
    } else if (tenantDisputes.length > 0) {
      alerts.push({
        id: 'al-disp',
        severity: 'warning',
        message: `${tenantDisputes.length} open dispute case(s) awaiting moderator resolution.`,
      });
    }
    if (tenantReports.length > 0) {
      alerts.push({
        id: 'al-rep',
        severity: 'info',
        message: `${tenantReports.length} open safety report(s) in moderation queue.`,
      });
    }

    return {
      tenant: { ...tenant },
      totalMembers: tenantMemberships.length,
      verifiedMembers: tenantMemberships.length,
      activeMembers: tenantMemberships.filter((m) => m.status === 'active').length,
      suspendedMembers: tenantMemberships.filter((m) => m.status === 'suspended').length,
      bookingsByStatus,
      completedHoursThisWeek,
      creditsInCirculationHundredths,
      creditsHeldHundredths,
      openDisputesCount: tenantDisputes.length,
      overdueDisputesCount,
      openReportsCount: tenantReports.length,
      reconciliationMismatchCount: mismatchCount,
      alerts,
    };
  }

  async getAdminUsers(tenantSlug: string, search?: string): Promise<AdminMemberRecord[]> {
    await this.simulateNetwork();
    const { tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const q = (search ?? '').trim().toLowerCase();

    return this.db.memberships
      .filter((m) => m.tenantId === tenant.id)
      .map((m) => {
        const u = this.db.users.find((x) => x.id === m.userId)!;
        const p = this.db.profiles.find((x) => x.tenantId === tenant.id && x.userId === m.userId);
        const w = this.getOrCreateWallet(tenant.id, m.userId);
        return {
          userId: m.userId,
          name: u.name,
          email: u.email,
          role: m.role,
          status: m.status,
          suspensionReason: m.suspensionReason,
          availableHundredths: w.availableHundredths,
          heldHundredths: w.heldHundredths,
          completedSessionsCount: p?.completedSessionsCount ?? 0,
          strikesLast90Days: p?.strikesLast90Days ?? 0,
          joinedAtUtc: m.joinedAtUtc,
        };
      })
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q));
  }

  async updateAdminUserStatus(
    tenantSlug: string,
    userId: string,
    status: 'active' | 'suspended',
    reason: string
  ): Promise<AdminMemberRecord> {
    await this.simulateNetwork(true);
    const { user: admin, tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    if (reason.trim().length < 5) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'A written reason (min 5 characters) is required for suspension or reactivation.',
      });
    }
    const target = this.db.memberships.find((m) => m.tenantId === tenant.id && m.userId === userId);
    if (!target) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Member not found in this tenant.' });

    const prev = target.status;
    target.status = status;
    target.authVersion += 1;
    target.suspensionReason = status === 'suspended' ? reason.trim() : undefined;

    // Auto-cancel pending requests addressed to suspended teacher and release holds
    if (status === 'suspended') {
      for (const bk of this.db.bookings) {
        if (bk.tenantId === tenant.id && bk.teacherId === userId && bk.status === 'Requested') {
          bk.status = 'Cancelled';
          bk.outcomeCode = 'teacher_cancel';
          bk.timeline.push({
            id: this.nextId('tl'),
            timestampUtc: this.nowIso(),
            actorName: 'System',
            title: 'Auto-cancelled (teacher membership suspended)',
          });
          this.applyWalletDelta(
            tenant.id,
            bk.learnerId,
            'refund',
            bk.creditCostHundredths,
            bk.creditCostHundredths,
            -bk.creditCostHundredths,
            bk,
            `Hold released (teacher suspended) · #${bk.referenceCode}`
          );
        }
      }
    }

    this.writeAudit({
      tenantId: tenant.id,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: status === 'suspended' ? 'MEMBER_SUSPENDED' : 'MEMBER_REACTIVATED',
      objectType: 'Membership',
      objectId: userId,
      beforeValue: prev,
      afterValue: status,
      reason: reason.trim(),
    });

    const list = await this.getAdminUsers(tenantSlug);
    return list.find((x) => x.userId === userId)!;
  }

  async getAdminSkills(tenantSlug: string): Promise<{ categories: SkillCategory[]; skills: SkillItem[] }> {
    await this.simulateNetwork();
    const { tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const categories = this.db.categories.filter((c) => c.tenantId === tenant.id);
    const skills = this.db.skills
      .filter((s) => s.tenantId === tenant.id)
      .map((s) => ({
        ...s,
        teacherCount: this.db.profiles.filter(
          (p) => p.tenantId === tenant.id && p.offeredSkills.some((o) => o.skillId === s.id)
        ).length,
      }));
    return { categories, skills };
  }

  async createAdminCategory(tenantSlug: string, name: string): Promise<SkillCategory> {
    await this.simulateNetwork(true);
    const { user: admin, tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const clean = name.trim();
    if (clean.length < 2) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Category name is too short.' });
    }
    if (this.db.categories.some((c) => c.tenantId === tenant.id && c.name.toLowerCase() === clean.toLowerCase())) {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'A category with that name already exists.' });
    }
    const cat: SkillCategory = { id: this.nextId('cat'), tenantId: tenant.id, name: clean, active: true };
    this.db.categories.push(cat);
    this.writeAudit({
      tenantId: tenant.id,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: 'CATEGORY_CREATED',
      objectType: 'Category',
      objectId: cat.id,
      afterValue: clean,
    });
    return cat;
  }

  async createAdminSkill(tenantSlug: string, categoryId: string, name: string): Promise<SkillItem> {
    await this.simulateNetwork(true);
    const { user: admin, tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const clean = name.trim();
    const cat = this.db.categories.find((c) => c.id === categoryId && c.tenantId === tenant.id);
    if (!cat) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Category not found.' });
    if (clean.length < 2) throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Skill name too short.' });
    if (this.db.skills.some((s) => s.tenantId === tenant.id && s.name.toLowerCase() === clean.toLowerCase())) {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'Duplicate skill name rejected.' });
    }
    const sk: SkillItem = {
      id: this.nextId('sk'),
      tenantId: tenant.id,
      categoryId: cat.id,
      categoryName: cat.name,
      name: clean,
      active: true,
      teacherCount: 0,
    };
    this.db.skills.push(sk);
    this.writeAudit({
      tenantId: tenant.id,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: 'SKILL_CREATED',
      objectType: 'Skill',
      objectId: sk.id,
      afterValue: `${clean} (${cat.name})`,
    });
    return sk;
  }

  async renameAdminSkill(tenantSlug: string, skillId: string, newName: string): Promise<SkillItem> {
    await this.simulateNetwork(true);
    const { user: admin, tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const clean = newName.trim();
    const sk = this.db.skills.find((s) => s.id === skillId && s.tenantId === tenant.id);
    if (!sk) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Skill not found.' });
    if (clean.length < 2) throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Invalid skill name.' });
    if (
      this.db.skills.some(
        (s) => s.tenantId === tenant.id && s.id !== skillId && s.name.toLowerCase() === clean.toLowerCase()
      )
    ) {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'Duplicate skill name rejected.' });
    }
    const prev = sk.name;
    sk.name = clean;
    this.db.profiles.forEach((p) => {
      if (p.tenantId !== tenant.id) return;
      p.offeredSkills.forEach((o) => {
        if (o.skillId === sk.id) o.skillName = clean;
      });
      p.wantedSkills.forEach((w) => {
        if (w.skillId === sk.id) w.skillName = clean;
      });
    });
    this.writeAudit({
      tenantId: tenant.id,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: 'SKILL_RENAMED',
      objectType: 'Skill',
      objectId: sk.id,
      beforeValue: prev,
      afterValue: clean,
    });
    return { ...sk };
  }

  async toggleAdminSkill(tenantSlug: string, skillId: string, active: boolean): Promise<SkillItem> {
    await this.simulateNetwork(true);
    const { user: admin, tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const sk = this.db.skills.find((s) => s.id === skillId && s.tenantId === tenant.id);
    if (!sk) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Skill not found.' });
    sk.active = active;
    this.writeAudit({
      tenantId: tenant.id,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: active ? 'SKILL_ACTIVATED' : 'SKILL_DEACTIVATED',
      objectType: 'Skill',
      objectId: sk.id,
      afterValue: String(active),
    });
    return { ...sk };
  }

  async getAdminBookings(
    tenantSlug: string,
    filters?: { status?: BookingStatus | 'all'; search?: string }
  ): Promise<Booking[]> {
    await this.simulateNetwork();
    const { tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const q = (filters?.search ?? '').trim().toLowerCase();
    return this.db.bookings
      .filter((b) => b.tenantId === tenant.id)
      .filter((b) => !filters?.status || filters.status === 'all' || b.status === filters.status)
      .filter(
        (b) =>
          !q ||
          b.referenceCode.toLowerCase().includes(q) ||
          b.learnerName.toLowerCase().includes(q) ||
          b.teacherName.toLowerCase().includes(q) ||
          b.skillName.toLowerCase().includes(q)
      );
  }

  async getAdminTransactions(
    tenantSlug: string,
    filters?: { type?: LedgerEntryType | 'all'; search?: string }
  ): Promise<LedgerTransaction[]> {
    await this.simulateNetwork();
    const { tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    const q = (filters?.search ?? '').trim().toLowerCase();
    return this.db.ledger
      .filter((t) => t.tenantId === tenant.id)
      .filter((t) => !filters?.type || filters.type === 'all' || t.type === filters.type)
      .filter((t) => {
        if (!q) return true;
        const u = this.db.users.find((usr) => usr.id === t.userId);
        return (
          t.description.toLowerCase().includes(q) ||
          (t.bookingRef?.toLowerCase().includes(q) ?? false) ||
          (u?.name.toLowerCase().includes(q) ?? false)
        );
      });
  }

  async getAdminDisputes(tenantSlug: string): Promise<DisputeCase[]> {
    await this.simulateNetwork();
    const { tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    return this.db.disputes
      .filter((d) => d.tenantId === tenant.id)
      .sort((a, b) => new Date(a.openedAtUtc).getTime() - new Date(b.openedAtUtc).getTime());
  }

  async resolveAdminDispute(
    tenantSlug: string,
    disputeId: string,
    resolution: DisputeResolution,
    reason: string,
    submissionKey: string
  ): Promise<DisputeCase> {
    await this.simulateNetwork(true);
    const { user: admin, tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');

    const idemKey = `resolveDispute:${tenant.id}:${disputeId}:${submissionKey}`;
    if (this.db.processedKeys[idemKey]) return this.db.processedKeys[idemKey] as DisputeCase;

    const dispute = this.db.disputes.find((d) => d.id === disputeId && d.tenantId === tenant.id);
    if (!dispute) {
      throw new ApiError({
        status: 403,
        code: 'TENANT_ISOLATION_DENIED',
        message: `Dispute not found within ${tenant.name}.`,
      });
    }
    if (dispute.status === 'Resolved') {
      throw new ApiError({
        status: 409,
        code: 'CONFLICT',
        message: 'This dispute has already been resolved and cannot be changed.',
      });
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 10) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'A written audit reason (at least 10 characters) is required to resolve a dispute.',
      });
    }

    const booking = this.db.bookings.find((b) => b.id === dispute.bookingId && b.tenantId === tenant.id)!;
    const held = booking.creditCostHundredths;

    if (resolution === 'refund_learner') {
      this.applyWalletDelta(
        tenant.id,
        booking.learnerId,
        'refund',
        held,
        held,
        -held,
        booking,
        `Dispute #${dispute.caseNumber} resolved: refunded to learner`
      );
      booking.outcomeCode = 'dispute_refund';
    } else if (resolution === 'release_to_teacher') {
      this.applyWalletDelta(
        tenant.id,
        booking.learnerId,
        'spend',
        held,
        0,
        -held,
        booking,
        `Dispute #${dispute.caseNumber} resolved: released to teacher`
      );
      this.applyWalletDelta(
        tenant.id,
        booking.teacherId,
        'earn',
        held,
        held,
        0,
        booking,
        `Dispute #${dispute.caseNumber} resolved: awarded to teacher`
      );
      booking.outcomeCode = 'dispute_release';
    } else {
      const teacherPart = Math.floor(held / 2);
      const learnerPart = held - teacherPart;
      this.applyWalletDelta(
        tenant.id,
        booking.learnerId,
        'refund',
        learnerPart,
        learnerPart,
        -learnerPart,
        booking,
        `Dispute #${dispute.caseNumber} resolved: 50% split refund`
      );
      this.applyWalletDelta(
        tenant.id,
        booking.learnerId,
        'spend',
        teacherPart,
        0,
        -teacherPart,
        booking,
        `Dispute #${dispute.caseNumber} resolved: 50% split released`
      );
      this.applyWalletDelta(
        tenant.id,
        booking.teacherId,
        'earn',
        teacherPart,
        teacherPart,
        0,
        booking,
        `Dispute #${dispute.caseNumber} resolved: 50% split awarded`
      );
      booking.outcomeCode = 'dispute_split';
    }

    booking.status = 'Resolved';
    booking.timeline.push({
      id: this.nextId('tl'),
      timestampUtc: this.nowIso(),
      actorName: `${admin.name} (Admin)`,
      title: `Dispute #${dispute.caseNumber} resolved (${resolution.replace(/_/g, ' ')})`,
      detail: `Reason: ${cleanReason}`,
    });

    dispute.status = 'Resolved';
    dispute.resolution = resolution;
    dispute.resolutionReason = cleanReason;
    dispute.resolvedByName = admin.name;
    dispute.resolvedAtUtc = this.nowIso();

    this.writeAudit({
      tenantId: tenant.id,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: 'DISPUTE_RESOLVED',
      objectType: 'Dispute',
      objectId: dispute.caseNumber,
      beforeValue: 'Held',
      afterValue: `${resolution} (${formatCredits(held)})`,
      reason: cleanReason,
    });

    this.pushNotification(
      tenant.id,
      booking.learnerId,
      'dispute_update',
      `Dispute #${dispute.caseNumber} resolved`,
      `Decision: ${resolution.replace(/_/g, ' ')}. Reason: ${cleanReason}`,
      booking.id
    );
    this.pushNotification(
      tenant.id,
      booking.teacherId,
      'dispute_update',
      `Dispute #${dispute.caseNumber} resolved`,
      `Decision: ${resolution.replace(/_/g, ' ')}. Reason: ${cleanReason}`,
      booking.id
    );

    const copy = { ...dispute };
    this.db.processedKeys[idemKey] = copy;
    return copy;
  }

  async getAdminReports(tenantSlug: string): Promise<SafetyReport[]> {
    await this.simulateNetwork();
    const { tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    return this.db.reports
      .filter((r) => r.tenantId === tenant.id)
      .sort((a, b) => new Date(a.createdAtUtc).getTime() - new Date(b.createdAtUtc).getTime());
  }

  async actionAdminReport(
    tenantSlug: string,
    reportId: string,
    action: 'dismiss' | 'warn' | 'remove_review' | 'suspend_user',
    note: string
  ): Promise<SafetyReport> {
    await this.simulateNetwork(true);
    const { user: admin, tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    if (note.trim().length < 5) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'A moderation note (min 5 characters) is required.',
      });
    }
    const rep = this.db.reports.find((r) => r.id === reportId && r.tenantId === tenant.id);
    if (!rep) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Report not found.' });

    rep.status = action === 'dismiss' ? 'Dismissed' : 'Actioned';
    rep.moderationAction = action;
    rep.moderationNote = note.trim();
    rep.updatedAtUtc = this.nowIso();

    if (action === 'remove_review' && rep.targetType === 'review') {
      const rev = this.db.reviews.find((r) => r.id === rep.targetId && r.tenantId === tenant.id);
      if (rev) rev.removedByModeration = true;
    }
    if (action === 'suspend_user' && rep.targetType === 'user') {
      const m = this.db.memberships.find((mem) => mem.tenantId === tenant.id && mem.userId === rep.targetId);
      if (m) {
        m.status = 'suspended';
        m.suspensionReason = note.trim();
      }
    }

    this.writeAudit({
      tenantId: tenant.id,
      scope: 'tenant',
      actorId: admin.id,
      actorName: admin.name,
      action: `REPORT_${action.toUpperCase()}`,
      objectType: 'SafetyReport',
      objectId: rep.referenceNumber,
      afterValue: rep.status,
      reason: note.trim(),
    });

    return { ...rep };
  }

  async getAdminAuditLog(tenantSlug: string): Promise<AuditLogEntry[]> {
    await this.simulateNetwork();
    const { tenant } = this.requireTenantContext(tenantSlug, 'tenant_admin');
    return this.db.auditLogs.filter((a) => a.scope === 'tenant' && a.tenantId === tenant.id);
  }

  // ---- Platform Operations ----

  async getOpsOverview(): Promise<PlatformHealthSummary> {
    await this.simulateNetwork();
    this.requirePlatformOperator();

    const tenants = this.db.tenants.map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      region: t.region,
      timezone: t.timezone,
      status: t.status,
      memberCount: this.db.memberships.filter((m) => m.tenantId === t.id).length,
      activeBookingsCount: this.db.bookings.filter(
        (b) => b.tenantId === t.id && (b.status === 'Requested' || b.status === 'Scheduled' || b.status === 'Delivered')
      ).length,
      openDisputesCount: this.db.disputes.filter((d) => d.tenantId === t.id && d.status !== 'Resolved').length,
      createdAtUtc: t.createdAtUtc,
    }));

    return {
      apiStatus: 'healthy',
      workerLastRunUtc: new Date(this.nowMs() - 4 * 60 * 1000).toISOString(),
      outboxQueueDepth: 0,
      emailFailureCount24h: 0,
      reconciliationMismatchCount: 0,
      http5xxCount24h: 0,
      tenants,
      platformAuditLog: this.db.auditLogs.filter((a) => a.scope === 'platform'),
    };
  }

  async provisionTenant(payload: {
    name: string;
    slug: string;
    region: string;
    timezone: string;
  }): Promise<TenantConfig> {
    await this.simulateNetwork(true);
    const op = this.requirePlatformOperator();
    const cleanSlug = payload.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (cleanSlug.length < 3 || payload.name.trim().length < 3) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Tenant name and slug must be at least 3 characters.',
      });
    }
    if (this.db.tenants.some((t) => t.slug === cleanSlug)) {
      throw new ApiError({ status: 409, code: 'CONFLICT', message: 'Tenant slug already exists.' });
    }
    const t: TenantConfig = {
      id: this.nextId('tenant'),
      slug: cleanSlug,
      name: payload.name.trim(),
      region: payload.region.trim() || 'India',
      timezone: payload.timezone || 'Asia/Kolkata',
      status: 'active',
      signupBonusHundredths: 200,
      expiryHours: 48,
      cancellationWindowHours: 24,
      minDurationMinutes: 30,
      maxDurationMinutes: 120,
      createdAtUtc: this.nowIso(),
    };
    this.db.tenants.push(t);
    this.writeAudit({
      scope: 'platform',
      actorId: op.id,
      actorName: op.name,
      action: 'TENANT_PROVISIONED',
      objectType: 'Tenant',
      objectId: t.slug,
      afterValue: 'active',
      reason: `Provisioned ${t.name} (${t.region})`,
    });
    return t;
  }

  async updateTenantStatus(slug: string, status: TenantStatus, reason: string): Promise<TenantConfig> {
    await this.simulateNetwork(true);
    const op = this.requirePlatformOperator();
    if (reason.trim().length < 5) {
      throw new ApiError({ status: 422, code: 'VALIDATION_ERROR', message: 'Operational reason required (min 5 chars).' });
    }
    const t = this.db.tenants.find((x) => x.slug === slug);
    if (!t) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Tenant not found.' });
    const prev = t.status;
    t.status = status;
    this.writeAudit({
      scope: 'platform',
      actorId: op.id,
      actorName: op.name,
      action: 'TENANT_STATUS_CHANGED',
      objectType: 'Tenant',
      objectId: t.slug,
      beforeValue: prev,
      afterValue: status,
      reason: reason.trim(),
    });
    return { ...t };
  }

  async requestElevatedAccess(tenantSlug: string, reason: string): Promise<ElevatedAccessGrant> {
    await this.simulateNetwork(true);
    const op = this.requirePlatformOperator();
    if (reason.trim().length < 10) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Support elevation requires an explicit incident/ticket reason (min 10 characters).',
      });
    }
    const tenant = this.db.tenants.find((t) => t.slug === tenantSlug);
    if (!tenant) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Target tenant not found.' });

    const grant: ElevatedAccessGrant = {
      id: this.nextId('grant'),
      operatorId: op.id,
      operatorName: op.name,
      tenantSlug: tenant.slug,
      reason: reason.trim(),
      grantedAtUtc: this.nowIso(),
      expiresAtUtc: new Date(this.nowMs() + 30 * 60 * 1000).toISOString(),
    };
    this.elevatedGrants.push(grant);

    this.writeAudit({
      scope: 'platform',
      actorId: op.id,
      actorName: op.name,
      action: 'SUPPORT_ELEVATION_GRANTED',
      objectType: 'Tenant',
      objectId: tenant.slug,
      afterValue: `Expires in 30m (${grant.id})`,
      reason: reason.trim(),
    });

    return grant;
  }

  async getElevatedBookingDetail(
    grantId: string,
    tenantSlug: string,
    bookingId: string
  ): Promise<BookingDetailResponse> {
    await this.simulateNetwork();
    const op = this.requirePlatformOperator();
    const grant = this.elevatedGrants.find(
      (g) =>
        g.id === grantId &&
        g.operatorId === op.id &&
        g.tenantSlug === tenantSlug &&
        new Date(g.expiresAtUtc).getTime() > this.nowMs()
    );
    if (!grant) {
      throw new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Valid, unexpired support elevation grant required to inspect private tenant records.',
      });
    }
    const tenant = this.db.tenants.find((t) => t.slug === tenantSlug);
    const bk = this.db.bookings.find((b) => (b.id === bookingId || b.referenceCode === bookingId) && b.tenantId === tenant?.id);
    if (!tenant || !bk) {
      throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Booking not found in target tenant.' });
    }
    const dispute = this.db.disputes.find((d) => d.bookingId === bk.id) ?? null;
    const messages = this.db.messages.filter((m) => m.bookingId === bk.id);

    this.writeAudit({
      scope: 'platform',
      actorId: op.id,
      actorName: op.name,
      action: 'ELEVATED_RECORD_INSPECTED',
      objectType: 'Booking',
      objectId: `${tenant.slug}/${bk.referenceCode}`,
      reason: grant.reason,
    });

    return {
      booking: { ...bk },
      messages,
      dispute,
      reviews: [],
      canReview: false,
      viewerRole: 'admin',
      partnerProfile: {
        userId: bk.teacherId,
        name: bk.teacherName,
        timezone: tenant.timezone,
        reliabilityLabel: 'Verified',
      },
    };
  }
}
