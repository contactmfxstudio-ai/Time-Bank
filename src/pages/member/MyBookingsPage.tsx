import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useApp } from '../../context/AppContext';
import { Booking } from '../../types/domain';
import { formatCredits, formatDateTimeWithZone } from '../../utils/format';

type TabKey = 'pending' | 'upcoming' | 'past' | 'cancelled';
type RoleFilter = 'all' | 'learner' | 'teacher';

export const MyBookingsPage: React.FC<{ tenantSlug: string }> = ({ tenantSlug }) => {
  const { api, navigate, tenantEpoch, session } = useApp();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [activeTab, setActiveTab] = useState<TabKey>('upcoming');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getBookings(tenantSlug, { role: roleFilter });
      setBookings(list);
    } catch (err) {
      setBookings([]);
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setBookings([]);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantEpoch, roleFilter]);

  const buckets = useMemo(() => {
    return {
      pending: bookings.filter((b) => b.status === 'Requested'),
      upcoming: bookings.filter((b) => b.status === 'Scheduled' || b.status === 'Delivered'),
      past: bookings.filter(
        (b) => b.status === 'Completed' || b.status === 'Disputed' || b.status === 'Resolved'
      ),
      cancelled: bookings.filter(
        (b) => b.status === 'Cancelled' || b.status === 'Declined' || b.status === 'Expired'
      ),
    };
  }, [bookings]);

  const activeRows = buckets[activeTab];

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="bookings" pageTitle="My Bookings">
      <div className="space-y-5">
        {/* Role Filter + Status Tabs */}
        <section className="bg-white border border-[#E2DFD7] rounded-lg p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex rounded-md border border-[#E2DFD7] p-0.5 bg-[#F9F8F5] self-start">
              {(
                [
                  { id: 'all', label: 'All bookings' },
                  { id: 'learner', label: 'As learner' },
                  { id: 'teacher', label: 'As teacher' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoleFilter(r.id)}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                    roleFilter === r.id
                      ? 'bg-[#0F2137] text-white'
                      : 'text-[#42546B] hover:text-[#0F2137]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => navigate(`/t/${tenantSlug}/explore`)}
              className="px-3.5 py-1.5 rounded-md bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656] self-start sm:self-auto"
            >
              Book new session
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Booking lifecycle sections"
            className="flex flex-wrap gap-2 border-t border-[#F2F0EB] pt-3"
          >
            {(
              [
                { id: 'pending', label: 'Pending' },
                { id: 'upcoming', label: 'Upcoming & active' },
                { id: 'past', label: 'Completed & disputed' },
                { id: 'cancelled', label: 'Cancelled & expired' },
              ] as const
            ).map((t) => {
              const count = buckets[t.id].length;
              const selected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={selected}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                    selected
                      ? 'bg-[#E6F3F3] border-[#0D6E6E] text-[#084C4C]'
                      : 'bg-white border-[#E2DFD7] text-[#42546B] hover:bg-[#F9F8F5]'
                  }`}
                >
                  {t.label}{' '}
                  <span className="font-mono ml-1 tabular-nums">({count})</span>
                </button>
              );
            })}
          </div>
        </section>

        {loading && <LoadingSkeleton rows={3} label="Loading your bookings…" />}
        {!loading && error != null && <ErrorBanner error={error} onRetry={() => void load()} />}

        {!loading && error == null && activeRows.length === 0 && (
          <EmptyState
            title="No bookings in this section"
            description="When you request or accept skill-exchange sessions in this community, they appear here."
            actionLabel="Explore teachers"
            onAction={() => navigate(`/t/${tenantSlug}/explore`)}
          />
        )}

        {!loading && activeRows.length > 0 && (
          <div className="space-y-3">
            {activeRows.map((bk) => {
              const isTeacher = bk.teacherId === session.user?.id;
              const partnerName = isTeacher ? bk.learnerName : bk.teacherName;
              return (
                <article
                  key={bk.id}
                  className="bg-white border border-[#E2DFD7] rounded-lg p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#C5C0B4]"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[#64748B]">#{bk.referenceCode}</span>
                      <StatusBadge status={bk.status} outcomeCode={bk.outcomeCode} />
                      <span className="text-xs font-medium text-[#0D6E6E]">
                        {isTeacher ? 'As teacher' : 'As learner'}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-[#0F2137]">
                      {bk.skillName} with {partnerName}
                    </h3>
                    <p className="text-xs text-[#42546B]">
                      {formatDateTimeWithZone(bk.startTimeUtc)} ·{' '}
                      <span className="font-mono tabular-nums">
                        {bk.durationMinutes} min · {formatCredits(bk.creditCostHundredths)}
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/t/${tenantSlug}/bookings/${bk.id}`)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md border border-[#C5C0B4] bg-[#F9F8F5] text-xs font-semibold text-[#0F2137] hover:bg-[#F2F0EB] shrink-0 whitespace-nowrap"
                  >
                    <span>Open booking</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
};
