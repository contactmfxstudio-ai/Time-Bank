import React, { useState } from 'react';
import {
  Bell,
  Building2,
  CalendarDays,
  Clock3,
  Compass,
  HelpCircle,
  Home,
  LogOut,
  Menu,
  ServerCog,
  ShieldCheck,
  UserCog,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Avatar } from '../ui/Avatar';

interface AppShellProps {
  tenantSlug?: string;
  activeNav:
    | 'dashboard'
    | 'explore'
    | 'bookings'
    | 'wallet'
    | 'profile'
    | 'notifications'
    | 'support'
    | 'admin'
    | 'ops';
  pageTitle: string;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  tenantSlug,
  activeNav,
  pageTitle,
  children,
}) => {
  const {
    session,
    navigate,
    switchTenant,
    logout,
    unreadNotifications,
    globalNotice,
    setGlobalNotice,
    adapterMode,
  } = useApp();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const resolvedSlug = tenantSlug ?? session.activeTenantSlug ?? session.memberships[0]?.tenantSlug;
  const activeMembership = session.memberships.find((m) => m.tenantSlug === resolvedSlug);
  const isTenantAdmin = activeMembership?.role === 'tenant_admin';
  const isPlatformOps = session.user?.platformRole === 'platform_operator';

  const navLinkClass = (isActive: boolean) =>
    `flex items-center justify-between gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-[#E6F3F3] text-[#084C4C]'
        : 'text-[#42546B] hover:bg-[#F2F0EB] hover:text-[#0F2137]'
    }`;

  const go = (path: string) => {
    setMobileDrawerOpen(false);
    navigate(path);
  };

  const renderNavItems = () => (
    <div className="space-y-6">
      {resolvedSlug && !isPlatformOps && (
        <div className="space-y-1">
          <label
            htmlFor="tenant-switcher-select"
            className="block px-1 text-xs font-medium text-[#64748B]"
          >
            Active community
          </label>
          <div className="relative">
            <select
              id="tenant-switcher-select"
              value={resolvedSlug}
              onChange={(e) => {
                setMobileDrawerOpen(false);
                void switchTenant(e.target.value);
              }}
              className="w-full rounded-md border border-[#C5C0B4] bg-[#F9F8F5] px-2.5 py-2 text-sm font-medium text-[#0F2137]"
            >
              {session.memberships.map((m) => (
                <option key={m.tenantId} value={m.tenantSlug}>
                  {m.tenantName} ({m.role === 'tenant_admin' ? 'Admin' : 'Member'})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <nav aria-label="Workspace navigation" className="space-y-1">
        {resolvedSlug && activeMembership && (
          <>
            <button
              type="button"
              onClick={() => go(`/t/${resolvedSlug}/dashboard`)}
              className={`w-full text-left ${navLinkClass(activeNav === 'dashboard')}`}
            >
              <span className="flex items-center gap-2.5">
                <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Dashboard</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go(`/t/${resolvedSlug}/explore`)}
              className={`w-full text-left ${navLinkClass(activeNav === 'explore')}`}
            >
              <span className="flex items-center gap-2.5">
                <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Explore skills</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go(`/t/${resolvedSlug}/bookings`)}
              className={`w-full text-left ${navLinkClass(activeNav === 'bookings')}`}
            >
              <span className="flex items-center gap-2.5">
                <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>My bookings</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go(`/t/${resolvedSlug}/wallet`)}
              className={`w-full text-left ${navLinkClass(activeNav === 'wallet')}`}
            >
              <span className="flex items-center gap-2.5">
                <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Wallet &amp; ledger</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go(`/t/${resolvedSlug}/notifications`)}
              className={`w-full text-left ${navLinkClass(activeNav === 'notifications')}`}
            >
              <span className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Notifications</span>
              </span>
              {unreadNotifications > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#0D6E6E] text-white font-mono text-xs tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => go(`/t/${resolvedSlug}/profile`)}
              className={`w-full text-left ${navLinkClass(activeNav === 'profile')}`}
            >
              <span className="flex items-center gap-2.5">
                <UserCog className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Profile &amp; skills</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => go(`/t/${resolvedSlug}/support`)}
              className={`w-full text-left ${navLinkClass(activeNav === 'support')}`}
            >
              <span className="flex items-center gap-2.5">
                <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Help &amp; safety</span>
              </span>
            </button>
          </>
        )}

        {isTenantAdmin && resolvedSlug && (
          <div className="pt-3 mt-3 border-t border-[#E2DFD7]">
            <p className="px-3 pb-1 text-xs font-medium text-[#64748B]">Community moderation</p>
            <button
              type="button"
              onClick={() => go(`/t/${resolvedSlug}/admin`)}
              className={`w-full text-left ${navLinkClass(activeNav === 'admin')}`}
            >
              <span className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Tenant admin</span>
              </span>
            </button>
          </div>
        )}

        {isPlatformOps && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => go('/ops')}
              className={`w-full text-left ${navLinkClass(activeNav === 'ops')}`}
            >
              <span className="flex items-center gap-2.5">
                <ServerCog className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Platform operations</span>
              </span>
            </button>
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <div className="tb-workspace min-h-screen flex flex-col md:flex-row text-[#0F2137]">
      {/* Desktop Left Sidebar */}
      <aside className="tb-workspace-sidebar hidden md:flex md:flex-col md:w-60 md:shrink-0 border-r p-4 justify-between min-h-screen sticky top-0 h-screen">
        <div className="space-y-6 overflow-y-auto">
          <div className="flex items-center justify-between px-1">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                go('/');
              }}
              className="tb-brand text-lg"
            >
              <Clock3 size={16} aria-hidden="true" />TimeBank
            </a>
            {adapterMode === 'mock' && (
              <span className="text-[11px] font-mono text-[#92400E] bg-[#FEF3C7] px-1.5 py-0.5 rounded border border-[#FDE68A]">
                DEMO
              </span>
            )}
          </div>
          {renderNavItems()}
        </div>

        {session.user && (
          <div className="pt-4 border-t border-[#E2DFD7] space-y-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={session.user.name} src={session.user.avatarUrl} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#0F2137] truncate">{session.user.name}</p>
                <p className="text-xs text-[#64748B] truncate">{session.user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E2DFD7] text-xs font-medium text-[#42546B] hover:bg-[#F2F0EB] hover:text-[#0F2137]"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-[#E2DFD7] px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden w-9 h-9 rounded-md border border-[#E2DFD7] flex items-center justify-center text-[#0F2137]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0 text-sm">
              {activeMembership && (
                <>
                  <span className="hidden sm:inline-flex items-center gap-1 text-[#0D6E6E] font-medium whitespace-nowrap">
                    <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{activeMembership.tenantName}</span>
                  </span>
                  <span className="hidden sm:inline text-[#C5C0B4]" aria-hidden="true">
                    /
                  </span>
                </>
              )}
              <h1 className="font-display text-base font-semibold text-[#0F2137] truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {resolvedSlug && activeMembership && (
              <button
                type="button"
                onClick={() => go(`/t/${resolvedSlug}/notifications`)}
                aria-label={`Notifications (${unreadNotifications} unread)`}
                className="relative p-2 rounded-md text-[#42546B] hover:bg-[#F2F0EB] hover:text-[#0F2137]"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadNotifications > 0 && (
                  <span className="ml-1 font-mono text-xs font-semibold text-[#0D6E6E] tabular-nums">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            )}
          </div>
        </header>

        {globalNotice && (
          <div className="px-4 sm:px-6 pt-4 max-w-6xl w-full mx-auto">
            <div
              role="status"
              className={`rounded-lg px-4 py-2.5 text-sm flex items-center justify-between gap-3 border ${
                globalNotice.type === 'error'
                  ? 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]'
                  : globalNotice.type === 'success'
                    ? 'bg-[#DCFCE7] border-[#BBF7D0] text-[#166534]'
                    : 'bg-[#E6F3F3] border-[#B2D8D8] text-[#084C4C]'
              }`}
            >
              <span>{globalNotice.text}</span>
              <button
                type="button"
                onClick={() => setGlobalNotice(null)}
                className="text-xs font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-6 py-6 max-w-6xl w-full mx-auto pb-20">
          {children}
        </main>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#0F2137]/40"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-white h-full border-r border-[#E2DFD7] p-4 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <span className="tb-brand text-lg"><Clock3 size={16} aria-hidden="true" />TimeBank</span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded hover:bg-[#F2F0EB]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {renderNavItems()}
            </div>
            {session.user && (
              <div className="pt-4 border-t border-[#E2DFD7] space-y-2">
                <p className="text-sm font-medium text-[#0F2137]">{session.user.name}</p>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="w-full py-2 rounded border border-[#E2DFD7] text-xs font-medium text-[#42546B]"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
