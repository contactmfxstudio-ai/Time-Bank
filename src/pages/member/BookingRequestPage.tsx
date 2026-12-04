import { DemoLessonLink, hasDemoLesson } from '../../components/ui/DemoLessonLink';
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Calendar, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Avatar } from '../../components/ui/Avatar';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { useApp } from '../../context/AppContext';
import { ApiError, DurationMinutes, MemberProfile, WalletSummary } from '../../types/domain';
import {
  durationToHundredths,
  formatCredits,
  formatDateTimeWithZone,
  generateSubmissionKey,
} from '../../utils/format';

const DURATIONS: DurationMinutes[] = [30, 60, 90, 120];
const DAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

interface SuggestedSlotOption {
  startTimeUtc: string;
  label: string;
}

/**
 * Compute upcoming future slot start times inside the teacher's weekly availability slots
 * using Asia/Kolkata (+05:30) or UTC offset cleanly so validation succeeds reliably.
 */
function buildSuggestedSlots(
  profile: MemberProfile,
  durationMinutes: DurationMinutes
): SuggestedSlotOption[] {
  const results: SuggestedSlotOption[] = [];
  const now = Date.now();
  // Look ahead 10 days for matching weekly slots
  for (let offsetDays = 0; offsetDays < 10 && results.length < 8; offsetDays += 1) {
    const candidateDay = new Date(now + offsetDays * 86400 * 1000);
    // Determine IST calendar date string (YYYY-MM-DD) & weekday in teacher's timezone
    const tz = profile.timezone || 'Asia/Kolkata';
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    }).formatToParts(candidateDay);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const weekday = get('weekday');
    const dateStr = `${get('year')}-${get('month')}-${get('day')}`;

    const matchingSlots = profile.weeklyAvailability.filter((s) => s.dayOfWeek === weekday);
    for (const slot of matchingSlots) {
      const [sh, sm] = slot.startTime.split(':').map(Number);
      const [eh, em] = slot.endTime.split(':').map(Number);
      const slotSpan = eh * 60 + em - (sh * 60 + sm);
      if (slotSpan < durationMinutes) continue;

      // Construct ISO string in +05:30 for Asia/Kolkata, else UTC fallback
      const offsetSuffix = tz === 'Asia/Kolkata' ? '+05:30' : 'Z';
      const hh = String(sh).padStart(2, '0');
      const mm = String(sm).padStart(2, '0');
      const parsed = new Date(`${dateStr}T${hh}:${mm}:00${offsetSuffix}`);
      if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > now + 30 * 60 * 1000) {
        results.push({
          startTimeUtc: parsed.toISOString(),
          label: formatDateTimeWithZone(parsed.toISOString(), tz),
        });
      }
    }
  }
  return results;
}

export const BookingRequestPage: React.FC<{
  tenantSlug: string;
  teacherId: string;
  initialSkillId?: string;
}> = ({ tenantSlug, teacherId, initialSkillId }) => {
  const { api, navigate, tenantEpoch, session, setGlobalNotice } = useApp();

  const [teacher, setTeacher] = useState<MemberProfile | null>(null);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);

  const [skillId, setSkillId] = useState(initialSkillId ?? '');
  const [duration, setDuration] = useState<DurationMinutes>(60);
  const [selectedStartUtc, setSelectedStartUtc] = useState('');
  const [message, setMessage] = useState('');

  // Persisted idempotency key for the active draft — reused on timeout/network retry!
  const [submissionKey, setSubmissionKey] = useState(() => generateSubmissionKey('book'));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [timeoutNotice, setTimeoutNotice] = useState(false);

  const activeTenantName =
    session.memberships.find((m) => m.tenantSlug === tenantSlug)?.tenantName ?? tenantSlug;

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [profRes, walletRes] = await Promise.all([
        api.getTeacherProfile(tenantSlug, teacherId),
        api.getWallet(tenantSlug, { page: 1, pageSize: 5 }),
      ]);
      setTeacher(profRes.profile);
      setWallet(walletRes.wallet);
      if (profRes.profile.offeredSkills.length > 0) {
        const hasInitial =
          initialSkillId && profRes.profile.offeredSkills.some((s) => s.skillId === initialSkillId);
        setSkillId(hasInitial ? initialSkillId! : profRes.profile.offeredSkills[0].skillId);
      }
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, teacherId, tenantEpoch]);

  const suggestedSlots = useMemo(() => {
    if (!teacher) return [];
    return buildSuggestedSlots(teacher, duration);
  }, [teacher, duration]);

  useEffect(() => {
    if (suggestedSlots.length > 0 && !suggestedSlots.some((s) => s.startTimeUtc === selectedStartUtc)) {
      setSelectedStartUtc(suggestedSlots[0].startTimeUtc);
    }
  }, [suggestedSlots, selectedStartUtc]);

  const costHundredths = durationToHundredths(duration);
  const availableHundredths = wallet?.availableHundredths ?? 0;
  const insufficientCredits = wallet !== null && availableHundredths < costHundredths;

  const resetDraftKey = () => {
    setSubmissionKey(generateSubmissionKey('book'));
    setTimeoutNotice(false);
    setSubmitError(null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!teacher || !selectedStartUtc || !skillId || submitting) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await api.createBooking(tenantSlug, {
        teacherId: teacher.userId,
        skillId,
        startTimeUtc: selectedStartUtc,
        durationMinutes: duration,
        message: message.trim() || undefined,
        submissionKey,
      });
      setWallet(res.wallet);
      setGlobalNotice({
        type: 'success',
        text: `Booking request #${res.booking.referenceCode} sent! ${formatCredits(
          res.booking.creditCostHundredths
        )} held in escrow.`,
      });
      navigate(`/t/${tenantSlug}/bookings/${res.booking.id}`);
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiError && (err.code === 'NETWORK_TIMEOUT' || err.code === 'OFFLINE')) {
        setTimeoutNotice(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshState = async () => {
    try {
      const [wRes, bRes] = await Promise.all([
        api.getWallet(tenantSlug, { page: 1, pageSize: 5 }),
        api.getBookings(tenantSlug, { role: 'learner', tab: 'pending' }),
      ]);
      setWallet(wRes.wallet);
      const matching = bRes.find((b) => b.submissionKey === submissionKey);
      if (matching) {
        setGlobalNotice({
          type: 'info',
          text: `Found existing booking #${matching.referenceCode} from your earlier submission.`,
        });
        navigate(`/t/${tenantSlug}/bookings/${matching.id}`);
      } else {
        setGlobalNotice({
          type: 'info',
          text: 'Latest wallet & pending bookings checked — no duplicate request was saved yet. You can retry safely.',
        });
      }
    } catch (err) {
      setSubmitError(err);
    }
  };

  if (hasDemoLesson(teacherId)) {
    return (
      <AppShell tenantSlug={tenantSlug} activeNav="explore" pageTitle="Demo lesson">
        <section className="space-y-3 rounded-lg border border-[#E2DFD7] bg-white p-5">
          <h2 className="font-display text-lg font-semibold text-[#0F2137]">Practice at your own pace</h2>
          <p className="text-sm text-[#42546B]">This demo profile has a self-guided lesson. No credits or meeting booking are needed.</p>
          <DemoLessonLink userId={teacherId} />
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="explore" pageTitle="Request a Session">
      <div className="max-w-3xl space-y-5">
        <button
          type="button"
          onClick={() => navigate(`/t/${tenantSlug}/teachers/${teacherId}`)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#42546B] hover:text-[#0F2137]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to teacher profile</span>
        </button>

        {loading && <LoadingSkeleton rows={4} label="Loading teacher availability and wallet…" />}
        {!loading && loadError != null && <ErrorBanner error={loadError} onRetry={() => void loadData()} />}

        {!loading && teacher && wallet && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
            {/* Teacher Summary Header */}
            <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={teacher.name} src={teacher.avatarUrl} size="lg" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#0D6E6E]">{activeTenantName}</p>
                  <h2 className="font-display text-lg font-bold text-[#0F2137] truncate">
                    Book a 1-on-1 session with {teacher.name}
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Teacher timezone: {teacher.timezone} · Weekly slots:{' '}
                    {teacher.weeklyAvailability
                      .slice()
                      .sort((a, b) => (DAY_INDEX[a.dayOfWeek] ?? 0) - (DAY_INDEX[b.dayOfWeek] ?? 0))
                      .map((s) => `${s.dayOfWeek} ${s.startTime}–${s.endTime}`)
                      .join(', ')}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-[#64748B]">Available balance</p>
                <p className="font-mono text-base font-semibold text-[#0D6E6E] tabular-nums">
                  {formatCredits(wallet.availableHundredths)}
                </p>
              </div>
            </section>

            {/* Skill & Duration Selection */}
            <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-5">
              <div>
                <label htmlFor="book-skill" className="block text-sm font-semibold text-[#0F2137] mb-1.5">
                  1. Choose skill
                </label>
                <select
                  id="book-skill"
                  value={skillId}
                  onChange={(e) => {
                    setSkillId(e.target.value);
                    resetDraftKey();
                  }}
                  className="w-full rounded-md border border-[#C5C0B4] bg-white px-3 py-2 text-sm text-[#0F2137]"
                >
                  {teacher.offeredSkills.map((sk) => (
                    <option key={sk.id} value={sk.skillId}>
                      {sk.skillName} ({sk.level}) — {sk.categoryName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="text-sm font-semibold text-[#0F2137] mb-2">2. Session duration &amp; credit cost</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {DURATIONS.map((d) => {
                    const cost = durationToHundredths(d);
                    const active = duration === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setDuration(d);
                          resetDraftKey();
                        }}
                        className={`p-3 rounded-md border text-left transition-colors ${
                          active
                            ? 'bg-[#E6F3F3] border-[#0D6E6E] text-[#084C4C]'
                            : 'bg-[#F9F8F5] border-[#E2DFD7] text-[#0F2137] hover:bg-[#F2F0EB]'
                        }`}
                      >
                        <p className="font-mono text-sm font-bold tabular-nums">{d} min</p>
                        <p className="font-mono text-xs tabular-nums mt-0.5">{formatCredits(cost)}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Insufficient Balance Guidance (FR-WAL-05) */}
              {insufficientCredits && (
                <div
                  role="alert"
                  className="bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] rounded-lg p-4 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="text-sm">
                      <p className="font-semibold">
                        Insufficient Time Credits in {activeTenantName}
                      </p>
                      <p className="text-xs mt-0.5">
                        This {duration}-minute session requires{' '}
                        <span className="font-mono font-semibold">{formatCredits(costHundredths)}</span>,
                        but your available balance is{' '}
                        <span className="font-mono font-semibold">
                          {formatCredits(availableHundredths)}
                        </span>
                        . Shorten the session or earn credits by teaching a skill.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 pl-6 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => navigate(`/t/${tenantSlug}/profile`)}
                      className="underline hover:text-[#0F2137]"
                    >
                      Offer a skill to earn credits →
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/t/${tenantSlug}/dashboard`)}
                      className="underline hover:text-[#0F2137]"
                    >
                      View community demand suggestions →
                    </button>
                  </div>
                </div>
              )}

              <div>
                <p className="text-sm font-semibold text-[#0F2137] mb-1">
                  3. Select an available time ({teacher.timezone})
                </p>
                <p className="text-xs text-[#64748B] mb-2.5">
                  Times shown below fall inside {teacher.name}’s weekly availability windows.
                </p>
                {suggestedSlots.length === 0 ? (
                  <p className="text-sm text-[#991B1B]">
                    No slots fit {duration} minutes in the next 10 days. Try a shorter duration.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {suggestedSlots.map((opt) => {
                      const active = selectedStartUtc === opt.startTimeUtc;
                      return (
                        <button
                          key={opt.startTimeUtc}
                          type="button"
                          onClick={() => {
                            setSelectedStartUtc(opt.startTimeUtc);
                            resetDraftKey();
                          }}
                          className={`flex items-center justify-between px-3 py-2.5 rounded-md border text-xs font-medium text-left ${
                            active
                              ? 'bg-[#0D6E6E] text-white border-[#0D6E6E]'
                              : 'bg-white text-[#0F2137] border-[#C5C0B4] hover:bg-[#F9F8F5]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="font-mono tabular-nums">{opt.label}</span>
                          </span>
                          {active && <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="book-msg" className="block text-sm font-semibold text-[#0F2137] mb-1">
                  4. Optional note for {teacher.name}
                </label>
                <textarea
                  id="book-msg"
                  rows={3}
                  maxLength={500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share what topic or questions you'd like to cover…"
                  className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm text-[#0F2137]"
                />
              </div>
            </section>

            {/* Escrow & Cancellation Policy Summary */}
            <section className="bg-[#F2F0EB] border border-[#E2DFD7] rounded-lg p-4 space-y-2 text-xs text-[#42546B]">
              <div className="flex items-center justify-between font-semibold text-[#0F2137]">
                <span>Escrow &amp; cancellation terms</span>
                <span className="font-mono tabular-nums">
                  Hold on submit: {formatCredits(costHundredths)}
                </span>
              </div>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  {formatCredits(costHundredths)} moves from Available to Held immediately when requested.
                </li>
                <li>
                  Requests expire automatically if unanswered within 48 hours (or before start time), returning 100%.
                </li>
                <li>
                  Free cancellation at least 24 hours before start; learner cancel under 24 hours splits 50% to the teacher and 50% refunded.
                </li>
              </ul>
              <p className="font-mono text-[11px] text-[#64748B] pt-1">
                Idempotency key: {submissionKey}
              </p>
            </section>

            {submitError != null && (
              <div className="space-y-2">
                <ErrorBanner
                  error={submitError}
                  onRetry={() => void handleSubmit()}
                  retryLabel={timeoutNotice ? 'Retry with same submission key' : 'Retry'}
                />
                {timeoutNotice && (
                  <button
                    type="button"
                    onClick={() => void handleRefreshState()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D6E6E] hover:underline"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Fetch latest booking &amp; wallet state before retrying</span>
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Meeting link is generated privately once the teacher accepts.</span>
              </div>
              <button
                type="submit"
                disabled={submitting || insufficientCredits || !selectedStartUtc || !skillId}
                className="px-5 py-2.5 rounded-md bg-[#0D6E6E] text-white text-sm font-semibold hover:bg-[#095656] disabled:opacity-40 whitespace-nowrap"
              >
                {submitting
                  ? 'Placing escrow hold…'
                  : `Send request (${formatCredits(costHundredths)} hold)`}
              </button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
};
