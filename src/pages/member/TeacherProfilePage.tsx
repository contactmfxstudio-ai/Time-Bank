import { DemoLessonLink, hasDemoLesson } from '../../components/ui/DemoLessonLink';
import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Calendar,
  Flag,
  MapPin,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Avatar } from '../../components/ui/Avatar';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { useApp } from '../../context/AppContext';
import { MemberProfile, Review } from '../../types/domain';
import { formatDateOnly } from '../../utils/format';

export const TeacherProfilePage: React.FC<{ tenantSlug: string; userId: string }> = ({
  tenantSlug,
  userId,
}) => {
  const { api, navigate, tenantEpoch, session, setGlobalNotice } = useApp();
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState('Inappropriate content');
  const [reportDesc, setReportDesc] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportErr, setReportErr] = useState<string | null>(null);
  const [blockBusy, setBlockBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getTeacherProfile(tenantSlug, userId);
      setProfile(res.profile);
      setReviews(res.reviews);
    } catch (err) {
      setProfile(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setProfile(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, userId, tenantEpoch]);

  const handleToggleBlock = async () => {
    if (!profile) return;
    setBlockBusy(true);
    try {
      const nextBlock = !profile.isBlockedByViewer;
      await api.toggleBlockMember(tenantSlug, profile.userId, nextBlock);
      setProfile({ ...profile, isBlockedByViewer: nextBlock });
      setGlobalNotice({
        type: 'info',
        text: nextBlock
          ? `${profile.name} has been blocked. They can no longer find, message, or book you in this community.`
          : `${profile.name} has been unblocked.`,
      });
    } catch (err) {
      setGlobalNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update block preference.',
      });
    } finally {
      setBlockBusy(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setReportBusy(true);
    setReportErr(null);
    try {
      const rep = await api.submitSafetyReport(tenantSlug, {
        targetType: 'profile',
        targetId: profile.userId,
        targetLabel: profile.name,
        category: reportCategory,
        description: reportDesc,
      });
      setReportOpen(false);
      setReportDesc('');
      setGlobalNotice({
        type: 'success',
        text: `Safety report submitted (${rep.referenceNumber}). Community moderators will review it promptly.`,
      });
    } catch (err) {
      setReportErr(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setReportBusy(false);
    }
  };

  const isOwnProfile = session.user?.id === userId;

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="explore" pageTitle="Teacher Profile">
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => navigate(`/t/${tenantSlug}/explore`)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#42546B] hover:text-[#0F2137]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Explore</span>
        </button>

        {loading && <LoadingSkeleton rows={4} label="Loading member profile…" />}
        {!loading && error != null && <ErrorBanner error={error} onRetry={() => void load()} />}

        {!loading && profile && (
          <div className="space-y-6">
            {/* Header Card */}
            <section className="bg-white border border-[#E2DFD7] rounded-lg p-6 flex flex-col md:flex-row md:items-start justify-between gap-5">
              <div className="flex items-start gap-4">
                <Avatar name={profile.name} src={profile.avatarUrl} size="xl" />
                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl font-bold text-[#0F2137]">{profile.name}</h2>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#42546B]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#0D6E6E]" aria-hidden="true" />
                      <span>
                        {profile.city} ({profile.timezone})
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#0F2137]">
                      <Star className="w-3.5 h-3.5 text-[#B45309] fill-[#B45309]" aria-hidden="true" />
                      <span>
                        {profile.ratingAvg !== null
                          ? `${profile.ratingAvg.toFixed(1)} average (${profile.reviewCount} reviews)`
                          : `New (${profile.reviewCount} reviews)`}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#0D6E6E] font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reliability: {profile.reliabilityLabel}</span>
                    </span>
                  </div>
                  <p className="text-sm text-[#42546B] pt-1 max-w-2xl">
                    {profile.bio || 'No bio added yet.'}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Languages: {profile.languages.join(', ')} ·{' '}
                    <span className="font-mono tabular-nums">
                      {profile.completedSessionsCount} completed sessions
                    </span>
                  </p>
                </div>
              </div>

              {!isOwnProfile && (
                <div className="flex flex-col sm:flex-row md:flex-col gap-2 shrink-0">
                  {hasDemoLesson(profile.userId) && <DemoLessonLink userId={profile.userId} />}
                  {!hasDemoLesson(profile.userId) && !profile.isBlockedByViewer && profile.offeredSkills.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/t/${tenantSlug}/book/${profile.userId}?skillId=${encodeURIComponent(
                            profile.offeredSkills[0].skillId
                          )}`
                        )
                      }
                      className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656] whitespace-nowrap"
                    >
                      Book session
                    </button>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={blockBusy}
                      onClick={() => void handleToggleBlock()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#E2DFD7] text-xs font-medium text-[#42546B] hover:bg-[#F2F0EB]"
                    >
                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{profile.isBlockedByViewer ? 'Unblock' : 'Block'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#FECACA] text-xs font-medium text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Report</span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Offered Skills & Weekly Availability */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <section className="lg:col-span-2 bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
                <h3 className="font-display text-base font-semibold text-[#0F2137]">
                  Skills offered ({profile.offeredSkills.length})
                </h3>
                {profile.offeredSkills.length === 0 ? (
                  <p className="text-sm text-[#64748B]">This member has not listed offered skills yet.</p>
                ) : (
                  <div className="space-y-3">
                    {profile.offeredSkills.map((sk) => (
                      <div
                        key={sk.id}
                        className="border border-[#E2DFD7] rounded-md p-4 bg-[#F9F8F5] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-[#0F2137]">{sk.skillName}</span>
                            <span className="text-xs text-[#0D6E6E] font-medium">
                              · {sk.categoryName} · {sk.level}
                            </span>
                          </div>
                          <p className="text-xs text-[#42546B]">{sk.description}</p>
                          {sk.experienceNote && (
                            <p className="text-xs text-[#64748B]">{sk.experienceNote}</p>
                          )}
                        </div>
                        {!hasDemoLesson(profile.userId) && !isOwnProfile && !profile.isBlockedByViewer && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `/t/${tenantSlug}/book/${profile.userId}?skillId=${encodeURIComponent(
                                  sk.skillId
                                )}`
                              )
                            }
                            className="px-3 py-1.5 rounded-md bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656] shrink-0 whitespace-nowrap"
                          >
                            Book {sk.skillName}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
                  <h3 className="font-display text-base font-semibold text-[#0F2137]">
                    Weekly availability
                  </h3>
                </div>
                <p className="text-xs text-[#64748B]">Shown in {profile.timezone}</p>
                {profile.weeklyAvailability.length === 0 ? (
                  <p className="text-sm text-[#64748B]">No weekly slots configured.</p>
                ) : (
                  <ul className="space-y-2">
                    {profile.weeklyAvailability.map((slot) => (
                      <li
                        key={slot.id}
                        className="flex items-center justify-between px-3 py-2 rounded bg-[#F9F8F5] border border-[#E2DFD7] text-xs"
                      >
                        <span className="font-semibold text-[#0F2137]">{slot.dayOfWeek}</span>
                        <span className="font-mono tabular-nums text-[#42546B]">
                          {slot.startTime} – {slot.endTime}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {profile.wantedSkills.length > 0 && (
                  <div className="pt-3 border-t border-[#E2DFD7]">
                    <p className="text-xs font-semibold text-[#0F2137] mb-1">Looking to learn</p>
                    <p className="text-xs text-[#42546B]">
                      {profile.wantedSkills.map((w) => w.skillName).join(' · ')}
                    </p>
                  </div>
                )}
              </section>
            </div>

            {/* Public Reviews */}
            <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#0F2137]">
                Session reviews ({reviews.length})
              </h3>
              {reviews.length === 0 ? (
                <p className="text-sm text-[#64748B]">No written reviews yet.</p>
              ) : (
                <ul className="divide-y divide-[#E2DFD7]">
                  {reviews.map((rev) => (
                    <li key={rev.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#0F2137]">
                          {rev.authorName} ·{' '}
                          <span className="text-[#B45309] font-mono">{rev.rating}/5 ★</span>
                        </span>
                        <span className="font-mono text-[#64748B]">
                          {formatDateOnly(rev.createdAtUtc, profile.timezone)}
                        </span>
                      </div>
                      <p className="text-sm text-[#42546B]">{rev.comment}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>

      <ModalDialog open={reportOpen} title="Report safety or conduct concern" onClose={() => setReportOpen(false)}>
        <form onSubmit={(e) => void handleSubmitReport(e)} className="space-y-4">
          <p className="text-xs text-[#42546B]">
            Submitting a safety report creates a moderation case without freezing active bookings.
          </p>
          {reportErr && <ErrorBanner error={new Error(reportErr)} />}
          <div>
            <label htmlFor="report-cat" className="block text-xs font-medium text-[#0F2137] mb-1">
              Category
            </label>
            <select
              id="report-cat"
              value={reportCategory}
              onChange={(e) => setReportCategory(e.target.value)}
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm text-[#0F2137]"
            >
              <option value="Inappropriate content">Inappropriate profile content</option>
              <option value="Harassment or unsafe behaviour">Harassment or unsafe behaviour</option>
              <option value="Commercial solicitation">Commercial solicitation / asking for cash</option>
              <option value="Other">Other concern</option>
            </select>
          </div>
          <div>
            <label htmlFor="report-desc" className="block text-xs font-medium text-[#0F2137] mb-1">
              Description (10–1000 characters)
            </label>
            <textarea
              id="report-desc"
              rows={4}
              value={reportDesc}
              onChange={(e) => setReportDesc(e.target.value)}
              maxLength={1000}
              required
              placeholder="Describe the concern factually for community moderators…"
              className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm text-[#0F2137]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium text-[#42546B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reportBusy}
              className="px-4 py-2 rounded-md bg-[#991B1B] text-white text-xs font-medium hover:bg-[#7F1D1D] disabled:opacity-50"
            >
              {reportBusy ? 'Submitting…' : 'Submit report'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </AppShell>
  );
};
