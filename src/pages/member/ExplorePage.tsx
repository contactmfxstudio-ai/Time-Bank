import { DemoLessonLink, hasDemoLesson } from '../../components/ui/DemoLessonLink';
import { ExploreSkillCatalog } from '../../components/ui/ExploreSkillCatalog';
import React, { useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock3, Search, Star, X } from 'lucide-react';
import { ExploreQuery, ExploreResult } from '../../api/client';
import { AppShell } from '../../components/layout/AppShell';
import { Avatar } from '../../components/ui/Avatar';
import { SkillDiscoveryScene } from '../../components/ui/SkillDiscoveryScene';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { useApp } from '../../context/AppContext';
import { SkillLevel, WeeklyAvailabilitySlot } from '../../types/domain';

const DAYS: WeeklyAvailabilitySlot['dayOfWeek'][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LEVELS: SkillLevel[] = ['Beginner', 'Intermediate', 'Advanced'];

export const ExplorePage: React.FC<{ tenantSlug: string }> = ({ tenantSlug }) => {
  const { api, navigate, tenantEpoch } = useApp();
  const [queryText, setQueryText] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState<SkillLevel | ''>('');
  const [day, setDay] = useState<WeeklyAvailabilitySlot['dayOfWeek'] | ''>('');
  const [sort, setSort] = useState<'rating' | 'sessions'>('rating');
  const [page, setPage] = useState(1);

  const [result, setResult] = useState<ExploreResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = async (override?: Partial<ExploreQuery>) => {
    setLoading(true);
    setError(null);
    const trimmed = (override?.q ?? queryText).trim();
    const effectiveQ = trimmed.length >= 2 ? trimmed : undefined;
    try {
      const res = await api.exploreTeachers(tenantSlug, {
        q: effectiveQ,
        category: override?.category !== undefined ? override.category : category || undefined,
        level: override?.level !== undefined ? override.level : level || undefined,
        day: override?.day !== undefined ? override.day : day || undefined,
        sort: override?.sort ?? sort,
        page: override?.page ?? page,
        pageSize: 10,
      });
      setResult(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setResult(null);
    void load({ page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantEpoch, category, level, day, sort, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    void load({ page: 1 });
  };

  const clearFilters = () => {
    setQueryText('');
    setCategory('');
    setLevel('');
    setDay('');
    setSort('rating');
    setPage(1);
    void load({ q: '', category: '', level: '', day: '', page: 1 });
  };

  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="explore" pageTitle="Explore Skills">
      <div className="space-y-5">
        <section className="tb-explore-hero" aria-labelledby="explore-hero-title">
          <div className="tb-explore-copy">
            <h2 id="explore-hero-title">Find your <span>next skill.</span></h2>
            <p>Find a skill you want to learn and book time with someone in your community.</p>
            <span className="tb-explore-rate"><Clock3 size={16} aria-hidden="true" /> 1 hour = 1 Time Credit</span>
          </div>
          <SkillDiscoveryScene />
        </section>
        {/* Search & Filters Card */}
        <section className="tb-explore-panel p-4 sm:p-5 space-y-4">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <label htmlFor="explore-search-input" className="sr-only">
                Search skills or teachers (minimum 2 characters)
              </label>
              <input
                id="explore-search-input"
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search skills or teachers (min 2 chars, e.g. Python, Video Editing)…"
                className="w-full rounded-md border border-[#C5C0B4] bg-[#F9F8F5] pl-9 pr-3 py-2 text-sm text-[#0F2137]"
              />
            </div>
            <button
              type="submit"
              className="tb-explore-primary px-4 py-2 text-sm font-medium whitespace-nowrap"
            >
              Search
            </button>
          </form>

          {/* Category Filter Chips */}
          {result && result.categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by category">
              <button
                type="button"
                onClick={() => {
                  setCategory('');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-medium border transition-colors ${
                  category === ''
                    ? 'bg-[#0F2137] text-white border-[#0F2137]'
                    : 'bg-[#F9F8F5] text-[#42546B] border-[#E2DFD7] hover:bg-[#F2F0EB]'
                }`}
              >
                All categories
              </button>
              {result.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.id === category ? '' : cat.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium border transition-colors ${
                    category === cat.id
                      ? 'bg-[#0D6E6E] text-white border-[#0D6E6E]'
                      : 'bg-[#F9F8F5] text-[#42546B] border-[#E2DFD7] hover:bg-[#F2F0EB]'
                  }`}
                >
                  {cat.name}{' '}
                  <span className="font-mono opacity-80">({cat.teacherCount})</span>
                </button>
              ))}
            </div>
          )}

          {/* Secondary Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1 border-t border-[#F2F0EB]">
            <div>
              <label htmlFor="filter-level" className="block text-xs font-medium text-[#64748B] mb-1">
                Skill level
              </label>
              <select
                id="filter-level"
                value={level}
                onChange={(e) => {
                  setLevel(e.target.value as SkillLevel | '');
                  setPage(1);
                }}
                className="w-full rounded-md border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs text-[#0F2137]"
              >
                <option value="">Any level</option>
                {LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-day" className="block text-xs font-medium text-[#64748B] mb-1">
                Available day
              </label>
              <select
                id="filter-day"
                value={day}
                onChange={(e) => {
                  setDay(e.target.value as WeeklyAvailabilitySlot['dayOfWeek'] | '');
                  setPage(1);
                }}
                className="w-full rounded-md border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs text-[#0F2137]"
              >
                <option value="">Any day</option>
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-sort" className="block text-xs font-medium text-[#64748B] mb-1">
                Sort by
              </label>
              <select
                id="filter-sort"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as 'rating' | 'sessions');
                  setPage(1);
                }}
                className="w-full rounded-md border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs text-[#0F2137]"
              >
                <option value="rating">Highest rated</option>
                <option value="sessions">Most sessions completed</option>
              </select>
            </div>

            <div className="flex items-end">
              {(queryText || category || level || day) && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#E2DFD7] text-xs font-medium text-[#42546B] hover:bg-[#F2F0EB]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear filters</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {loading && <LoadingSkeleton rows={4} label="Searching community teachers…" />}
        {!loading && error != null && <ErrorBanner error={error} onRetry={() => void load()} />}

        {!loading && result && <ExploreSkillCatalog skills={result.skills} onSelect={(skill) => { setQueryText(skill.name); setPage(1); void load({ q: skill.name, page: 1 }); }} />}

        {!loading && result && result.items.length === 0 && (
          <div className="space-y-3">
            <EmptyState
              title="No matching teachers found"
              description="Try clearing a filter, broadening your search keyword, or offer this skill yourself to help other learners in your community."
              actionLabel="Clear all filters"
              onAction={clearFilters}
            />
            <div className="text-center">
              <button
                type="button"
                onClick={() => navigate(`/t/${tenantSlug}/profile`)}
                className="text-xs font-medium text-[#0D6E6E] hover:underline"
              >
                Offer this skill on your profile →
              </button>
            </div>
          </div>
        )}

        {!loading && result && result.items.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>
                Showing <span className="font-mono font-semibold text-[#0F2137]">{result.items.length}</span> of{' '}
                <span className="font-mono font-semibold text-[#0F2137]">{result.total}</span> available teachers
              </span>

            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {result.items.map((teacher) => (
                <article
                  key={teacher.userId}
                  className="tb-mentor-card p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={teacher.name} src={teacher.avatarUrl} size="lg" />
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-semibold text-[#0F2137] truncate">
                            {teacher.name}
                          </h3>
                          <p className="text-xs text-[#64748B] truncate">
                            {teacher.city} · {teacher.languages.join(', ')}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F2137]">
                          <Star className="w-3.5 h-3.5 text-[#B45309] fill-[#B45309]" aria-hidden="true" />
                          <span>
                            {teacher.ratingAvg !== null
                              ? `${teacher.ratingAvg.toFixed(1)} (${teacher.reviewCount})`
                              : `New (${teacher.reviewCount})`}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] font-mono tabular-nums">
                          {teacher.completedSessionsCount} sessions
                        </p>
                      </div>
                    </div>

                    <div className="tb-mentor-skill border p-3 space-y-1">
                      <p className="text-sm font-semibold text-[#0F2137]">
                        {teacher.primarySkillName}
                      </p>
                      <p className="text-xs text-[#42546B]">
                        {teacher.categoryName} · {teacher.level}
                      </p>
                      {teacher.recommendationReason && (
                        <p className="text-xs text-[#0D6E6E] pt-0.5">
                          {teacher.recommendationReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F2F0EB]">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#42546B]">
                      <Calendar className="w-3.5 h-3.5 text-[#0D6E6E]" aria-hidden="true" />
                      <span>{hasDemoLesson(teacher.userId) ? 'Example slot:' : 'Next:'} {teacher.nextAvailableLabel}</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigate(`/t/${tenantSlug}/teachers/${teacher.userId}`)}
                        className="px-3 py-1.5 rounded-md border border-[#C5C0B4] text-xs font-medium text-[#0F2137] hover:bg-[#F2F0EB]"
                      >
                        Profile
                      </button>
                      {hasDemoLesson(teacher.userId) ? <DemoLessonLink userId={teacher.userId} /> : (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/t/${tenantSlug}/book/${teacher.userId}?skillId=${encodeURIComponent(
                              teacher.primarySkillId
                            )}`
                          )
                        }
                        className="tb-explore-primary px-3 py-1.5 text-xs font-medium"
                      >
                        Book
                      </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#C5C0B4] bg-white text-xs font-medium text-[#0F2137] disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className="text-xs text-[#42546B] font-mono tabular-nums">
                  Page {result.page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#C5C0B4] bg-white text-xs font-medium text-[#0F2137] disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
};
