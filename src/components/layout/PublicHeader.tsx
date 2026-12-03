import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const PublicHeader: React.FC = () => {
  const { session, navigate } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E2DFD7]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            go('/');
          }}
          className="font-display text-lg font-bold tracking-tight text-[#0F2137] whitespace-nowrap shrink-0"
        >
          TimeBank
        </a>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav aria-label="Public navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-[#42546B]">
          <a
            href="/#how-it-works"
            onClick={(e) => {
              e.preventDefault();
              go('/');
              setTimeout(() => {
                document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
              }, 50);
            }}
            className="hover:text-[#0F2137] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            How it works
          </a>
          <a
            href="/browse"
            onClick={(e) => {
              e.preventDefault();
              go('/browse');
            }}
            className="hover:text-[#0F2137] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Browse skills
          </a>
          <a
            href="/help"
            onClick={(e) => {
              e.preventDefault();
              go('/help');
            }}
            className="hover:text-[#0F2137] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Help &amp; FAQ
          </a>
          {!session.authenticated && (
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault();
                go('/login');
              }}
              className="hover:text-[#0F2137] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Sign in
            </a>
          )}
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="hidden md:flex items-center shrink-0">
          {session.authenticated ? (
            <button
              type="button"
              onClick={() =>
                go(
                  session.user?.platformRole === 'platform_operator'
                    ? '/ops'
                    : `/t/${session.activeTenantSlug ?? 'fergusson-campus'}/dashboard`
                )
              }
              className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656] transition-colors whitespace-nowrap shrink-0"
            >
              Open workspace
            </button>
          ) : (
            <button
              type="button"
              onClick={() => go('/register')}
              className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656] transition-colors whitespace-nowrap shrink-0"
            >
              Sign up
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="md:hidden w-10 h-10 rounded-md border border-[#E2DFD7] flex items-center justify-center text-[#0F2137]"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2DFD7] bg-white px-4 py-3 space-y-2">
          <button
            type="button"
            onClick={() => go('/')}
            className="block w-full text-left py-2 text-sm font-medium text-[#0F2137]"
          >
            How it works
          </button>
          <button
            type="button"
            onClick={() => go('/browse')}
            className="block w-full text-left py-2 text-sm font-medium text-[#0F2137]"
          >
            Browse skills
          </button>
          <button
            type="button"
            onClick={() => go('/help')}
            className="block w-full text-left py-2 text-sm font-medium text-[#0F2137]"
          >
            Help &amp; FAQ
          </button>
          {!session.authenticated ? (
            <div className="pt-2 border-t border-[#E2DFD7] flex flex-col gap-2">
              <button
                type="button"
                onClick={() => go('/login')}
                className="w-full py-2 rounded-md border border-[#C5C0B4] text-sm font-medium text-[#0F2137]"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => go('/register')}
                className="w-full py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium"
              >
                Sign up
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                go(
                  session.user?.platformRole === 'platform_operator'
                    ? '/ops'
                    : `/t/${session.activeTenantSlug ?? 'fergusson-campus'}/dashboard`
                )
              }
              className="w-full py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium"
            >
              Open workspace
            </button>
          )}
        </div>
      )}
    </header>
  );
};
