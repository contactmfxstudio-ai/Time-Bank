import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  Star,
  Video,
} from 'lucide-react';
import { BookingDetailResponse } from '../../api/client';
import { AppShell } from '../../components/layout/AppShell';
import { Avatar } from '../../components/ui/Avatar';
import { BookingTimeline } from '../../components/ui/BookingTimeline';
import { ModalDialog } from '../../components/ui/ModalDialog';
import {
  AccessDeniedView,
  ErrorBanner,
  LoadingSkeleton,
} from '../../components/ui/StateViews';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useApp } from '../../context/AppContext';
import { ApiError, DisputeCase } from '../../types/domain';
import {
  formatCredits,
  formatDateTimeWithZone,
  generateSubmissionKey,
  isValidHttpsUrl,
} from '../../utils/format';

export const BookingDetailPage: React.FC<{ tenantSlug: string; bookingId: string }> = ({
  tenantSlug,
  bookingId,
}) => {
  const { api, navigate, tenantEpoch, session, setGlobalNotice } = useApp();

  const [detail, setDetail] = useState<BookingDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // Action busy + error state
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [actionKey, setActionKey] = useState(() => generateSubmissionKey('act'));

  // Accept modal
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [acceptLink, setAcceptLink] = useState('');

  // Decline modal
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  // Cancel confirmation modal
  const [cancelOpen, setCancelOpen] = useState(false);

  // Edit meeting link modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [editedLink, setEditedLink] = useState('');

  // Open Dispute modal
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeCategory, setDisputeCategory] =
    useState<DisputeCase['reasonCategory']>('not_as_described');
  const [disputeStatement, setDisputeStatement] = useState('');
  const [disputeEvidenceUrl, setDisputeEvidenceUrl] = useState('');

  // Respond to Dispute / Contest No-show
  const [replyStatement, setReplyStatement] = useState('');
  const [contestOpen, setContestOpen] = useState(false);
  const [contestStatement, setContestStatement] = useState('');

  // Safety report modal (does not freeze escrow)
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [safetyCategory, setSafetyCategory] = useState('Unsafe or disrespectful conduct');
  const [safetyDescription, setSafetyDescription] = useState('');

  // Plain-text booking message composer
  const [msgText, setMsgText] = useState('');
  const [msgBusy, setMsgBusy] = useState(false);

  // Post-session review
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getBookingDetail(tenantSlug, bookingId);
      setDetail(res);
      setAcceptLink(res.booking.meetingLink ?? '');
      setEditedLink(res.booking.meetingLink ?? '');
    } catch (err) {
      setDetail(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setDetail(null);
    setActionError(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, bookingId, tenantEpoch]);

  const runAction = async (fn: (key: string) => Promise<void>, successMessage: string) => {
    if (actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await fn(actionKey);
      setActionKey(generateSubmissionKey('act'));
      setGlobalNotice({ type: 'success', text: successMessage });
      await load();
    } catch (err) {
      setActionError(err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim() || msgBusy) return;
    setMsgBusy(true);
    setActionError(null);
    try {
      const updatedMsgs = await api.sendBookingMessage(tenantSlug, bookingId, msgText);
      setMsgText('');
      if (detail) {
        setDetail({ ...detail, messages: updatedMsgs });
      }
    } catch (err) {
      setActionError(err);
    } finally {
      setMsgBusy(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewBusy) return;
    setReviewBusy(true);
    setActionError(null);
    try {
      await api.submitReview(tenantSlug, bookingId, {
        rating,
        comment: reviewComment.trim(),
      });
      setGlobalNotice({ type: 'success', text: 'Review published for your session partner.' });
      await load();
    } catch (err) {
      setActionError(err);
    } finally {
      setReviewBusy(false);
    }
  };

  const isDenied =
    error instanceof ApiError &&
    (error.code === 'TENANT_ISOLATION_DENIED' || error.code === 'FORBIDDEN');

  const fallbackTenant = session.memberships[0]?.tenantSlug ?? 'fergusson-campus';

  if (!loading && isDenied) {
    return (
      <AppShell tenantSlug={tenantSlug} activeNav="bookings" pageTitle="Booking Detail">
        <AccessDeniedView
          title="403 — Access Denied (Tenant Isolation)"
          message={error.message}
          primaryLabel="Return to your community dashboard"
          onPrimaryAction={() => navigate(`/t/${fallbackTenant}/dashboard`)}
        />
      </AppShell>
    );
  }

  const bk = detail?.booking;
  const nowMs = Date.now();
  const startMs = bk ? new Date(bk.startTimeUtc).getTime() : 0;
  const endMs = bk ? new Date(bk.endTimeUtc).getTime() : 0;
  const hoursBeforeStart = bk ? (startMs - nowMs) / (3600 * 1000) : 0;
  const isBeforeStart = bk ? nowMs < startMs : false;
  const isAfterEnd = bk ? nowMs >= endMs : false;
  const isAfterStartPlus15 = bk ? nowMs >= startMs + 15 * 60 * 1000 : false;
  const isDisputeWindowOpen = bk?.disputeDeadlineUtc
    ? nowMs <= new Date(bk.disputeDeadlineUtc).getTime()
    : true;

  const isTeacher = detail?.viewerRole === 'teacher';
  const isLearner = detail?.viewerRole === 'learner';
  const isParticipant = isTeacher || isLearner;

  const canAcceptOrDecline = isTeacher && bk?.status === 'Requested';
  const canWithdraw = isLearner && bk?.status === 'Requested';
  const canCancelScheduled = isParticipant && bk?.status === 'Scheduled' && isBeforeStart;
  const canConfirmDelivery =
    isTeacher &&
    (bk?.status === 'Scheduled' || bk?.status === 'Delivered') &&
    isAfterEnd &&
    !bk.teacherConfirmedAtUtc;
  const canConfirmReceipt =
    isLearner &&
    (bk?.status === 'Scheduled' || bk?.status === 'Delivered') &&
    isAfterEnd &&
    !bk.learnerConfirmedAtUtc;
  const canReportNoShow =
    isTeacher && bk?.status === 'Scheduled' && isAfterStartPlus15 && !bk.noShowClaim;
  const canContestNoShow =
    isLearner && bk?.status === 'Scheduled' && Boolean(bk.noShowClaim && !bk.noShowClaim.contested);
  const canOpenDispute =
    isParticipant &&
    (bk?.status === 'Scheduled' || bk?.status === 'Delivered') &&
    isDisputeWindowOpen;

  const cancelSplitTeacher = bk ? Math.floor(bk.creditCostHundredths / 2) : 0;
  const cancelSplitLearner = bk ? bk.creditCostHundredths - cancelSplitTeacher : 0;

  return (
    <AppShell
      tenantSlug={tenantSlug}
      activeNav="bookings"
      pageTitle={bk ? `Booking #${bk.referenceCode}` : 'Booking Detail'}
    >
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => navigate(`/t/${tenantSlug}/bookings`)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#42546B] hover:text-[#0F2137]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to My Bookings</span>
        </button>

        {loading && <LoadingSkeleton rows={4} label="Loading booking details…" />}
        {!loading && error != null && !isDenied && (
          <ErrorBanner error={error} onRetry={() => void load()} />
        )}

        {!loading && detail && bk && (
          <div className="space-y-6">
            {actionError != null && (
              <ErrorBanner
                error={actionError}
                onRetry={() => void load()}
                retryLabel="Refresh booking state"
              />
            )}

            {/* Booking Header Summary */}
            <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs text-[#64748B]">#{bk.referenceCode}</span>
                    <StatusBadge status={bk.status} outcomeCode={bk.outcomeCode} />
                    <span className="text-xs font-medium text-[#0D6E6E]">
                      {isTeacher
                        ? 'Your role: Teacher'
                        : isLearner
                          ? 'Your role: Learner'
                          : 'Moderator view'}
                    </span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#0F2137]">{bk.skillName}</h2>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#42546B]">
                    <span>
                      Learner: <strong className="text-[#0F2137]">{bk.learnerName}</strong>
                    </span>
                    <span>
                      Teacher: <strong className="text-[#0F2137]">{bk.teacherName}</strong>
                    </span>
                    <span className="font-mono tabular-nums">Duration: {bk.durationMinutes} min</span>
                  </div>
                </div>

                <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded-md px-4 py-3 text-left md:text-right shrink-0">
                  <p className="text-xs text-[#64748B]">Credit amount</p>
                  <p className="font-mono text-xl font-semibold text-[#0F2137] tabular-nums">
                    {formatCredits(bk.creditCostHundredths)}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    {bk.status === 'Completed'
                      ? 'Settled'
                      : bk.status === 'Cancelled' || bk.status === 'Declined' || bk.status === 'Expired'
                        ? 'Closed'
                        : bk.status === 'Disputed'
                          ? 'Frozen in dispute'
                          : 'Held in escrow'}
                  </p>
                </div>
              </div>

              {/* Timezone & Deadlines Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-[#E2DFD7] text-xs">
                <div className="bg-[#F9F8F5] rounded p-3 border border-[#E2DFD7]">
                  <p className="text-[#64748B]">Scheduled time (your zone)</p>
                  <p className="font-mono font-semibold text-[#0F2137] mt-1 tabular-nums">
                    {formatDateTimeWithZone(bk.startTimeUtc)}
                  </p>
                </div>
                <div className="bg-[#F9F8F5] rounded p-3 border border-[#E2DFD7]">
                  <p className="text-[#64748B]">Partner’s local time</p>
                  <p className="font-mono font-semibold text-[#0F2137] mt-1 tabular-nums">
                    {formatDateTimeWithZone(bk.startTimeUtc, detail.partnerProfile.timezone)}
                  </p>
                </div>
                <div className="bg-[#F9F8F5] rounded p-3 border border-[#E2DFD7]">
                  <p className="text-[#64748B]">Key deadline</p>
                  <p className="font-mono font-semibold text-[#0F2137] mt-1 tabular-nums">
                    {bk.status === 'Requested' && bk.expiresAtUtc
                      ? `Expires ${formatDateTimeWithZone(bk.expiresAtUtc)}`
                      : bk.status === 'Delivered' && bk.autoReleaseAtUtc
                        ? `Auto-release ${formatDateTimeWithZone(bk.autoReleaseAtUtc)}`
                        : bk.disputeDeadlineUtc
                          ? `Dispute window until ${formatDateTimeWithZone(bk.disputeDeadlineUtc)}`
                          : 'No active timer'}
                  </p>
                </div>
              </div>

              {/* Partner card & Safe External Meeting Link */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="border border-[#E2DFD7] rounded-md p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={detail.partnerProfile.name}
                      src={detail.partnerProfile.avatarUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F2137] truncate">
                        {detail.partnerProfile.name}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        Reliability: {detail.partnerProfile.reliabilityLabel} ·{' '}
                        {detail.partnerProfile.timezone}
                      </p>
                    </div>
                  </div>
                  {isParticipant && (
                    <button
                      type="button"
                      onClick={() => setSafetyOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#FECACA] text-xs font-medium text-[#991B1B] hover:bg-[#FEE2E2] shrink-0"
                    >
                      <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Safety report</span>
                    </button>
                  )}
                </div>

                <div className="border border-[#E2DFD7] rounded-md p-3.5 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2137]">
                      <Video className="w-3.5 h-3.5 text-[#0D6E6E]" aria-hidden="true" />
                      <span>Private external meeting link</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      <span>Participants only</span>
                    </span>
                  </div>
                  {bk.meetingLink && isValidHttpsUrl(bk.meetingLink) ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={bk.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-mono text-[#0D6E6E] underline break-all"
                      >
                        <span>{new URL(bk.meetingLink).hostname === 'meet.google.com' ? 'Join Google Meet' : 'Open meeting link'}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </a>
                      {isTeacher && bk.status === 'Scheduled' && (
                        <button
                          type="button"
                          onClick={() => setLinkModalOpen(true)}
                          className="text-xs font-medium text-[#42546B] underline hover:text-[#0F2137]"
                        >
                          Replace link
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B]">
                      {bk.status === 'Requested'
                        ? 'The teacher adds the meeting link when accepting.'
                        : 'No external HTTPS meeting link on file.'}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Eligible Contextual Actions */}
            {(canAcceptOrDecline ||
              canWithdraw ||
              canCancelScheduled ||
              canConfirmDelivery ||
              canConfirmReceipt ||
              canReportNoShow ||
              canContestNoShow ||
              canOpenDispute ||
              bk.status === 'Scheduled' ||
              bk.status === 'Delivered') && (
              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
                <h3 className="font-display text-base font-semibold text-[#0F2137]">
                  Session actions
                </h3>

                {/* Confirmation status badges for Scheduled / Delivered */}
                {(bk.status === 'Scheduled' || bk.status === 'Delivered') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded border border-[#E2DFD7] bg-[#F9F8F5] flex items-center justify-between">
                      <span>Teacher delivery confirmation</span>
                      {bk.teacherConfirmedAtUtc ? (
                        <span className="inline-flex items-center gap-1 text-[#166534] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Confirmed</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#64748B]">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Pending</span>
                        </span>
                      )}
                    </div>
                    <div className="p-3 rounded border border-[#E2DFD7] bg-[#F9F8F5] flex items-center justify-between">
                      <span>Learner receipt confirmation</span>
                      {bk.learnerConfirmedAtUtc ? (
                        <span className="inline-flex items-center gap-1 text-[#166534] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Confirmed</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#64748B]">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Pending</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {bk.noShowClaim && (
                  <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] rounded-md p-3.5 text-xs space-y-1">
                    <p className="font-semibold">
                      Learner no-show reported by {bk.noShowClaim.claimedByName}
                    </p>
                    <p>
                      {bk.noShowClaim.contested
                        ? 'This claim was contested and escalated to a dispute.'
                        : `Auto-settles to teacher unless contested before ${formatDateTimeWithZone(
                            bk.noShowClaim.contestDeadlineUtc
                          )}.`}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2.5">
                  {canAcceptOrDecline && (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setAcceptOpen(true)}
                        className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold hover:bg-[#095656] disabled:opacity-50"
                      >
                        Accept with meeting link
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setDeclineOpen(true)}
                        className="px-4 py-2 rounded-md border border-[#FECACA] bg-white text-[#991B1B] text-xs font-semibold hover:bg-[#FEE2E2]"
                      >
                        Decline request
                      </button>
                    </>
                  )}

                  {canWithdraw && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void runAction(
                          async (k) => {
                            await api.withdrawBooking(tenantSlug, bk.id, k);
                          },
                          'Booking request withdrawn and escrow hold released.'
                        )
                      }
                      className="px-4 py-2 rounded-md border border-[#C5C0B4] bg-white text-[#0F2137] text-xs font-semibold hover:bg-[#F2F0EB]"
                    >
                      Withdraw request (100% release)
                    </button>
                  )}

                  {canConfirmDelivery && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void runAction(
                          async (k) => {
                            await api.confirmDelivery(tenantSlug, bk.id, k);
                          },
                          'Session delivery confirmed.'
                        )
                      }
                      className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold hover:bg-[#095656]"
                    >
                      Confirm session delivered
                    </button>
                  )}

                  {canConfirmReceipt && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void runAction(
                          async (k) => {
                            await api.confirmReceipt(tenantSlug, bk.id, k);
                          },
                          'Session receipt confirmed.'
                        )
                      }
                      className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold hover:bg-[#095656]"
                    >
                      Confirm session received
                    </button>
                  )}

                  {canCancelScheduled && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setCancelOpen(true)}
                      className="px-4 py-2 rounded-md border border-[#FECACA] bg-white text-[#991B1B] text-xs font-semibold hover:bg-[#FEE2E2]"
                    >
                      Cancel booking
                    </button>
                  )}

                  {canReportNoShow && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void runAction(
                          async (k) => {
                            await api.reportNoShow(tenantSlug, bk.id, k);
                          },
                          'Learner no-show reported (48h contest window started).'
                        )
                      }
                      className="px-4 py-2 rounded-md border border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] text-xs font-semibold hover:bg-[#FDE68A]"
                    >
                      Report learner no-show
                    </button>
                  )}

                  {canContestNoShow && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setContestOpen(true)}
                      className="px-4 py-2 rounded-md bg-[#92400E] text-white text-xs font-semibold hover:bg-[#78350F]"
                    >
                      Contest no-show claim
                    </button>
                  )}

                  {canOpenDispute && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setDisputeOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#FECACA] bg-[#FEE2E2] text-[#991B1B] text-xs font-semibold hover:bg-[#FECACA]"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open session dispute</span>
                    </button>
                  )}
                </div>

                {bk.status === 'Scheduled' && isBeforeStart && (
                  <p className="text-xs text-[#64748B]">
                    Confirmations (Delivered / Received) and session dispute filing open after the scheduled session time.
                  </p>
                )}
              </section>
            )}

            {/* Active or Resolved Dispute Card */}
            {detail.dispute && (
              <section className="bg-white border border-[#FECACA] rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#991B1B]" aria-hidden="true" />
                    <h3 className="font-display text-base font-semibold text-[#0F2137]">
                      Dispute Case #{detail.dispute.caseNumber}
                    </h3>
                    <StatusBadge status={detail.dispute.status} />
                  </div>
                  <span className="font-mono text-xs text-[#991B1B] tabular-nums">
                    Held amount: {formatCredits(detail.dispute.heldHundredths)}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3.5 space-y-1">
                    <p className="font-semibold text-[#0F2137]">
                      Opening statement (
                      {detail.dispute.openedByUserId === detail.dispute.learnerId
                        ? detail.dispute.learnerName
                        : detail.dispute.teacherName}
                      )
                    </p>
                    <p className="text-[#42546B] whitespace-pre-wrap">
                      {detail.dispute.openerStatement}
                    </p>
                    {detail.dispute.openerEvidenceUrl &&
                      isValidHttpsUrl(detail.dispute.openerEvidenceUrl) && (
                        <a
                          href={detail.dispute.openerEvidenceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0D6E6E] underline pt-1"
                        >
                          <span>Evidence link</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                  </div>

                  <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3.5 space-y-1">
                    <p className="font-semibold text-[#0F2137]">Other party response</p>
                    {detail.dispute.responderStatement ? (
                      <p className="text-[#42546B] whitespace-pre-wrap">
                        {detail.dispute.responderStatement}
                      </p>
                    ) : (
                      <p className="text-[#64748B]">
                        Pending response (deadline{' '}
                        {formatDateTimeWithZone(detail.dispute.responseDeadlineUtc)}).
                      </p>
                    )}
                  </div>
                </div>

                {detail.dispute.status === 'Open' &&
                  isParticipant &&
                  detail.dispute.openedByUserId !== session.user?.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void runAction(
                          async (k) => {
                            await api.respondToDispute(tenantSlug, bk.id, replyStatement, k);
                            setReplyStatement('');
                          },
                          'Dispute response statement recorded.'
                        );
                      }}
                      className="space-y-2 pt-2 border-t border-[#E2DFD7]"
                    >
                      <label htmlFor="disp-reply" className="block text-xs font-semibold text-[#0F2137]">
                        Submit your response statement (min 10 characters)
                      </label>
                      <textarea
                        id="disp-reply"
                        rows={3}
                        value={replyStatement}
                        onChange={(e) => setReplyStatement(e.target.value)}
                        maxLength={1000}
                        placeholder="Share your factual account for the community moderator…"
                        className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm text-[#0F2137]"
                      />
                      <button
                        type="submit"
                        disabled={actionBusy || replyStatement.trim().length < 10}
                        className="px-4 py-1.5 rounded-md bg-[#0F2137] text-white text-xs font-medium disabled:opacity-40"
                      >
                        Submit response
                      </button>
                    </form>
                  )}

                {detail.dispute.status === 'Resolved' && (
                  <div className="bg-[#DCFCE7] border border-[#BBF7D0] text-[#166534] rounded-md p-3.5 text-xs space-y-1">
                    <p className="font-semibold">
                      Moderator Decision: {detail.dispute.resolution?.replace(/_/g, ' ')} (by{' '}
                      {detail.dispute.resolvedByName})
                    </p>
                    <p>Reason: {detail.dispute.resolutionReason}</p>
                  </div>
                )}
              </section>
            )}

            {/* Post-Session Rating & Review */}
            {(detail.canReview || detail.reviews.length > 0) && (
              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Star className="w-4 h-4 text-[#B45309] fill-[#B45309]" aria-hidden="true" />
                  <h3 className="font-display text-base font-semibold text-[#0F2137]">
                    Session ratings &amp; feedback
                  </h3>
                </div>

                {detail.canReview && (
                  <form
                    onSubmit={(e) => void handleSubmitReview(e)}
                    className="bg-[#F9F8F5] border border-[#E2DFD7] rounded-md p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-[#0F2137]">
                      Rate your session with {detail.partnerProfile.name}
                    </p>
                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setRating(num)}
                          className={`px-3 py-1 rounded border text-xs font-mono font-semibold ${
                            rating === num
                              ? 'bg-[#0D6E6E] text-white border-[#0D6E6E]'
                              : 'bg-white text-[#0F2137] border-[#C5C0B4]'
                          }`}
                        >
                          {num} ★
                        </button>
                      ))}
                    </div>
                    <div>
                      <label htmlFor="rev-comment" className="block text-xs text-[#42546B] mb-1">
                        Optional comment (max 500 characters)
                      </label>
                      <textarea
                        id="rev-comment"
                        rows={2}
                        maxLength={500}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="How was the teaching, clarity, and punctuality?"
                        className="w-full rounded-md border border-[#C5C0B4] bg-white px-3 py-2 text-sm text-[#0F2137]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={reviewBusy}
                      className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold hover:bg-[#095656] disabled:opacity-50"
                    >
                      {reviewBusy ? 'Submitting…' : 'Submit review'}
                    </button>
                  </form>
                )}

                {detail.reviews.length > 0 && (
                  <ul className="divide-y divide-[#E2DFD7]">
                    {detail.reviews.map((r) => (
                      <li key={r.id} className="py-2.5 first:pt-0 last:pb-0 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#0F2137]">
                            {r.authorName} rated <span className="font-mono">{r.rating}/5 ★</span>
                          </span>
                          <span className="font-mono text-[#64748B]">
                            {formatDateTimeWithZone(r.createdAtUtc)}
                          </span>
                        </div>
                        {r.comment && <p className="text-sm text-[#42546B]">{r.comment}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* Timeline & Plain-Text Booking Thread */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
                <h3 className="font-display text-base font-semibold text-[#0F2137]">
                  Booking timeline
                </h3>
                <BookingTimeline events={bk.timeline} />
              </section>

              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
                      <h3 className="font-display text-base font-semibold text-[#0F2137]">
                        Session messages
                      </h3>
                    </div>
                    <span className="text-[11px] text-[#64748B]">Plain text · booking-scoped</span>
                  </div>

                  {detail.messages.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-4">
                      {detail.viewerRole === 'admin' && !detail.dispute
                        ? 'Private participant messages remain hidden from admins unless disputed or reported.'
                        : 'No messages in this booking thread yet.'}
                    </p>
                  ) : (
                    <ul className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {detail.messages.map((m) => {
                        const mine = m.senderId === session.user?.id;
                        return (
                          <li
                            key={m.id}
                            className={`rounded-md p-3 border text-xs ${
                              mine
                                ? 'bg-[#E6F3F3] border-[#B2D8D8]'
                                : 'bg-[#F9F8F5] border-[#E2DFD7]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-semibold text-[#0F2137]">{m.senderName}</span>
                              <span className="font-mono text-[11px] text-[#64748B]">
                                {formatDateTimeWithZone(m.createdAtUtc)}
                              </span>
                            </div>
                            <p className="text-sm text-[#0F2137] whitespace-pre-wrap break-words">
                              {m.body}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {isParticipant && (
                  <form onSubmit={(e) => void handleSendMessage(e)} className="space-y-2 pt-3 border-t border-[#E2DFD7]">
                    <label htmlFor="booking-msg-input" className="sr-only">
                      Message partner
                    </label>
                    <textarea
                      id="booking-msg-input"
                      rows={2}
                      maxLength={1000}
                      value={msgText}
                      onChange={(e) => setMsgText(e.target.value)}
                      placeholder="Write a plain-text message (max 1000 chars)…"
                      className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm text-[#0F2137]"
                    />
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] text-[#64748B]">
                        {msgText.length}/1000
                      </span>
                      <button
                        type="submit"
                        disabled={msgBusy || !msgText.trim()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656] disabled:opacity-40"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{msgBusy ? 'Sending…' : 'Send'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </div>
          </div>
        )}
      </div>

      {/* Accept Booking Modal */}
      <ModalDialog open={acceptOpen} title="Accept session with meeting link" onClose={() => setAcceptOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAcceptOpen(false);
            void runAction(
              async (k) => {
                await api.acceptBooking(tenantSlug, bookingId, acceptLink, k);
              },
              'Booking accepted! Meeting link saved privately for both participants.'
            );
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <a
              href="https://meet.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#0D6E6E] px-3 py-2 text-xs font-semibold text-[#0D6E6E]"
            >
              Create Google Meet <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <p className="text-xs text-[#42546B]">
              In Google Meet, select New meeting → Create a meeting for later. Copy the link and paste it below.
              Only the booking participants can see the saved link.
            </p>
          </div>
          <div>
            <label htmlFor="accept-url" className="block text-xs font-medium text-[#0F2137] mb-1">
              HTTPS Meeting Link
            </label>
            <input
              id="accept-url"
              type="url"
              required
              value={acceptLink}
              onChange={(e) => setAcceptLink(e.target.value)}
              placeholder="https://meet.google.com/…"
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm font-mono text-[#0F2137]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAcceptOpen(false)}
              className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValidHttpsUrl(acceptLink)}
              className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold disabled:opacity-40"
            >
              Confirm accept
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Decline Modal */}
      <ModalDialog open={declineOpen} title="Decline booking request" onClose={() => setDeclineOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDeclineOpen(false);
            void runAction(
              async (k) => {
                await api.declineBooking(tenantSlug, bookingId, declineReason, k);
              },
              'Request declined and credits returned to learner.'
            );
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="decline-reason" className="block text-xs font-medium text-[#0F2137] mb-1">
              Optional reason (max 200 characters)
            </label>
            <textarea
              id="decline-reason"
              rows={3}
              maxLength={200}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="e.g., Schedule changed this evening — please pick another slot."
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeclineOpen(false)}
              className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
            >
              Back
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#991B1B] text-white text-xs font-semibold"
            >
              Decline &amp; release hold
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Cancel Scheduled Booking Modal with 24h Rule Preview */}
      <ModalDialog open={cancelOpen} title="Confirm booking cancellation" onClose={() => setCancelOpen(false)}>
        {bk && (
          <div className="space-y-4 text-sm">
            {isLearner && hoursBeforeStart < 24 ? (
              <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] rounded-md p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Late learner cancellation (&lt; 24 hours before start)</span>
                </div>
                <p>
                  Because this session starts in less than 24 hours, the{' '}
                  <strong className="font-mono">{formatCredits(bk.creditCostHundredths)}</strong>{' '}
                  escrow hold will be split equally:
                </p>
                <ul className="list-disc pl-4 font-mono">
                  <li>{formatCredits(cancelSplitLearner)} refunded to your available balance</li>
                  <li>{formatCredits(cancelSplitTeacher)} awarded to {bk.teacherName}</li>
                </ul>
              </div>
            ) : (
              <p className="text-xs text-[#42546B]">
                {isLearner
                  ? `Cancelling >= 24 hours before start issues a full 100% refund (${formatCredits(
                      bk.creditCostHundredths
                    )}) to your wallet.`
                  : `Teacher cancellation issues a full 100% refund (${formatCredits(
                      bk.creditCostHundredths
                    )}) to the learner and records a reliability strike.`}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelOpen(false)}
                className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
              >
                Keep session
              </button>
              <button
                type="button"
                onClick={() => {
                  setCancelOpen(false);
                  void runAction(
                    async (k) => {
                      await api.cancelBooking(tenantSlug, bk.id, k);
                    },
                    isLearner && hoursBeforeStart < 24
                      ? `Late cancel processed: ${formatCredits(cancelSplitLearner)} refunded, ${formatCredits(
                          cancelSplitTeacher
                        )} awarded to teacher.`
                      : 'Booking cancelled and full hold refunded.'
                  );
                }}
                className="px-4 py-2 rounded-md bg-[#991B1B] text-white text-xs font-semibold"
              >
                Confirm cancellation
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Replace Meeting Link Modal */}
      <ModalDialog open={linkModalOpen} title="Update private meeting link" onClose={() => setLinkModalOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setLinkModalOpen(false);
            void runAction(
              async () => {
                await api.updateMeetingLink(tenantSlug, bookingId, editedLink);
              },
              'Meeting link updated.'
            );
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <a
              href="https://meet.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#0D6E6E] px-3 py-2 text-xs font-semibold text-[#0D6E6E]"
            >
              Create Google Meet <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <p className="text-xs text-[#42546B]">
              In Google Meet, select New meeting → Create a meeting for later. Copy the link and paste it below.
              Only the booking participants can see the saved link.
            </p>
          </div>
          <div>
            <label htmlFor="edit-url" className="block text-xs font-medium text-[#0F2137] mb-1">
              HTTPS Meeting URL
            </label>
            <input
              id="edit-url"
              type="url"
              required
              value={editedLink}
              onChange={(e) => setEditedLink(e.target.value)}
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLinkModalOpen(false)}
              className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValidHttpsUrl(editedLink)}
              className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold disabled:opacity-40"
            >
              Save HTTPS link
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Open Dispute Modal */}
      <ModalDialog open={disputeOpen} title="Open a session dispute" onClose={() => setDisputeOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDisputeOpen(false);
            void runAction(
              async (k) => {
                await api.openDispute(
                  tenantSlug,
                  bookingId,
                  {
                    reasonCategory: disputeCategory,
                    statement: disputeStatement,
                    evidenceUrl: disputeEvidenceUrl.trim() || undefined,
                  },
                  k
                );
                setDisputeStatement('');
                setDisputeEvidenceUrl('');
              },
              'Session dispute opened. Escrow hold is frozen pending moderator review.'
            );
          }}
          className="space-y-4"
        >
          <p className="text-xs text-[#42546B]">
            Opening a dispute freezes auto-release and keeps credits held until a community moderator resolves the case (SLA: 3 business days).
          </p>
          <div>
            <label htmlFor="disp-cat" className="block text-xs font-medium text-[#0F2137] mb-1">
              Issue category
            </label>
            <select
              id="disp-cat"
              value={disputeCategory}
              onChange={(e) => setDisputeCategory(e.target.value as DisputeCase['reasonCategory'])}
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
            >
              <option value="teacher_no_show">Teacher did not join</option>
              <option value="not_as_described">Session not as described / ended early</option>
              <option value="technical_failure">Severe technical failure prevented session</option>
              <option value="other">Other session issue</option>
            </select>
          </div>
          <div>
            <label htmlFor="disp-stmt" className="block text-xs font-medium text-[#0F2137] mb-1">
              Evidence statement (10–1000 characters)
            </label>
            <textarea
              id="disp-stmt"
              rows={4}
              required
              minLength={10}
              maxLength={1000}
              value={disputeStatement}
              onChange={(e) => setDisputeStatement(e.target.value)}
              placeholder="Explain what happened clearly with times…"
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="disp-url" className="block text-xs font-medium text-[#0F2137] mb-1">
              Optional HTTPS evidence URL
            </label>
            <input
              id="disp-url"
              type="url"
              value={disputeEvidenceUrl}
              onChange={(e) => setDisputeEvidenceUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDisputeOpen(false)}
              className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={disputeStatement.trim().length < 10}
              className="px-4 py-2 rounded-md bg-[#991B1B] text-white text-xs font-semibold disabled:opacity-40"
            >
              Freeze hold &amp; open dispute
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Contest No-Show Modal */}
      <ModalDialog open={contestOpen} title="Contest learner no-show claim" onClose={() => setContestOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setContestOpen(false);
            void runAction(
              async (k) => {
                await api.contestNoShow(tenantSlug, bookingId, contestStatement, k);
                setContestStatement('');
              },
              'No-show claim contested and converted into a moderator dispute.'
            );
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="contest-stmt" className="block text-xs font-medium text-[#0F2137] mb-1">
              Your explanation (min 10 characters)
            </label>
            <textarea
              id="contest-stmt"
              rows={4}
              required
              minLength={10}
              value={contestStatement}
              onChange={(e) => setContestStatement(e.target.value)}
              placeholder="Explain why you could not join or confirm you waited in the room…"
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setContestOpen(false)}
              className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={contestStatement.trim().length < 10}
              className="px-4 py-2 rounded-md bg-[#92400E] text-white text-xs font-semibold disabled:opacity-40"
            >
              Contest &amp; escalate
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Safety Report Modal (No Escrow Freeze) */}
      <ModalDialog open={safetyOpen} title="Submit safety report" onClose={() => setSafetyOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSafetyOpen(false);
            void runAction(
              async () => {
                const rep = await api.submitSafetyReport(tenantSlug, {
                  targetType: 'booking',
                  targetId: bookingId,
                  targetLabel: bk ? `Booking #${bk.referenceCode} (${bk.skillName})` : bookingId,
                  category: safetyCategory,
                  description: safetyDescription,
                });
                setSafetyDescription('');
                setGlobalNotice({
                  type: 'success',
                  text: `Safety report ${rep.referenceNumber} logged for moderation.`,
                });
              },
              'Safety report logged.'
            );
          }}
          className="space-y-4"
        >
          <p className="text-xs text-[#42546B]">
            Safety reports alert community moderators immediately and do not alter or freeze credit holds.
          </p>
          <div>
            <label htmlFor="safe-cat" className="block text-xs font-medium text-[#0F2137] mb-1">
              Reason category
            </label>
            <select
              id="safe-cat"
              value={safetyCategory}
              onChange={(e) => setSafetyCategory(e.target.value)}
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
            >
              <option value="Unsafe or disrespectful conduct">Unsafe or disrespectful conduct</option>
              <option value="Off-platform payment solicitation">Off-platform payment solicitation</option>
              <option value="Abusive message in thread">Abusive message in thread</option>
              <option value="Other safety issue">Other safety issue</option>
            </select>
          </div>
          <div>
            <label htmlFor="safe-desc" className="block text-xs font-medium text-[#0F2137] mb-1">
              Details (10–1000 characters)
            </label>
            <textarea
              id="safe-desc"
              rows={4}
              required
              minLength={10}
              maxLength={1000}
              value={safetyDescription}
              onChange={(e) => setSafetyDescription(e.target.value)}
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSafetyOpen(false)}
              className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={safetyDescription.trim().length < 10}
              className="px-4 py-2 rounded-md bg-[#991B1B] text-white text-xs font-semibold disabled:opacity-40"
            >
              Submit safety report
            </button>
          </div>
        </form>
      </ModalDialog>
    </AppShell>
  );
};
