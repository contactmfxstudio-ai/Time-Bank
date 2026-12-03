export type SkillLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type DurationMinutes = 30 | 60 | 90 | 120;

export type PlatformRole = 'user' | 'platform_operator';

export type TenantRole = 'member' | 'tenant_admin';

export type MembershipStatus = 'active' | 'suspended';

export type TenantStatus = 'active' | 'paused';

export type BookingStatus =
  | 'Requested'
  | 'Scheduled'
  | 'Delivered'
  | 'Completed'
  | 'Declined'
  | 'Expired'
  | 'Cancelled'
  | 'Disputed'
  | 'Resolved';

export type OutcomeCode =
  | 'mutual_confirmation'
  | 'auto_release'
  | 'inactivity_refund'
  | 'no_show_uncontested'
  | 'learner_cancel_full'
  | 'learner_cancel_split'
  | 'teacher_cancel'
  | 'declined'
  | 'expired'
  | 'dispute_release'
  | 'dispute_refund'
  | 'dispute_split';

export type LedgerEntryType =
  | 'signup_bonus'
  | 'hold'
  | 'release'
  | 'refund'
  | 'earn'
  | 'spend'
  | 'penalty'
  | 'admin_adjustment';

export type DisputeStatus = 'Open' | 'Responded' | 'Resolved';

export type DisputeResolution = 'release_to_teacher' | 'refund_learner' | 'split_equal';

export type ReportTargetType = 'user' | 'profile' | 'review' | 'booking' | 'message';

export type ReportStatus = 'Open' | 'Actioned' | 'Dismissed';

export type NetworkSimMode = 'normal' | 'slow' | 'timeout_next' | 'offline';

export interface TenantConfig {
  id: string;
  slug: string;
  name: string;
  region: string;
  timezone: string;
  status: TenantStatus;
  signupBonusHundredths: number;
  expiryHours: number;
  cancellationWindowHours: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  createdAtUtc: string;
}

export interface UserIdentity {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  platformRole: PlatformRole;
  signupBonusGrantedTenantId?: string;
  avatarUrl?: string;
}

export interface TenantMembership {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  role: TenantRole;
  status: MembershipStatus;
  suspensionReason?: string;
  joinedAtUtc: string;
  authVersion: number;
}

export interface SessionState {
  authenticated: boolean;
  user: UserIdentity | null;
  memberships: TenantMembership[];
  activeTenantSlug: string | null;
  sessionExpired?: boolean;
}

export interface WeeklyAvailabilitySlot {
  id: string;
  dayOfWeek: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export interface OfferedSkill {
  id: string;
  skillId: string;
  skillName: string;
  categoryId: string;
  categoryName: string;
  level: SkillLevel;
  description: string;
  experienceNote: string;
}

export interface WantedSkill {
  id: string;
  skillId: string;
  skillName: string;
  categoryName: string;
}

export interface MemberProfile {
  tenantId: string;
  userId: string;
  name: string;
  city: string;
  timezone: string;
  bio: string;
  languages: string[];
  avatarUrl?: string;
  offeredSkills: OfferedSkill[];
  wantedSkills: WantedSkill[];
  weeklyAvailability: WeeklyAvailabilitySlot[];
  ratingAvg: number | null;
  reviewCount: number;
  completedSessionsCount: number;
  strikesLast90Days: number;
  reliabilityLabel: 'Reliable' | 'New' | 'Needs attention';
  isBlockedByViewer?: boolean;
}

export interface PublicTeacherSummary {
  userId: string;
  name: string;
  city: string;
  timezone: string;
  avatarUrl?: string;
  primarySkillId: string;
  primarySkillName: string;
  categoryName: string;
  level: SkillLevel;
  ratingAvg: number | null;
  reviewCount: number;
  completedSessionsCount: number;
  nextAvailableLabel: string;
  languages: string[];
  offeredSkills: OfferedSkill[];
  recommendationReason?: string;
}

export interface SkillCategory {
  id: string;
  tenantId: string;
  name: string;
  active: boolean;
}

export interface SkillItem {
  id: string;
  tenantId: string;
  categoryId: string;
  categoryName: string;
  name: string;
  active: boolean;
  teacherCount: number;
}

export interface WalletSummary {
  tenantId: string;
  userId: string;
  availableHundredths: number;
  heldHundredths: number;
  updatedAtUtc: string;
}

export interface LedgerTransaction {
  id: string;
  tenantId: string;
  userId: string;
  type: LedgerEntryType;
  amountHundredths: number; // positive credit delta to total or available, explicit direction via type
  availableDeltaHundredths: number;
  heldDeltaHundredths: number;
  availableAfterHundredths: number;
  heldAfterHundredths: number;
  bookingId?: string;
  bookingRef?: string;
  description: string;
  createdAtUtc: string;
}

export interface BookingTimelineEvent {
  id: string;
  timestampUtc: string;
  actorName: string;
  title: string;
  detail?: string;
}

export interface NoShowClaim {
  claimedByUserId: string;
  claimedByName: string;
  claimedAtUtc: string;
  contestDeadlineUtc: string;
  contested: boolean;
}

export interface Booking {
  id: string;
  referenceCode: string;
  tenantId: string;
  tenantSlug: string;
  learnerId: string;
  learnerName: string;
  teacherId: string;
  teacherName: string;
  skillId: string;
  skillName: string;
  startTimeUtc: string;
  endTimeUtc: string;
  durationMinutes: DurationMinutes;
  creditCostHundredths: number;
  status: BookingStatus;
  outcomeCode?: OutcomeCode;
  meetingLink?: string;
  requestMessage?: string;
  declineReason?: string;
  teacherConfirmedAtUtc?: string;
  learnerConfirmedAtUtc?: string;
  deliveredAtUtc?: string;
  autoReleaseAtUtc?: string;
  disputeDeadlineUtc?: string;
  expiresAtUtc?: string;
  noShowClaim?: NoShowClaim;
  submissionKey: string;
  timeline: BookingTimelineEvent[];
  createdAtUtc: string;
}

export interface BookingMessage {
  id: string;
  tenantId: string;
  bookingId: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAtUtc: string;
}

export interface Review {
  id: string;
  tenantId: string;
  bookingId: string;
  authorId: string;
  authorName: string;
  subjectId: string;
  rating: number;
  comment: string;
  removedByModeration: boolean;
  createdAtUtc: string;
}

export interface DisputeCase {
  id: string;
  caseNumber: string;
  tenantId: string;
  bookingId: string;
  bookingRef: string;
  skillName: string;
  learnerId: string;
  learnerName: string;
  teacherId: string;
  teacherName: string;
  heldHundredths: number;
  openedByUserId: string;
  reasonCategory: 'teacher_no_show' | 'learner_no_show_contested' | 'not_as_described' | 'technical_failure' | 'other';
  openerStatement: string;
  openerEvidenceUrl?: string;
  responderStatement?: string;
  responderSubmittedAtUtc?: string;
  responseDeadlineUtc: string;
  status: DisputeStatus;
  resolution?: DisputeResolution;
  resolutionReason?: string;
  resolvedByName?: string;
  resolvedAtUtc?: string;
  openedAtUtc: string;
}

export interface SafetyReport {
  id: string;
  referenceNumber: string;
  tenantId: string;
  reporterId: string;
  reporterName: string;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  category: string;
  description: string;
  status: ReportStatus;
  moderationAction?: 'dismiss' | 'warn' | 'remove_review' | 'suspend_user';
  moderationNote?: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface NotificationItem {
  id: string;
  tenantId: string;
  userId: string;
  eventType:
    | 'request_received'
    | 'request_accepted'
    | 'request_declined'
    | 'request_expired'
    | 'booking_cancelled'
    | 'session_completed'
    | 'credits_settled'
    | 'credits_refunded'
    | 'dispute_update'
    | 'new_message';
  title: string;
  body: string;
  bookingId?: string;
  read: boolean;
  createdAtUtc: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId?: string;
  scope: 'tenant' | 'platform';
  actorId: string;
  actorName: string;
  action: string;
  objectType: string;
  objectId: string;
  beforeValue?: string;
  afterValue?: string;
  reason?: string;
  createdAtUtc: string;
}

export interface SupportTicket {
  id: string;
  tenantId: string;
  referenceNumber: string;
  email: string;
  subject: string;
  message: string;
  status: 'Open' | 'Reviewed';
  createdAtUtc: string;
}

export interface DemandItem {
  skillId: string;
  skillName: string;
  learnerCount: number;
}

export interface MemberDashboardData {
  tenant: TenantConfig;
  profile: MemberProfile;
  wallet: WalletSummary;
  incomingRequests: Booking[];
  upcomingSessions: Booking[];
  recentBookings: Booking[];
  unreadNotificationsCount: number;
  recommendedTeachers: PublicTeacherSummary[];
  demandForMySkills: DemandItem[];
  activitySummary: {
    hoursTaught: number;
    hoursLearned: number;
    creditsEarnedHundredths: number;
    creditsSpentHundredths: number;
  };
}

export interface AdminDashboardData {
  tenant: TenantConfig;
  totalMembers: number;
  verifiedMembers: number;
  activeMembers: number;
  suspendedMembers: number;
  bookingsByStatus: Record<BookingStatus, number>;
  completedHoursThisWeek: number;
  creditsInCirculationHundredths: number;
  creditsHeldHundredths: number;
  openDisputesCount: number;
  overdueDisputesCount: number;
  openReportsCount: number;
  reconciliationMismatchCount: number;
  alerts: Array<{ id: string; severity: 'warning' | 'error' | 'info'; message: string }>;
}

export interface AdminMemberRecord {
  userId: string;
  name: string;
  email: string;
  role: TenantRole;
  status: MembershipStatus;
  suspensionReason?: string;
  availableHundredths: number;
  heldHundredths: number;
  completedSessionsCount: number;
  strikesLast90Days: number;
  joinedAtUtc: string;
}

export interface PlatformTenantSummary {
  id: string;
  slug: string;
  name: string;
  region: string;
  timezone: string;
  status: TenantStatus;
  memberCount: number;
  activeBookingsCount: number;
  openDisputesCount: number;
  createdAtUtc: string;
}

export interface PlatformHealthSummary {
  apiStatus: 'healthy' | 'degraded';
  workerLastRunUtc: string;
  outboxQueueDepth: number;
  emailFailureCount24h: number;
  reconciliationMismatchCount: number;
  http5xxCount24h: number;
  tenants: PlatformTenantSummary[];
  platformAuditLog: AuditLogEntry[];
}

export interface ElevatedAccessGrant {
  id: string;
  operatorId: string;
  operatorName: string;
  tenantSlug: string;
  reason: string;
  grantedAtUtc: string;
  expiresAtUtc: string;
}

export interface SimulatedEmailPreview {
  id: string;
  to: string;
  subject: string;
  body: string;
  actionLabel?: string;
  actionToken?: string;
  actionType?: 'verify' | 'reset';
  sentAtUtc: string;
}

export interface ApiErrorPayload {
  status: number;
  code:
    | 'UNAUTHORIZED'
    | 'SESSION_EXPIRED'
    | 'FORBIDDEN'
    | 'TENANT_ISOLATION_DENIED'
    | 'NOT_FOUND'
    | 'CONFLICT'
    | 'VALIDATION_ERROR'
    | 'INSUFFICIENT_CREDITS'
    | 'RATE_LIMITED'
    | 'NETWORK_TIMEOUT'
    | 'OFFLINE';
  message: string;
  details?: Record<string, string>;
}

export class ApiError extends Error {
  status: number;
  code: ApiErrorPayload['code'];
  details?: Record<string, string>;

  constructor(payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiError';
    this.status = payload.status;
    this.code = payload.code;
    this.details = payload.details;
  }
}
