import React, { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Clock3, Lock, ShieldCheck, Users, Wallet } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { HERO_IMAGE_URL } from '../../api/seedData';

const steps = [
  {
    icon: Users,
    title: 'Offer a skill as a student',
    description: 'Join your campus with an email and password. Open Profile, add a skill you can teach, and set your weekly availability so classmates can find you in Explore.',
  },
  {
    icon: BookOpen,
    title: 'Book time with a peer',
    description: 'Pick a skill and request a 30–120 minute session in Explore. The student teaching accepts and adds a private meeting link. Open Bookings to join at the agreed time.',
  },
  {
    icon: Wallet,
    title: 'Confirm and earn',
    description: 'After teaching, the mentor confirms delivery and the learner confirms receipt. TimeBank transfers the held credits to the mentor. One hour earns one credit.',
  },
];

const safeguards = [
  {
    icon: Lock,
    title: 'Community wallets',
    description: 'Spend credits in the community where you earned them. Every transfer appears in your ledger.',
  },
  {
    icon: ShieldCheck,
    title: 'Clear cancellation rules',
    description: 'Cancel free at least 24 hours before a session. Late learner cancellations split the held credits equally. Disputes freeze the hold for review.',
  },
  {
    icon: Users,
    title: 'Private booking details',
    description: 'Email addresses stay off public profiles. Private meeting links stay with the booking participants.',
  },
];

const faqs = [
  {
    q: 'How does the 1 hour = 1 credit rule work?',
    a: 'Every skill on TimeBank is valued equally by time. Teaching a 60-minute session earns 1.00 Time Credit. A 30-minute session earns 0.50 credits. Credits stay in the community where they were earned.',
  },
  {
    q: 'Can I book a session before I teach one?',
    a: 'You can book when your wallet has enough credits. You can earn credits by teaching. The one-time starter bonus requires email verification.',
  },
  {
    q: 'What happens if someone misses a session?',
    a: 'Credits are held when a request is sent. Both participants confirm completion after the session ends. If there’s a no-show or another issue, report it within the applicable window for moderator review.',
  },
];

export const LandingPage: React.FC = () => {
  const { api, session, navigate } = useApp();
  const [categories, setCategories] = useState<
    Array<{ id: string; name: string; activeSkillCount: number; teacherCount: number }>
  >([]);
  const [openFaq, setOpenFaq] = useState(0);

  useEffect(() => {
    void api
      .getPublicExplore('fergusson-campus', {})
      .then((res) => setCategories(res.categories))
      .catch(() => setCategories([]));
  }, [api]);

  const openTimeBank = () =>
    navigate(session.authenticated ? `/t/${session.activeTenantSlug ?? 'fergusson-campus'}/dashboard` : '/register');

  return (
    <div className="tb-landing min-h-screen flex flex-col">
      <PublicHeader />
      <main className="flex-1">
        <section className="tb-hero">
          <div className="tb-wrap tb-hero-grid">
            <div className="tb-hero-copy">
              <p className="tb-eyebrow">The campus skill exchange</p>
              <h1>Give an hour.<br /><span>Learn a skill.</span></h1>
              <p className="tb-lead">
                Teach what you know, earn Time Credits, and spend them learning from people in your community.
              </p>
              <div className="tb-actions">
                <button type="button" className="tb-cta tb-cta-primary" onClick={openTimeBank}>
                  {session.authenticated ? 'Open your workspace' : 'Join your campus'}
                  <ArrowRight size={19} aria-hidden="true" />
                </button>
                <button type="button" className="tb-cta tb-cta-secondary" onClick={() => navigate('/browse')}>
                  Browse skills
                </button>
                {!session.authenticated && (
                  <button type="button" className="tb-hero-signin" onClick={() => navigate('/login')}>
                    Sign in
                  </button>
                )}
              </div>
            </div>

            <div className="tb-scene">
              <div className="tb-orbit" aria-hidden="true" />
              <figure className="tb-photo-card">
                <img
                  src={HERO_IMAGE_URL}
                  alt="Students sharing a skill over a laptop at a study table"
                  referrerPolicy="no-referrer"
                  fetchPriority="high"
                />
                <figcaption>
                  <BookOpen size={19} aria-hidden="true" />
                  <span>Peer learning</span>
                </figcaption>
              </figure>
              <div className="tb-coin" aria-hidden="true">
                <div className="tb-coin-face">
                  <Clock3 />
                  <strong>1</strong>
                  <span>TIME CREDIT</span>
                </div>
              </div>
              <div className="tb-scene-rate">
                <span><Clock3 size={15} aria-hidden="true" /> 60 minutes</span>
                <ArrowRight size={15} aria-hidden="true" />
                <span>1 credit</span>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="tb-wrap tb-section">
          <div className="tb-section-heading">
            <h2>How TimeBank works</h2>
            <p>Classmates teach one another in scheduled sessions. Use Explore to find a peer, Bookings to manage the session, and Wallet to see your credits.</p>
          </div>
          <div className="tb-step-grid">
            {steps.map(({ icon: Icon, title, description }) => (
              <article key={title} className="tb-step">
                <span className="tb-step-icon"><Icon size={26} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
          <article className="tb-step mt-4">
            <h3>Example: Teach Python, learn design</h3>
            <p>Offer a one-hour Python lesson and teach it using the link in your booking. After both students confirm completion, you earn one Time Credit. You can spend it on a one-hour Figma lesson with another student.</p>
            <div className="mt-4 flex flex-wrap gap-4">
              <button type="button" className="tb-text-link" onClick={() => navigate(session.authenticated ? `/t/${session.activeTenantSlug ?? 'fergusson-campus'}/profile` : '/register')}>
                {session.authenticated ? 'Offer a skill on your profile' : 'Join to offer a skill'} <ArrowRight size={17} aria-hidden="true" />
              </button>
              <button type="button" className="tb-text-link" onClick={() => navigate('/browse')}>
                Browse skills <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </article>
        </section>

        <section className="tb-wrap tb-section tb-skill-section">
          <div className="tb-section-heading tb-section-row">
            <div>
              <h2>Explore skill categories</h2>
              <p>Find someone in your community who can teach you something new.</p>
            </div>
            <button type="button" className="tb-text-link" onClick={() => navigate('/browse')}>
              Browse all categories <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>

          {categories.length > 0 ? (
            <div className="tb-category-grid">
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className="tb-category"
                  onClick={() => navigate(`/browse?category=${encodeURIComponent(category.name)}`)}
                >
                  <span>
                    <strong>{category.name}</strong>
                    <small>
                      {category.activeSkillCount} active skills · {category.teacherCount} available{' '}
                      {category.teacherCount === 1 ? 'mentor' : 'mentors'}
                    </small>
                  </span>
                  <ArrowRight size={19} aria-hidden="true" />
                </button>
              ))}
            </div>
          ) : null}
        </section>

        <section className="tb-trust" aria-label="Community safeguards">
          <div className="tb-wrap tb-step-grid">
            {safeguards.map(({ icon: Icon, title, description }) => (
              <article key={title}>
                <Icon size={23} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="tb-wrap tb-section tb-faq">
          <h2>Frequently asked questions</h2>
          <div>
            {faqs.map(({ q, a }, index) => {
              const expanded = openFaq === index;
              return (
                <div className="tb-faq-item" key={q}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`landing-faq-${index}`}
                    onClick={() => setOpenFaq(expanded ? -1 : index)}
                  >
                    {q}<span aria-hidden="true">{expanded ? '−' : '+'}</span>
                  </button>
                  <div id={`landing-faq-${index}`} hidden={!expanded}><p>{a}</p></div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
      <footer className="tb-footer">
        <div className="tb-wrap">
          <span className="tb-brand"><Clock3 size={20} aria-hidden="true" />TimeBank</span>
          <nav aria-label="Footer navigation">
            <button type="button" onClick={() => navigate('/browse')}>Browse skills</button>
            <button type="button" onClick={() => navigate('/help')}>Terms &amp; Privacy</button>
            <button type="button" onClick={() => navigate('/login')}>Sign in</button>
          </nav>
        </div>
      </footer>
    </div>
  );
};
