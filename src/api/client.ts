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
  DurationMinutes,
  ElevatedAccessGrant,
  LedgerEntryType,
  LedgerTransaction,
  MemberDashboardData,
  MemberProfile,
  NetworkSimMode,
  NotificationItem,
  OfferedSkill,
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
  TenantStatus,
  WalletSummary,
  WantedSkill,
  WeeklyAvailabilitySlot,
} from '../types/domain';
import { API_ENDPOINTS } from './endpoints';

export interface ExploreQuery {
  q?: string;
  category?: string;
  level?: SkillLevel | '';
  day?: WeeklyAvailabilitySlot['dayOfWeek'] | '';
  language?: string;
  sort?: 'rating' | 'sessions' | 'recent';
  page?: number;
  pageSize?: number;
}

export interface ExploreResult {
  items: PublicTeacherSummary[];
  total: number;
  page: number;
  pageSize: number;
  categories: Array<{ id: string; name: string; activeSkillCount: number; teacherCount: number }>;
  skills: SkillItem[];
}

export interface BookingDetailResponse {
  booking: Booking;
  messages: BookingMessage[];
  dispute: DisputeCase | null;
  reviews: Review[];
  canReview: boolean;
  viewerRole: 'learner' | 'teacher' | 'admin';
  partnerProfile: {
    userId: string;
    name: string;
    timezone: string;
    avatarUrl?: string;
    reliabilityLabel: string;
  };
}

export interface WalletPageData {
  wallet: WalletSummary;
  transactions: LedgerTransaction[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RegisterPayload {
  tenantSlug: string;
  name: string;
  email: string;
  password: string;
  ageConfirmed: boolean;
  termsAccepted: boolean;
}

export interface CreateBookingPayload {
  teacherId: string;
  skillId: string;
  startTimeUtc: string;
  durationMinutes: DurationMinutes;
  message?: string;
  submissionKey: string;
}

export interface TimeBankApiClient {
  readonly mode: 'mock' | 'real';

  // Auth & Public
  getPublicTenants(): Promise<TenantConfig[]>;
  getPublicExplore(tenantSlug: string, query: ExploreQuery): Promise<ExploreResult>;
  getPublicTeacher(tenantSlug: string, userId: string): Promise<MemberProfile>;
  getSession(): Promise<SessionState>;
  login(email: string, password: string, tenantSlug?: string): Promise<SessionState>;
  register(payload: RegisterPayload): Promise<{ message: string; directSignIn?: boolean; simulatedEmail?: SimulatedEmailPreview }>;
  verifyEmail(token: string): Promise<{ message: string; bonusGranted: boolean; tenantName: string }>;
  resendVerification(email: string): Promise<{ message: string; simulatedEmail?: SimulatedEmailPreview }>;
  forgotPassword(email: string): Promise<{ message: string; simulatedEmail?: SimulatedEmailPreview }>;
  resetPassword(token: string, newPassword: string): Promise<{ message: string }>;
  logout(): Promise<void>;

  // Tenant Switching
  switchTenant(tenantSlug: string): Promise<SessionState>;

  // Member Exchange
  getMemberDashboard(tenantSlug: string): Promise<MemberDashboardData>;
  exploreTeachers(tenantSlug: string, query: ExploreQuery): Promise<ExploreResult>;
  getTeacherProfile(tenantSlug: string, userId: string): Promise<{ profile: MemberProfile; reviews: Review[] }>;
  getMyProfile(tenantSlug: string): Promise<MemberProfile>;
  updateMyProfile(
    tenantSlug: string,
    updates: Partial<Pick<MemberProfile, 'name' | 'bio' | 'city' | 'timezone' | 'languages' | 'avatarUrl'>>
  ): Promise<MemberProfile>;
  addOfferedSkill(
    tenantSlug: string,
    payload: { skillId: string; level: SkillLevel; description: string; experienceNote: string }
  ): Promise<MemberProfile>;
  removeOfferedSkill(tenantSlug: string, offeredSkillId: string): Promise<MemberProfile>;
  addWantedSkill(tenantSlug: string, skillId: string): Promise<MemberProfile>;
  removeWantedSkill(tenantSlug: string, wantedSkillId: string): Promise<MemberProfile>;
  addAvailabilitySlot(
    tenantSlug: string,
    slot: Omit<WeeklyAvailabilitySlot, 'id'>
  ): Promise<MemberProfile>;
  removeAvailabilitySlot(tenantSlug: string, slotId: string): Promise<MemberProfile>;
  toggleBlockMember(tenantSlug: string, targetUserId: string, block: boolean): Promise<void>;
  getBlockedMembers(tenantSlug: string): Promise<Array<{ userId: string; name: string }>>;

  // Bookings & Fulfillment
  getBookings(
    tenantSlug: string,
    params?: { role?: 'learner' | 'teacher' | 'all'; tab?: 'pending' | 'upcoming' | 'past' | 'cancelled' }
  ): Promise<Booking[]>;
  getBookingDetail(tenantSlug: string, bookingId: string): Promise<BookingDetailResponse>;
  createBooking(tenantSlug: string, payload: CreateBookingPayload): Promise<{ booking: Booking; wallet: WalletSummary }>;
  acceptBooking(
    tenantSlug: string,
    bookingId: string,
    meetingLink: string,
    submissionKey: string
  ): Promise<Booking>;
  declineBooking(
    tenantSlug: string,
    bookingId: string,
    reason: string,
    submissionKey: string
  ): Promise<Booking>;
  withdrawBooking(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking>;
  cancelBooking(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking>;
  updateMeetingLink(tenantSlug: string, bookingId: string, meetingLink: string): Promise<Booking>;
  confirmDelivery(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking>;
  confirmReceipt(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking>;
  reportNoShow(tenantSlug: string, bookingId: string, submissionKey: string): Promise<Booking>;
  contestNoShow(
    tenantSlug: string,
    bookingId: string,
    statement: string,
    submissionKey: string
  ): Promise<BookingDetailResponse>;
  openDispute(
    tenantSlug: string,
    bookingId: string,
    payload: { reasonCategory: DisputeCase['reasonCategory']; statement: string; evidenceUrl?: string },
    submissionKey: string
  ): Promise<BookingDetailResponse>;
  respondToDispute(
    tenantSlug: string,
    bookingId: string,
    statement: string,
    submissionKey: string
  ): Promise<BookingDetailResponse>;
  sendBookingMessage(tenantSlug: string, bookingId: string, body: string): Promise<BookingMessage[]>;
  submitReview(
    tenantSlug: string,
    bookingId: string,
    payload: { rating: number; comment: string }
  ): Promise<Review>;

  // Wallet, Notifications, Safety, Support
  getWallet(
    tenantSlug: string,
    params?: { type?: LedgerEntryType | 'all'; page?: number; pageSize?: number }
  ): Promise<WalletPageData>;
  getNotifications(tenantSlug: string): Promise<NotificationItem[]>;
  markNotificationRead(tenantSlug: string, notificationId: string): Promise<void>;
  markAllNotificationsRead(tenantSlug: string): Promise<void>;
  submitSafetyReport(
    tenantSlug: string,
    payload: {
      targetType: ReportTargetType;
      targetId: string;
      targetLabel: string;
      category: string;
      description: string;
    }
  ): Promise<SafetyReport>;
  getMyReports(tenantSlug: string): Promise<SafetyReport[]>;
  submitSupportTicket(
    tenantSlug: string,
    payload: { email: string; subject: string; message: string }
  ): Promise<SupportTicket>;

  // Tenant Admin
  getAdminDashboard(tenantSlug: string): Promise<AdminDashboardData>;
  getAdminUsers(tenantSlug: string, search?: string): Promise<AdminMemberRecord[]>;
  updateAdminUserStatus(
    tenantSlug: string,
    userId: string,
    status: 'active' | 'suspended',
    reason: string
  ): Promise<AdminMemberRecord>;
  getAdminSkills(
    tenantSlug: string
  ): Promise<{ categories: SkillCategory[]; skills: SkillItem[] }>;
  createAdminCategory(tenantSlug: string, name: string): Promise<SkillCategory>;
  createAdminSkill(tenantSlug: string, categoryId: string, name: string): Promise<SkillItem>;
  renameAdminSkill(tenantSlug: string, skillId: string, newName: string): Promise<SkillItem>;
  toggleAdminSkill(tenantSlug: string, skillId: string, active: boolean): Promise<SkillItem>;
  getAdminBookings(
    tenantSlug: string,
    filters?: { status?: BookingStatus | 'all'; search?: string }
  ): Promise<Booking[]>;
  getAdminTransactions(
    tenantSlug: string,
    filters?: { type?: LedgerEntryType | 'all'; search?: string }
  ): Promise<LedgerTransaction[]>;
  getAdminDisputes(tenantSlug: string): Promise<DisputeCase[]>;
  resolveAdminDispute(
    tenantSlug: string,
    disputeId: string,
    resolution: DisputeResolution,
    reason: string,
    submissionKey: string
  ): Promise<DisputeCase>;
  getAdminReports(tenantSlug: string): Promise<SafetyReport[]>;
  actionAdminReport(
    tenantSlug: string,
    reportId: string,
    action: 'dismiss' | 'warn' | 'remove_review' | 'suspend_user',
    note: string
  ): Promise<SafetyReport>;
  getAdminAuditLog(tenantSlug: string): Promise<AuditLogEntry[]>;

  // Platform Operations
  getOpsOverview(): Promise<PlatformHealthSummary>;
  provisionTenant(payload: {
    name: string;
    slug: string;
    region: string;
    timezone: string;
  }): Promise<TenantConfig>;
  updateTenantStatus(slug: string, status: TenantStatus, reason: string): Promise<TenantConfig>;
  requestElevatedAccess(tenantSlug: string, reason: string): Promise<ElevatedAccessGrant>;
  getElevatedBookingDetail(
    grantId: string,
    tenantSlug: string,
    bookingId: string
  ): Promise<BookingDetailResponse>;

  // Demo helpers (no-op in real HTTP mode)
  demoSwitchPersona?(email: string, preferredTenantSlug?: string): Promise<SessionState>;
  demoReset?(): Promise<SessionState>;
  demoSetNetworkMode?(mode: NetworkSimMode): void;
  demoGetNetworkMode?(): NetworkSimMode;
  demoRunScheduledSweep?(): Promise<{ expiredCount: number; autoReleasedCount: number }>;
  demoGetSimulatedEmails?(): SimulatedEmailPreview[];
  demoExpireSession?(): void;
}

/**
 * Same-origin HTTP client with server-managed session cookies and CSRF token header on writes.
 */
export class HttpApiAdapter implements TimeBankApiClient {
  readonly mode = 'real' as const;
  private csrfToken: string | null = null;

  private async ensureCsrf(): Promise<string> {
    if (this.csrfToken) return this.csrfToken;
    const res = await fetch(API_ENDPOINTS.auth.csrf, {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) {
      throw new ApiError({
        status: res.status,
        code: 'UNAUTHORIZED',
        message: 'Unable to obtain CSRF protection token from server.',
      });
    }
    const data = (await res.json()) as { csrfToken: string };
    this.csrfToken = data.csrfToken;
    return this.csrfToken;
  }

  private async request<T>(
    url: string,
    options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {}
  ): Promise<T> {
    const method = options.method ?? 'GET';
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRF-Token'] = await this.ensureCsrf();
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        credentials: 'include',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch {
      throw new ApiError({
        status: 0,
        code: 'OFFLINE',
        message: 'Could not reach the TimeBank server. Check your connection and retry.',
      });
    }

    if (!response.ok) {
      let errBody: Partial<{ code: ApiError['code']; message: string; details: Record<string, string> }> = {};
      try {
        errBody = (await response.json()) as typeof errBody;
      } catch {
        // non-json error
      }
      if (response.status === 401) {
        this.csrfToken = null;
      }
      throw new ApiError({
        status: response.status,
        code:
          errBody.code ??
          (response.status === 401
            ? 'SESSION_EXPIRED'
            : response.status === 403
              ? 'FORBIDDEN'
              : response.status === 404
                ? 'NOT_FOUND'
                : 'VALIDATION_ERROR'),
        message: errBody.message ?? `Request failed (${response.status}).`,
        details: errBody.details,
      });
    }

    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  getPublicTenants() {
    return this.request<TenantConfig[]>(API_ENDPOINTS.public.tenants);
  }
  getPublicExplore(tenantSlug: string, query: ExploreQuery) {
    const params = new URLSearchParams();
    if (query.q) params.set('q', query.q);
    if (query.category) params.set('category', query.category);
    if (query.page) params.set('page', String(query.page));
    return this.request<ExploreResult>(`${API_ENDPOINTS.public.explore(tenantSlug)}?${params.toString()}`);
  }
  getPublicTeacher(tenantSlug: string, userId: string) {
    return this.request<MemberProfile>(API_ENDPOINTS.public.teacher(tenantSlug, userId));
  }
  getSession() {
    return this.request<SessionState>(API_ENDPOINTS.auth.session);
  }
  async login(email: string, password: string, tenantSlug?: string) {
    const res = await this.request<SessionState>(API_ENDPOINTS.auth.login, {
      method: 'POST',
      body: { email, password, tenantSlug },
    });
    this.csrfToken = null;
    return res;
  }
  register(payload: RegisterPayload) {
    return this.request<{ message: string; directSignIn?: boolean }>(API_ENDPOINTS.auth.register, {
      method: 'POST',
      body: payload,
    });
  }
  verifyEmail(token: string) {
    return this.request<{ message: string; bonusGranted: boolean; tenantName: string }>(
      API_ENDPOINTS.auth.verifyEmail,
      { method: 'POST', body: { token } }
    );
  }
  resendVerification(email: string) {
    return this.request<{ message: string }>(API_ENDPOINTS.auth.resendVerification, {
      method: 'POST',
      body: { email },
    });
  }
  forgotPassword(email: string) {
    return this.request<{ message: string }>(API_ENDPOINTS.auth.forgotPassword, {
      method: 'POST',
      body: { email },
    });
  }
  resetPassword(token: string, newPassword: string) {
    return this.request<{ message: string }>(API_ENDPOINTS.auth.resetPassword, {
      method: 'POST',
      body: { token, newPassword },
    });
  }
  async logout() {
    await this.request<void>(API_ENDPOINTS.auth.logout, { method: 'POST' });
    this.csrfToken = null;
  }
  switchTenant(tenantSlug: string) {
    return this.request<SessionState>(`${API_ENDPOINTS.auth.session}/tenant`, {
      method: 'POST',
      body: { tenantSlug },
    });
  }
  getMemberDashboard(tenantSlug: string) {
    return this.request<MemberDashboardData>(API_ENDPOINTS.tenant.dashboard(tenantSlug));
  }
  exploreTeachers(tenantSlug: string, query: ExploreQuery) {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== '') params.set(k, String(v));
    });
    return this.request<ExploreResult>(`${API_ENDPOINTS.tenant.explore(tenantSlug)}?${params.toString()}`);
  }
  getTeacherProfile(tenantSlug: string, userId: string) {
    return this.request<{ profile: MemberProfile; reviews: Review[] }>(
      API_ENDPOINTS.tenant.teacherProfile(tenantSlug, userId)
    );
  }
  getMyProfile(tenantSlug: string) {
    return this.request<MemberProfile>(API_ENDPOINTS.tenant.myProfile(tenantSlug));
  }
  updateMyProfile(
    tenantSlug: string,
    updates: Partial<Pick<MemberProfile, 'name' | 'bio' | 'city' | 'timezone' | 'languages' | 'avatarUrl'>>
  ) {
    return this.request<MemberProfile>(API_ENDPOINTS.tenant.myProfile(tenantSlug), {
      method: 'PATCH',
      body: updates,
    });
  }
  addOfferedSkill(
    tenantSlug: string,
    payload: { skillId: string; level: SkillLevel; description: string; experienceNote: string }
  ) {
    return this.request<MemberProfile>(`${API_ENDPOINTS.tenant.myProfile(tenantSlug)}/offered-skills`, {
      method: 'POST',
      body: payload,
    });
  }
  removeOfferedSkill(tenantSlug: string, offeredSkillId: string) {
    return this.request<MemberProfile>(
      `${API_ENDPOINTS.tenant.myProfile(tenantSlug)}/offered-skills/${encodeURIComponent(offeredSkillId)}`,
      { method: 'DELETE' }
    );
  }
  addWantedSkill(tenantSlug: string, skillId: string) {
    return this.request<MemberProfile>(`${API_ENDPOINTS.tenant.myProfile(tenantSlug)}/wanted-skills`, {
      method: 'POST',
      body: { skillId },
    });
  }
  removeWantedSkill(tenantSlug: string, wantedSkillId: string) {
    return this.request<MemberProfile>(
      `${API_ENDPOINTS.tenant.myProfile(tenantSlug)}/wanted-skills/${encodeURIComponent(wantedSkillId)}`,
      { method: 'DELETE' }
    );
  }
  addAvailabilitySlot(tenantSlug: string, slot: Omit<WeeklyAvailabilitySlot, 'id'>) {
    return this.request<MemberProfile>(`${API_ENDPOINTS.tenant.myProfile(tenantSlug)}/availability`, {
      method: 'POST',
      body: slot,
    });
  }
  removeAvailabilitySlot(tenantSlug: string, slotId: string) {
    return this.request<MemberProfile>(
      `${API_ENDPOINTS.tenant.myProfile(tenantSlug)}/availability/${encodeURIComponent(slotId)}`,
      { method: 'DELETE' }
    );
  }
  toggleBlockMember(tenantSlug: string, targetUserId: string, block: boolean) {
    return this.request<void>(API_ENDPOINTS.tenant.blockMember(tenantSlug, targetUserId), {
      method: block ? 'POST' : 'DELETE',
    });
  }
  getBlockedMembers(tenantSlug: string) {
    return this.request<Array<{ userId: string; name: string }>>(
      `${API_ENDPOINTS.tenant.myProfile(tenantSlug)}/blocked`
    );
  }
  getBookings(
    tenantSlug: string,
    params?: { role?: 'learner' | 'teacher' | 'all'; tab?: 'pending' | 'upcoming' | 'past' | 'cancelled' }
  ) {
    const qs = new URLSearchParams();
    if (params?.role) qs.set('role', params.role);
    if (params?.tab) qs.set('tab', params.tab);
    return this.request<Booking[]>(`${API_ENDPOINTS.tenant.bookings(tenantSlug)}?${qs.toString()}`);
  }
  getBookingDetail(tenantSlug: string, bookingId: string) {
    return this.request<BookingDetailResponse>(API_ENDPOINTS.tenant.bookingDetail(tenantSlug, bookingId));
  }
  createBooking(tenantSlug: string, payload: CreateBookingPayload) {
    return this.request<{ booking: Booking; wallet: WalletSummary }>(
      API_ENDPOINTS.tenant.bookings(tenantSlug),
      { method: 'POST', body: payload }
    );
  }
  acceptBooking(tenantSlug: string, bookingId: string, meetingLink: string, submissionKey: string) {
    return this.request<Booking>(API_ENDPOINTS.tenant.bookingAccept(tenantSlug, bookingId), {
      method: 'POST',
      body: { meetingLink, submissionKey },
    });
  }
  declineBooking(tenantSlug: string, bookingId: string, reason: string, submissionKey: string) {
    return this.request<Booking>(API_ENDPOINTS.tenant.bookingDecline(tenantSlug, bookingId), {
      method: 'POST',
      body: { reason, submissionKey },
    });
  }
  withdrawBooking(tenantSlug: string, bookingId: string, submissionKey: string) {
    return this.request<Booking>(API_ENDPOINTS.tenant.bookingWithdraw(tenantSlug, bookingId), {
      method: 'POST',
      body: { submissionKey },
    });
  }
  cancelBooking(tenantSlug: string, bookingId: string, submissionKey: string) {
    return this.request<Booking>(API_ENDPOINTS.tenant.bookingCancel(tenantSlug, bookingId), {
      method: 'POST',
      body: { submissionKey },
    });
  }
  updateMeetingLink(tenantSlug: string, bookingId: string, meetingLink: string) {
    return this.request<Booking>(API_ENDPOINTS.tenant.bookingMeetingLink(tenantSlug, bookingId), {
      method: 'PATCH',
      body: { meetingLink },
    });
  }
  confirmDelivery(tenantSlug: string, bookingId: string, submissionKey: string) {
    return this.request<Booking>(API_ENDPOINTS.tenant.bookingConfirmDelivery(tenantSlug, bookingId), {
      method: 'POST',
      body: { submissionKey },
    });
  }
  confirmReceipt(tenantSlug: string, bookingId: string, submissionKey: string) {
    return this.request<Booking>(API_ENDPOINTS.tenant.bookingConfirmReceipt(tenantSlug, bookingId), {
      method: 'POST',
      body: { submissionKey },
    });
  }
  reportNoShow(tenantSlug: string, bookingId: string, submissionKey: string) {
    return this.request<Booking>(API_ENDPOINTS.tenant.bookingNoShow(tenantSlug, bookingId), {
      method: 'POST',
      body: { submissionKey },
    });
  }
  contestNoShow(tenantSlug: string, bookingId: string, statement: string, submissionKey: string) {
    return this.request<BookingDetailResponse>(
      API_ENDPOINTS.tenant.bookingContestNoShow(tenantSlug, bookingId),
      { method: 'POST', body: { statement, submissionKey } }
    );
  }
  openDispute(
    tenantSlug: string,
    bookingId: string,
    payload: { reasonCategory: DisputeCase['reasonCategory']; statement: string; evidenceUrl?: string },
    submissionKey: string
  ) {
    return this.request<BookingDetailResponse>(API_ENDPOINTS.tenant.bookingDispute(tenantSlug, bookingId), {
      method: 'POST',
      body: { ...payload, submissionKey },
    });
  }
  respondToDispute(tenantSlug: string, bookingId: string, statement: string, submissionKey: string) {
    return this.request<BookingDetailResponse>(
      API_ENDPOINTS.tenant.bookingDisputeRespond(tenantSlug, bookingId),
      { method: 'POST', body: { statement, submissionKey } }
    );
  }
  sendBookingMessage(tenantSlug: string, bookingId: string, body: string) {
    return this.request<BookingMessage[]>(API_ENDPOINTS.tenant.bookingMessages(tenantSlug, bookingId), {
      method: 'POST',
      body: { body },
    });
  }
  submitReview(tenantSlug: string, bookingId: string, payload: { rating: number; comment: string }) {
    return this.request<Review>(API_ENDPOINTS.tenant.bookingReview(tenantSlug, bookingId), {
      method: 'POST',
      body: payload,
    });
  }
  getWallet(
    tenantSlug: string,
    params?: { type?: LedgerEntryType | 'all'; page?: number; pageSize?: number }
  ) {
    const qs = new URLSearchParams();
    if (params?.type) qs.set('type', params.type);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    return this.request<WalletPageData>(`${API_ENDPOINTS.tenant.wallet(tenantSlug)}?${qs.toString()}`);
  }
  getNotifications(tenantSlug: string) {
    return this.request<NotificationItem[]>(API_ENDPOINTS.tenant.notifications(tenantSlug));
  }
  markNotificationRead(tenantSlug: string, notificationId: string) {
    return this.request<void>(API_ENDPOINTS.tenant.notificationRead(tenantSlug, notificationId), {
      method: 'POST',
    });
  }
  markAllNotificationsRead(tenantSlug: string) {
    return this.request<void>(API_ENDPOINTS.tenant.notificationsReadAll(tenantSlug), {
      method: 'POST',
    });
  }
  submitSafetyReport(
    tenantSlug: string,
    payload: {
      targetType: ReportTargetType;
      targetId: string;
      targetLabel: string;
      category: string;
      description: string;
    }
  ) {
    return this.request<SafetyReport>(API_ENDPOINTS.tenant.reports(tenantSlug), {
      method: 'POST',
      body: payload,
    });
  }
  getMyReports(tenantSlug: string) {
    return this.request<SafetyReport[]>(API_ENDPOINTS.tenant.reports(tenantSlug));
  }
  submitSupportTicket(tenantSlug: string, payload: { email: string; subject: string; message: string }) {
    return this.request<SupportTicket>(API_ENDPOINTS.tenant.support(tenantSlug), {
      method: 'POST',
      body: payload,
    });
  }
  getAdminDashboard(tenantSlug: string) {
    return this.request<AdminDashboardData>(API_ENDPOINTS.tenant.adminDashboard(tenantSlug));
  }
  getAdminUsers(tenantSlug: string, search?: string) {
    const qs = search ? `?q=${encodeURIComponent(search)}` : '';
    return this.request<AdminMemberRecord[]>(`${API_ENDPOINTS.tenant.adminUsers(tenantSlug)}${qs}`);
  }
  updateAdminUserStatus(tenantSlug: string, userId: string, status: 'active' | 'suspended', reason: string) {
    return this.request<AdminMemberRecord>(API_ENDPOINTS.tenant.adminUserStatus(tenantSlug, userId), {
      method: 'PATCH',
      body: { status, reason },
    });
  }
  getAdminSkills(tenantSlug: string) {
    return this.request<{ categories: SkillCategory[]; skills: SkillItem[] }>(
      API_ENDPOINTS.tenant.adminSkills(tenantSlug)
    );
  }
  createAdminCategory(tenantSlug: string, name: string) {
    return this.request<SkillCategory>(API_ENDPOINTS.tenant.adminCategories(tenantSlug), {
      method: 'POST',
      body: { name },
    });
  }
  createAdminSkill(tenantSlug: string, categoryId: string, name: string) {
    return this.request<SkillItem>(API_ENDPOINTS.tenant.adminSkills(tenantSlug), {
      method: 'POST',
      body: { categoryId, name },
    });
  }
  renameAdminSkill(tenantSlug: string, skillId: string, newName: string) {
    return this.request<SkillItem>(`${API_ENDPOINTS.tenant.adminSkills(tenantSlug)}/${encodeURIComponent(skillId)}`, {
      method: 'PATCH',
      body: { name: newName },
    });
  }
  toggleAdminSkill(tenantSlug: string, skillId: string, active: boolean) {
    return this.request<SkillItem>(`${API_ENDPOINTS.tenant.adminSkills(tenantSlug)}/${encodeURIComponent(skillId)}`, {
      method: 'PATCH',
      body: { active },
    });
  }
  getAdminBookings(tenantSlug: string, filters?: { status?: BookingStatus | 'all'; search?: string }) {
    const qs = new URLSearchParams();
    if (filters?.status) qs.set('status', filters.status);
    if (filters?.search) qs.set('q', filters.search);
    return this.request<Booking[]>(`${API_ENDPOINTS.tenant.adminBookings(tenantSlug)}?${qs.toString()}`);
  }
  getAdminTransactions(tenantSlug: string, filters?: { type?: LedgerEntryType | 'all'; search?: string }) {
    const qs = new URLSearchParams();
    if (filters?.type) qs.set('type', filters.type);
    if (filters?.search) qs.set('q', filters.search);
    return this.request<LedgerTransaction[]>(
      `${API_ENDPOINTS.tenant.adminTransactions(tenantSlug)}?${qs.toString()}`
    );
  }
  getAdminDisputes(tenantSlug: string) {
    return this.request<DisputeCase[]>(API_ENDPOINTS.tenant.adminDisputes(tenantSlug));
  }
  resolveAdminDispute(
    tenantSlug: string,
    disputeId: string,
    resolution: DisputeResolution,
    reason: string,
    submissionKey: string
  ) {
    return this.request<DisputeCase>(API_ENDPOINTS.tenant.adminDisputeResolve(tenantSlug, disputeId), {
      method: 'POST',
      body: { resolution, reason, submissionKey },
    });
  }
  getAdminReports(tenantSlug: string) {
    return this.request<SafetyReport[]>(API_ENDPOINTS.tenant.adminReports(tenantSlug));
  }
  actionAdminReport(
    tenantSlug: string,
    reportId: string,
    action: 'dismiss' | 'warn' | 'remove_review' | 'suspend_user',
    note: string
  ) {
    return this.request<SafetyReport>(API_ENDPOINTS.tenant.adminReportAction(tenantSlug, reportId), {
      method: 'POST',
      body: { action, note },
    });
  }
  getAdminAuditLog(tenantSlug: string) {
    return this.request<AuditLogEntry[]>(API_ENDPOINTS.tenant.adminAudit(tenantSlug));
  }
  getOpsOverview() {
    return this.request<PlatformHealthSummary>(API_ENDPOINTS.ops.overview);
  }
  provisionTenant(payload: { name: string; slug: string; region: string; timezone: string }) {
    return this.request<TenantConfig>(API_ENDPOINTS.ops.tenants, {
      method: 'POST',
      body: payload,
    });
  }
  updateTenantStatus(slug: string, status: TenantStatus, reason: string) {
    return this.request<TenantConfig>(API_ENDPOINTS.ops.tenantStatus(slug), {
      method: 'PATCH',
      body: { status, reason },
    });
  }
  requestElevatedAccess(tenantSlug: string, reason: string) {
    return this.request<ElevatedAccessGrant>(API_ENDPOINTS.ops.elevate, {
      method: 'POST',
      body: { tenantSlug, reason },
    });
  }
  getElevatedBookingDetail(grantId: string, tenantSlug: string, bookingId: string) {
    return this.request<BookingDetailResponse>(
      `${API_ENDPOINTS.ops.elevatedBooking(tenantSlug, bookingId)}?grantId=${encodeURIComponent(grantId)}`
    );
  }
}
