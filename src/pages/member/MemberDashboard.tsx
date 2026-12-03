import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Compass,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { MemberDashboardData } from '../../types/domain';
import { AppShell } from '../../components/layout/AppShell';
import { Avatar } from '../../components/ui/Avatar';
import { BalanceDisplay } from '../../components/ui/BalanceDisplay';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { formatCredits, formatDateTimeWithZone } from '../../utils/format';

export const MemberDashboard: React.FC<{ tenantSlug: string }> = ({ tenantSlug }) => {
  const { api, navigate, tenantEpoch, session, setUnreadNotifications } = useApp();
  const [data, setData] = useState<MemberDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMemberDashboard(tenantSlug);
      setData(res);
      setUnreadNotifications(res.unreadNotificationsCount);
    } catch (err) {
      setData(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setData(null);
    void load();
    // Reload cleanly whenever tenantSlug or tenantEpoch changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantEpoch]);

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="dashboard" pageTitle="Member Dashboard">
      {loading && <LoadingSkeleton rows={4} label="Loading community dashboard…" />}

      {!loading && error != null && <ErrorBanner error={error} onRetry={() => void load()} />}

      {!loading && data && (
        <div className="space-y-6">
          {/* Welcome + Primary Actions */}
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#0D6E6E]">
                {data.tenant.name} · {data.tenant.region}
              </p>
              <h2 className="font-display text-xl font-bold text-[#0F2137]">
                Welcome back, {data.profile.name}
              </h2>
              <p className="text-sm text-[#42546B]">
                1 hour = 1.00 Time Credit. Credits in {data.tenant.name} stay scoped to this community.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => navigate(`/t/${tenantSlug}/explore`)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656] whitespace-nowrap"
              >
                <Compass className="w-4 h-4" aria-hidden="true" />
                <span>Find a teacher</span>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/t/${tenantSlug}/profile`)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#C5C0B4] bg-white text-[#0F2137] text-sm font-medium hover:bg-[#F2F0EB] whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>Manage skills</span>
              </button>
            </div>
          </section>

          {/* Tenant Wallet Summary */}
          <BalanceDisplay
            availableHundredths={data.wallet.availableHundredths}
            heldHundredths={data.wallet.heldHundredths}
            tenantName={data.tenant.name}
          />

          {/* Activity Summary Strip */}
          <section
            aria-label="Your exchange activity"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <div className="bg-white border border-[#E2DFD7] rounded-lg p-4">
              <p className="text-xs text-[#64748B]">Hours taught</p>
              <p className="font-mono text-xl font-semibold text-[#0F2137] mt-1 tabular-nums">
                {data.activitySummary.hoursTaught.toFixed(1)} h
              </p>
            </div>
            <div className="bg-white border border-[#E2DFD7] rounded-lg p-4">
              <p className="text-xs text-[#64748B]">Hours learned</p>
              <p className="font-mono text-xl font-semibold text-[#0F2137] mt-1 tabular-nums">
                {data.activitySummary.hoursLearned.toFixed(1)} h
              </p>
            </div>
            <div className="bg-white border border-[#E2DFD7] rounded-lg p-4">
              <p className="text-xs text-[#64748B]">Credits earned</p>
              <p className="font-mono text-xl font-semibold text-[#166534] mt-1 tabular-nums">
                +{formatCredits(data.activitySummary.creditsEarnedHundredths)}
              </p>
            </div>
            <div className="bg-white border border-[#E2DFD7] rounded-lg p-4">
              <p className="text-xs text-[#64748B]">Credits spent</p>
              <p className="font-mono text-xl font-semibold text-[#0F2137] mt-1 tabular-nums">
                {formatCredits(data.activitySummary.creditsSpentHundredths)}
              </p>
            </div>
          </section>

          {/* Main 2-Column Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Columns: Incoming Requests & Upcoming Sessions */}
            <div className="lg:col-span-2 space-y-6">
              {/* Incoming Teaching Requests */}
              <section className="bg-white border border-[#E2DFD7] rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E2DFD7] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-semibold text-[#0F2137]">
                      Incoming teaching requests
                    </h3>
                    <span className="font-mono text-xs text-[#64748B] tabular-nums">
                      ({data.incomingRequests.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/t/${tenantSlug}/bookings`)}
                    className="text-xs font-medium text-[#0D6E6E] hover:underline whitespace-nowrap"
                  >
                    All bookings
                  </button>
                </div>

                {data.incomingRequests.length === 0 ? (
                  <div className="p-5 text-sm text-[#64748B]">
                    No pending teaching requests right now.
                  </div>
                ) : (
                  <ul className="divide-y divide-[#E2DFD7]">
                    {data.incomingRequests.map((bk) => (
                      <li
                        key={bk.id}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-[#64748B]">
                              #{bk.referenceCode}
                            </span>
                            <StatusBadge status={bk.status} />
                            <span className="text-sm font-semibold text-[#0F2137]">
                              {bk.skillName}
                            </span>
                          </div>
                          <p className="text-xs text-[#42546B]">
                            Learner: <span className="font-medium text-[#0F2137]">{bk.learnerName}</span> ·{' '}
                            {formatDateTimeWithZone(bk.startTimeUtc, data.profile.timezone)} ·{' '}
                            <span className="font-mono tabular-nums">
                              {bk.durationMinutes} min ({formatCredits(bk.creditCostHundredths)})
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigate(`/t/${tenantSlug}/bookings/${bk.id}`)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656] shrink-0 whitespace-nowrap"
                        >
                          <span>Review &amp; respond</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Upcoming & Active Sessions */}
              <section className="bg-white border border-[#E2DFD7] rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E2DFD7] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
                    <h3 className="font-display text-base font-semibold text-[#0F2137]">
                      Scheduled &amp; active sessions
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/t/${tenantSlug}/bookings`)}
                    className="text-xs font-medium text-[#0D6E6E] hover:underline whitespace-nowrap"
                  >
                    Open My Bookings
                  </button>
                </div>

                {data.upcomingSessions.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No upcoming sessions"
                      description="Browse teachers in your community to schedule your next skill exchange."
                      actionLabel="Explore skills"
                      onAction={() => navigate(`/t/${tenantSlug}/explore`)}
                    />
                  </div>
                ) : (
                  <ul className="divide-y divide-[#E2DFD7]">
                    {data.upcomingSessions.map((bk) => {
                      const isTeacher = bk.teacherId === session.user?.id;
                      const partner = isTeacher ? bk.learnerName : bk.teacherName;
                      return (
                        <li
                          key={bk.id}
                          className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F9F8F5]"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-[#64748B]">
                                #{bk.referenceCode}
                              </span>
                              <StatusBadge status={bk.status} outcomeCode={bk.outcomeCode} />
                              <span className="text-sm font-semibold text-[#0F2137]">
                                {bk.skillName}
                              </span>
                            </div>
                            <p className="text-xs text-[#42546B]">
                              {isTeacher ? 'Teaching' : 'Learning from'}{' '}
                              <span className="font-medium text-[#0F2137]">{partner}</span> ·{' '}
                              {formatDateTimeWithZone(bk.startTimeUtc, data.profile.timezone)} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatCredits(bk.creditCostHundredths)}
                              </span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/t/${tenantSlug}/bookings/${bk.id}`)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#C5C0B4] bg-white text-[#0F2137] text-xs font-medium hover:bg-[#F2F0EB] shrink-0 whitespace-nowrap"
                          >
                            <span>Open session</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            {/* Right Column: Notifications, Teacher Demand, Rule-Based Recommendations */}
            <div className="space-y-6">
              {/* Unread Notifications Prompt */}
              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
                    <h3 className="font-display text-sm font-semibold text-[#0F2137]">
                      Notifications
                    </h3>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#0D6E6E] tabular-nums">
                    {data.unreadNotificationsCount} unread
                  </span>
                </div>
                <p className="text-xs text-[#42546B]">
                  Stay updated on booking approvals, escrow settlements, cancellations, and messages.
                </p>
                <button
                  type="button"
                  onClick={() => navigate(`/t/${tenantSlug}/notifications`)}
                  className="w-full py-2 rounded-md border border-[#C5C0B4] text-xs font-medium text-[#0F2137] hover:bg-[#F2F0EB]"
                >
                  Open notification inbox
                </button>
              </section>

              {/* Anonymised Demand for Teacher's Skills */}
              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold text-[#0F2137]">
                    Community demand for your skills
                  </h3>
                </div>
                {data.demandForMySkills.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    Add an offered skill in your profile to see anonymised learner demand.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {data.demandForMySkills.map((d) => (
                      <li
                        key={d.skillId}
                        className="flex items-center justify-between text-xs border-b border-[#F2F0EB] pb-2 last:border-b-0 last:pb-0"
                      >
                        <span className="font-medium text-[#0F2137]">{d.skillName}</span>
                        <span className="font-mono text-[#0D6E6E] tabular-nums">
                          {d.learnerCount} {d.learnerCount === 1 ? 'learner wants' : 'learners want'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => navigate(`/t/${tenantSlug}/profile`)}
                  className="text-xs font-medium text-[#0D6E6E] hover:underline"
                >
                  Adjust weekly availability →
                </button>
              </section>

              {/* Rule-Based Recommended Teachers */}
              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-[#0F2137]">
                  Recommended teachers
                </h3>
                {data.recommendedTeachers.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    Add skills you want to learn to see relevant community teachers.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {data.recommendedTeachers.map((t) => (
                      <li
                        key={t.userId}
                        className="border border-[#E2DFD7] rounded-md p-3 space-y-2 bg-[#F9F8F5]"
                      >
                        <div className="flex items-center gap-2.5">
                          <Avatar name={t.name} src={t.avatarUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F2137] truncate">{t.name}</p>
                            <p className="text-xs text-[#42546B] truncate">
                              {t.primarySkillName} · {t.level}
                            </p>
                          </div>
                        </div>
                        {t.recommendationReason && (
                          <p className="text-xs text-[#0D6E6E]">{t.recommendationReason}</p>
                        )}
                        <div className="flex items-center justify-between text-xs text-[#64748B]">
                          <span>
                            {t.ratingAvg !== null ? `${t.ratingAvg.toFixed(1)} ★` : 'New'} ·{' '}
                            {t.nextAvailableLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => navigate(`/t/${tenantSlug}/teachers/${t.userId}`)}
                            className="font-medium text-[#0D6E6E] hover:underline"
                          >
                            View profile
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
