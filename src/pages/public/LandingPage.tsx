import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, ShieldCheck, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { HERO_IMAGE_URL, AVATAR_RAHUL } from '../../api/seedData';
import { Avatar } from '../../components/ui/Avatar';

export const LandingPage: React.FC = () => {
  const { api, session, navigate } = useApp();
  const [categories, setCategories] = useState<
    Array<{ id: string; name: string; activeSkillCount: number; teacherCount: number }>
  >([]);
  const [openFaq, setOpenFaq] = useState<number>(0);

  useEffect(() => {
    void api
      .getPublicExplore('fergusson-campus', {})
      .then((res) => setCategories(res.categories))
      .catch(() => setCategories([]));
  }, [api]);

  const faqs = [
    {
      q: 'How does the 1 hour = 1 credit rule work?',
      a: 'Every skill on TimeBank is valued equally by time. Teaching a 60-minute session earns 1.00 Time Credit; a 30-minute session earns 0.50 credits. Credits are scoped strictly to the campus or community where they were earned.',
    },
    {
      q: 'How do new members start if they have not taught yet?',
      a: 'New verified members receive a one-time 2.00 Time Credit starter bonus upon completing email verification, enough for two 60-minute learning sessions.',
    },
    {
      q: 'What protects learners and teachers from no-shows?',
      a: 'Credits are held in escrow when a request is sent. Both parties confirm completion after the scheduled session end time, and either party can report a no-show or issue within 48 hours for moderator review.',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F8F5] text-[#0F2137]">
      <PublicHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center gap-6">
              <p className="text-sm font-medium text-[#0D6E6E]">
                Non-commercial skill exchange · Verified communities
              </p>

              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#0F2137] text-balance leading-[1.12]">
                Share an hour. Earn 1 credit. Learn from peers.
              </h1>

              <p className="text-base sm:text-lg text-[#42546B] leading-relaxed max-w-xl">
                TimeBank turns practical skills into a trusted community ledger. Teach Python, video editing, or spoken English for an hour and spend that credit to learn anything else in your community.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      session.authenticated
                        ? `/t/${session.activeTenantSlug ?? 'fergusson-campus'}/dashboard`
                        : '/register'
                    )
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656] transition-colors whitespace-nowrap"
                >
                  <span>{session.authenticated ? 'Open your workspace' : 'Join with 2 starter credits'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/browse')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-[#C5C0B4] bg-white text-[#0F2137] text-sm font-medium hover:bg-[#F2F0EB] transition-colors whitespace-nowrap"
                >
                  Browse skills
                </button>
                {!session.authenticated && (
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="px-3 py-2 text-sm font-medium text-[#0D6E6E] hover:underline whitespace-nowrap"
                  >
                    Sign in
                  </button>
                )}
              </div>

              <div className="pt-5 border-t border-[#E2DFD7] grid grid-cols-3 gap-4">
                <div>
                  <p className="font-mono text-lg font-semibold text-[#0F2137] tabular-nums">1 hr = 1.00 cr</p>
                  <p className="text-xs text-[#64748B]">Equal time valuation</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-semibold text-[#0F2137] tabular-nums">30–120 min</p>
                  <p className="text-xs text-[#64748B]">Live 1:1 sessions</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-semibold text-[#0F2137] tabular-nums">Escrow</p>
                  <p className="text-xs text-[#64748B]">Dual confirmation</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col">
              <div className="bg-white border border-[#E2DFD7] rounded-lg p-3 flex flex-col h-full justify-between">
                <img
                  src={HERO_IMAGE_URL}
                  alt="Two students collaborating over a laptop and notebook at a bright study table"
                  referrerPolicy="no-referrer"
                  className="w-full h-64 sm:h-80 lg:h-full max-h-[380px] object-cover rounded"
                />
                <div className="pt-3 px-1 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name="Rahul Sharma" src={AVATAR_RAHUL} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F2137] truncate">
                        Rahul teaches Python Basics &amp; Loops
                      </p>
                      <p className="text-xs text-[#64748B] truncate">
                        Fergusson Campus · Earns 1.00 cr/hr · Spends on Spoken English
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#0D6E6E] tabular-nums whitespace-nowrap">
                    1.00 cr / hr
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="bg-[#F2F0EB] border-y border-[#E2DFD7] py-12 lg:py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F2137]">
                How TimeBank works
              </h2>
              <p className="text-base text-[#42546B] mt-2">
                Credits flow across your entire community ledger—you never have to trade 1-for-1 with the same person.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <article className="bg-white border border-[#E2DFD7] rounded-lg p-6 space-y-3">
                <p className="font-mono text-xs font-semibold text-[#0D6E6E]">01. Join &amp; verify</p>
                <h3 className="font-display text-lg font-semibold text-[#0F2137]">
                  Claim your 2 starter credits
                </h3>
                <p className="text-sm text-[#42546B] leading-relaxed">
                  Register with your email, confirm age 18+ and community guidelines, and receive 2.00 Time Credits once verified. List skills you can teach and your weekly availability.
                </p>
              </article>

              <article className="bg-white border border-[#E2DFD7] rounded-lg p-6 space-y-3">
                <p className="font-mono text-xs font-semibold text-[#0D6E6E]">02. Request &amp; escrow</p>
                <h3 className="font-display text-lg font-semibold text-[#0F2137]">
                  Book a 30–120 min session
                </h3>
                <p className="text-sm text-[#42546B] leading-relaxed">
                  Credits move from Available to Held in escrow when you submit a request. Once the teacher accepts with an HTTPS meeting link, your session is scheduled.
                </p>
              </article>

              <article className="bg-white border border-[#E2DFD7] rounded-lg p-6 space-y-3">
                <p className="font-mono text-xs font-semibold text-[#0D6E6E]">03. Confirm &amp; settle</p>
                <h3 className="font-display text-lg font-semibold text-[#0F2137]">
                  Dual confirmation releases credits
                </h3>
                <p className="text-sm text-[#42546B] leading-relaxed">
                  After the session ends, teacher confirms delivery and learner confirms receipt. Held credits settle once into the teacher’s wallet and both parties can leave ratings.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Browse Categories */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F2137]">
                Active skill categories
              </h2>
              <p className="text-base text-[#42546B] mt-1">
                Explore live peer mentoring across Fergusson Campus and other communities.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/browse')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0D6E6E] hover:underline whitespace-nowrap"
            >
              <span>Browse all categories</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigate(`/browse?category=${encodeURIComponent(cat.name)}`)}
                className="text-left bg-white border border-[#E2DFD7] hover:border-[#0D6E6E] rounded-lg p-5 transition-colors flex flex-col justify-between gap-3"
              >
                <div>
                  <h3 className="font-display text-base font-semibold text-[#0F2137]">{cat.name}</h3>
                  <p className="text-xs text-[#64748B] mt-1">
                    {cat.activeSkillCount} active skills · {cat.teacherCount} available mentor
                    {cat.teacherCount === 1 ? '' : 's'}
                  </p>
                </div>
                <span className="text-xs font-medium text-[#0D6E6E]">View mentors →</span>
              </button>
            ))}
          </div>
        </section>

        {/* Trust & Safeguards */}
        <section className="bg-[#F2F0EB] border-y border-[#E2DFD7] py-12">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#0D6E6E] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F2137]">Tenant-isolated wallets</h3>
                <p className="text-xs text-[#42546B] mt-1">
                  Credits belong strictly to the community where they were earned and are backed by an immutable ledger.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#0D6E6E] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F2137]">Clear cancellation &amp; dispute rules</h3>
                <p className="text-xs text-[#42546B] mt-1">
                  Free cancellation up to 24 hours before start; late cancellations split 50/50. Disputes freeze escrow until moderated.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Users className="w-5 h-5 text-[#0D6E6E] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F2137]">Privacy-preserving profiles</h3>
                <p className="text-xs text-[#42546B] mt-1">
                  Email addresses are never exposed on public profiles. External HTTPS meeting links stay restricted to participants.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="max-w-3xl mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-6">
          <h2 className="font-display text-2xl font-bold text-[#0F2137] text-center">
            Frequently asked questions
          </h2>
          <div className="space-y-3">
            {faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="bg-white border border-[#E2DFD7] rounded-lg">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#0F2137]"
                  >
                    <span>{item.q}</span>
                    <span className="font-mono text-[#64748B]">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm text-[#42546B] leading-relaxed border-t border-[#E2DFD7]/60 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-[#E2DFD7] py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#64748B]">
          <div>
            <span className="font-display font-bold text-[#0F2137] text-sm">TimeBank</span>
            <span className="mx-2">·</span>
            <span>Non-commercial skill exchange (1 hour = 1.00 Time Credit)</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => navigate('/browse')} className="hover:text-[#0F2137]">
              Browse skills
            </button>
            <button type="button" onClick={() => navigate('/help')} className="hover:text-[#0F2137]">
              Terms &amp; Privacy
            </button>
            <button type="button" onClick={() => navigate('/login')} className="hover:text-[#0F2137]">
              Sign in
            </button>
            <span className="inline-flex items-center gap-1 text-[#0D6E6E]">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Phase 1 MVP</span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
