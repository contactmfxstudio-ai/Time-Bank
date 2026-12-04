import { DemoLessonLink, hasDemoLesson } from '../../components/ui/DemoLessonLink';
import { ExploreSkillCatalog } from '../../components/ui/ExploreSkillCatalog';
import React, { useCallback, useEffect, useState } from 'react';
import { Search, Star } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { ExploreResult } from '../../api/client';
import { MemberProfile, TenantConfig } from '../../types/domain';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { ModalDialog } from '../../components/ui/ModalDialog';

export const PublicExplorePage: React.FC = () => {
  const { api, currentPath, navigate, session } = useApp();

  const initialCat = (() => {
    const idx = currentPath.indexOf('?');
    if (idx === -1) return '';
    return new URLSearchParams(currentPath.slice(idx)).get('category') ?? '';
  })();

  const [tenants, setTenants] = useState<TenantConfig[]>([]);
  const [selectedTenant, setSelectedTenant] = useState('fergusson-campus');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState(initialCat);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ExploreResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [limitedTeacher, setLimitedTeacher] = useState<MemberProfile | null>(null);

  useEffect(() => {
    void api.getPublicTenants().then(setTenants).catch(() => {});
  }, [api]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPublicExplore(selectedTenant, {
        q: q.trim().length >= 2 ? q.trim() : undefined,
        category: category || undefined,
        page,
        pageSize: 10,
      });
      setData(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [api, selectedTenant, q, category, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const openLimitedProfile = async (userId: string) => {
    try {
      const prof = await api.getPublicTeacher(selectedTenant, userId);
      setLimitedTeacher(prof);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F8F5] text-[#0F2137]">
      <PublicHeader />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F2137]">
              Browse community skills
            </h1>
            <p className="text-sm text-[#42546B] mt-1">
              Preview campus mentors or open a self-guided demo lesson. Sign in to request a session with a real mentor.
            </p>
          </div>
          <div className="w-full md:w-64">
            <label htmlFor="pub-tenant-select" className="block text-xs font-medium text-[#42546B] mb-1">
              Community
            </label>
            <select
              id="pub-tenant-select"
              value={selectedTenant}
              onChange={(e) => {
                setSelectedTenant(e.target.value);
                setCategory('');
                setPage(1);
              }}
              className="w-full rounded-md border border-[#C5C0B4] bg-white px-3 py-2 text-sm text-[#0F2137]"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.slug}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Search & Category Filters */}
        <div className="bg-white border border-[#E2DFD7] rounded-lg p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                aria-label="Search skills or categories"
                placeholder="Search skills (min 2 chars), e.g., Python, Figma, Spoken English…"
                className="w-full pl-9 pr-3 py-2 rounded-md border border-[#C5C0B4] text-sm text-[#0F2137]"
              />
            </div>
            {(q || category) && (
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setCategory('');
                  setPage(1);
                }}
                className="px-4 py-2 rounded-md border border-[#C5C0B4] text-sm font-medium text-[#42546B] hover:bg-[#F2F0EB]"
              >
                Clear filters
              </button>
            )}
          </div>

          {data && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
              <button
                type="button"
                onClick={() => {
                  setCategory('');
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  category === ''
                    ? 'bg-[#0D6E6E] text-white'
                    : 'bg-[#F2F0EB] text-[#42546B] hover:text-[#0F2137]'
                }`}
              >
                All categories
              </button>
              {data.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.name);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    category === cat.name
                      ? 'bg-[#0D6E6E] text-white'
                      : 'bg-[#F2F0EB] text-[#42546B] hover:text-[#0F2137]'
                  }`}
                >
                  {cat.name} ({cat.teacherCount})
                </button>
              ))}
            </div>
          )}
        </div>

        {error != null && <ErrorBanner error={error} onRetry={() => void load()} />}
        {loading && <LoadingSkeleton rows={3} />}

        {!loading && data && <ExploreSkillCatalog skills={data.skills} onSelect={(skill) => { setPage(1); setCategory(skill.categoryName); setQ(skill.name); }} />}

        {!loading && data && data.items.length === 0 && (
          <EmptyState
            title="No matching mentors yet"
            description="No teachers currently offer this skill or match your search in this community. Broaden your keywords or sign up to offer this skill yourself."
            actionLabel={session.authenticated ? 'Offer this skill' : 'Join & offer this skill'}
            onAction={() =>
              navigate(
                session.authenticated ? `/t/${selectedTenant}/profile` : `/register?tenant=${selectedTenant}`
              )
            }
          />
        )}

        {!loading && data && data.items.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.items.map((t) => (
              <article
                key={t.userId}
                className="bg-white border border-[#E2DFD7] rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={t.name} src={t.avatarUrl} size="lg" />
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-semibold text-[#0F2137] truncate">
                          {t.name}
                        </h2>
                        <p className="text-xs text-[#64748B] truncate">
                          {t.city} ·{' '}
                          {t.ratingAvg !== null ? (
                            <span className="inline-flex items-center gap-0.5 text-[#0F2137] font-medium">
                              <Star className="w-3 h-3 fill-[#0D6E6E] text-[#0D6E6E]" aria-hidden="true" />
                              {t.ratingAvg.toFixed(1)} ({t.reviewCount})
                            </span>
                          ) : (
                            <span>New ({t.reviewCount} reviews)</span>
                          )}{' '}
                          · {t.completedSessionsCount} sessions
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#0D6E6E] tabular-nums whitespace-nowrap">
                      1.00 cr/hr
                    </span>
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-[#0D6E6E]">
                      {t.primarySkillName} · {t.level}
                    </p>
                    <p className="text-xs text-[#42546B] mt-1">
                      {hasDemoLesson(t.userId) ? 'Example slot:' : 'Next availability:'} <span className="font-mono">{t.nextAvailableLabel}</span>
                    </p>
                  </div>
                </div>

                {hasDemoLesson(t.userId) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[#42546B]">Demo · Self-guided</span>
                    <DemoLessonLink userId={t.userId} />
                  </div>
                )}
                <div className="pt-3 border-t border-[#E2DFD7] flex items-center justify-between gap-3">
                  <span className="text-xs text-[#64748B] truncate">
                    {t.languages.join(', ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => void openLimitedProfile(t.userId)}
                    className="px-3.5 py-1.5 rounded-md border border-[#0D6E6E] text-[#0D6E6E] text-xs font-semibold hover:bg-[#E6F3F3] whitespace-nowrap"
                  >
                    View limited profile
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <ModalDialog
        open={Boolean(limitedTeacher)}
        title={limitedTeacher ? `${limitedTeacher.name} — Limited Public Profile` : ''}
        onClose={() => setLimitedTeacher(null)}
      >
        {limitedTeacher && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-3">
              <Avatar name={limitedTeacher.name} src={limitedTeacher.avatarUrl} size="lg" />
              <div>
                <p className="font-semibold text-[#0F2137]">{limitedTeacher.name}</p>
                <p className="text-xs text-[#64748B]">
                  {limitedTeacher.city} · {limitedTeacher.completedSessionsCount} sessions completed
                </p>
              </div>
            </div>
            <p className="text-[#42546B]">{limitedTeacher.bio || 'Verified TimeBank community member.'}</p>
            <div>
              <p className="text-xs font-semibold text-[#0F2137] mb-1.5">Offered skills</p>
              <ul className="space-y-1.5">
                {limitedTeacher.offeredSkills.map((os) => (
                  <li key={os.id} className="p-2.5 rounded bg-[#F9F8F5] border border-[#E2DFD7] text-xs">
                    <span className="font-semibold text-[#0F2137]">{os.skillName}</span> · {os.level}
                    <p className="text-[#42546B] mt-0.5">{os.description}</p>
                  </li>
                ))}
              </ul>
            </div>
            {hasDemoLesson(limitedTeacher.userId) ? (
              <DemoLessonLink userId={limitedTeacher.userId} />
            ) : (
            <div className="pt-2 border-t border-[#E2DFD7] flex items-center justify-between gap-3">
              <p className="text-xs text-[#64748B]">
                Sign in as a community member to book or message.
              </p>
              <button
                type="button"
                onClick={() => {
                  const id = limitedTeacher.userId;
                  setLimitedTeacher(null);
                  if (session.authenticated) {
                    navigate(`/t/${selectedTenant}/teachers/${id}`);
                  } else {
                    navigate(`/register?tenant=${selectedTenant}`);
                  }
                }}
                className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656] whitespace-nowrap"
              >
                {session.authenticated ? 'Open full profile' : 'Sign up to book'}
              </button>
            </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
