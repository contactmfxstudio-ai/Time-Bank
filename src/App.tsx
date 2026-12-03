/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { DemoControlBar } from './components/ui/DemoControlBar';
import {
  AccessDeniedView,
  LoadingSkeleton,
  SessionExpiredView,
} from './components/ui/StateViews';
import { AppShell } from './components/layout/AppShell';

import { LandingPage } from './pages/public/LandingPage';
import { PublicExplorePage } from './pages/public/PublicExplorePage';
import { RegisterPage } from './pages/public/RegisterPage';
import { LoginPage } from './pages/public/LoginPage';
import { HelpLegalPage } from './pages/public/HelpLegalPage';

import { MemberDashboard } from './pages/member/MemberDashboard';
import { ExplorePage } from './pages/member/ExplorePage';
import { TeacherProfilePage } from './pages/member/TeacherProfilePage';
import { BookingRequestPage } from './pages/member/BookingRequestPage';
import { MyBookingsPage } from './pages/member/MyBookingsPage';
import { BookingDetailPage } from './pages/member/BookingDetailPage';
import { WalletPage } from './pages/member/WalletPage';
import { ProfileEditorPage } from './pages/member/ProfileEditorPage';
import { NotificationsPage } from './pages/member/NotificationsPage';
import { SupportPage } from './pages/member/SupportPage';

import { AdminWorkspacePage } from './pages/admin/AdminWorkspacePage';
import { PlatformOpsPage } from './pages/ops/PlatformOpsPage';

function RedirectToLogin({ targetPath }: { targetPath: string }) {
  const { setReturnToPath } = useApp();
  React.useEffect(() => {
    setReturnToPath(targetPath);
  }, [setReturnToPath, targetPath]);
  return <LoginPage />;
}

function RouterView() {
  const {
    currentPath,
    session,
    sessionLoading,
    navigate,
    setReturnToPath,
    tenantEpoch,
  } = useApp();

  const [rawPath, rawSearch] = currentPath.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  const searchParams = new URLSearchParams(rawSearch ?? '');

  // Public routes
  if (path === '/') return <LandingPage />;
  if (path === '/browse') return <PublicExplorePage />;
  if (path === '/register') return <RegisterPage />;
  if (path === '/login') return <LoginPage />;
  if (path === '/help') return <HelpLegalPage />;

  // Protected routes wait for session bootstrap
  if (sessionLoading) {
    return (
      <div className="min-h-screen bg-[#F9F8F5] flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <LoadingSkeleton rows={3} label="Verifying active session…" />
        </div>
      </div>
    );
  }

  // Unauthenticated or expired session guard
  if (!session.authenticated || !session.user) {
    if (session.sessionExpired) {
      return (
        <div className="min-h-screen bg-[#F9F8F5] p-6">
          <SessionExpiredView
            onSignIn={() => {
              setReturnToPath(currentPath);
              navigate('/login?expired=1');
            }}
          />
        </div>
      );
    }
    return <RedirectToLogin targetPath={currentPath} />;
  }

  // Platform Operations route (/ops)
  if (path === '/ops') {
    if (session.user.platformRole !== 'platform_operator') {
      const fallbackSlug = session.memberships[0]?.tenantSlug;
      return (
        <AppShell tenantSlug={fallbackSlug} activeNav="ops" pageTitle="Platform Operations">
          <AccessDeniedView
            title="403 — Platform Operator Role Required"
            message="Platform Operations is strictly isolated from ordinary members and tenant admins."
            primaryLabel={fallbackSlug ? 'Return to your community' : 'Return home'}
            onPrimaryAction={() =>
              navigate(fallbackSlug ? `/t/${fallbackSlug}/dashboard` : '/')
            }
          />
        </AppShell>
      );
    }
    return <PlatformOpsPage key={`ops-${tenantEpoch}`} />;
  }

  // Tenant-scoped routes (/t/:tenantSlug/...)
  const tenantMatch = path.match(/^\/t\/([^/]+)(?:\/(.*))?$/);
  if (tenantMatch) {
    const tenantSlug = decodeURIComponent(tenantMatch[1]);
    const subPath = tenantMatch[2] ?? 'dashboard';
    const membership = session.memberships.find((m) => m.tenantSlug === tenantSlug);
    const fallbackSlug = session.memberships[0]?.tenantSlug;

    if (!membership) {
      return (
        <AppShell
          tenantSlug={fallbackSlug}
          activeNav="dashboard"
          pageTitle="Community Access Denied"
        >
          <AccessDeniedView
            title="403 — Access Denied (Tenant Isolation)"
            message={`Your account does not hold an active membership in "${tenantSlug}". Cross-tenant URLs and stale community links are blocked.`}
            primaryLabel={
              fallbackSlug
                ? `Return to ${session.memberships[0].tenantName}`
                : 'Return to Platform Ops'
            }
            onPrimaryAction={() =>
              navigate(
                fallbackSlug
                  ? `/t/${fallbackSlug}/dashboard`
                  : session.user?.platformRole === 'platform_operator'
                    ? '/ops'
                    : '/'
              )
            }
          />
        </AppShell>
      );
    }

    const epochKey = `${tenantSlug}-${tenantEpoch}`;

    if (subPath === '' || subPath === 'dashboard') {
      return <MemberDashboard key={epochKey} tenantSlug={tenantSlug} />;
    }
    if (subPath === 'explore') {
      return <ExplorePage key={epochKey} tenantSlug={tenantSlug} />;
    }
    const teacherMatch = subPath.match(/^teachers\/([^/]+)$/);
    if (teacherMatch) {
      return (
        <TeacherProfilePage
          key={`${epochKey}-${teacherMatch[1]}`}
          tenantSlug={tenantSlug}
          userId={decodeURIComponent(teacherMatch[1])}
        />
      );
    }
    const bookMatch = subPath.match(/^book\/([^/]+)$/);
    if (bookMatch) {
      return (
        <BookingRequestPage
          key={`${epochKey}-${bookMatch[1]}`}
          tenantSlug={tenantSlug}
          teacherId={decodeURIComponent(bookMatch[1])}
          initialSkillId={searchParams.get('skillId') ?? undefined}
        />
      );
    }
    if (subPath === 'bookings') {
      return <MyBookingsPage key={epochKey} tenantSlug={tenantSlug} />;
    }
    const bookingDetailMatch = subPath.match(/^bookings\/([^/]+)$/);
    if (bookingDetailMatch) {
      return (
        <BookingDetailPage
          key={`${epochKey}-${bookingDetailMatch[1]}`}
          tenantSlug={tenantSlug}
          bookingId={decodeURIComponent(bookingDetailMatch[1])}
        />
      );
    }
    if (subPath === 'wallet') {
      return <WalletPage key={epochKey} tenantSlug={tenantSlug} />;
    }
    if (subPath === 'profile') {
      return <ProfileEditorPage key={epochKey} tenantSlug={tenantSlug} />;
    }
    if (subPath === 'notifications') {
      return <NotificationsPage key={epochKey} tenantSlug={tenantSlug} />;
    }
    if (subPath === 'support') {
      return <SupportPage key={epochKey} tenantSlug={tenantSlug} />;
    }
    if (subPath === 'admin') {
      if (membership.role !== 'tenant_admin') {
        return (
          <AppShell tenantSlug={tenantSlug} activeNav="admin" pageTitle="Tenant Admin Console">
            <AccessDeniedView
              title="403 — Tenant Admin Role Required"
              message={`Only Tenant Admins for ${membership.tenantName} can open the moderation and governance workspace.`}
              primaryLabel="Return to Member Dashboard"
              onPrimaryAction={() => navigate(`/t/${tenantSlug}/dashboard`)}
            />
          </AppShell>
        );
      }
      return <AdminWorkspacePage key={epochKey} tenantSlug={tenantSlug} />;
    }
  }

  // Fallback for stale/unknown URLs
  const fallbackTarget =
    session.user.platformRole === 'platform_operator'
      ? '/ops'
      : session.memberships[0]
        ? `/t/${session.memberships[0].tenantSlug}/dashboard`
        : '/';

  return (
    <AppShell
      tenantSlug={session.memberships[0]?.tenantSlug}
      activeNav="dashboard"
      pageTitle="Page Not Found"
    >
      <AccessDeniedView
        title="404 — Page Not Found or Stale Link"
        message={`No active TimeBank screen exists at "${path}".`}
        primaryLabel="Go to your workspace"
        onPrimaryAction={() => navigate(fallbackTarget)}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <AppProvider>
      <RouterView />
      <DemoControlBar />
    </AppProvider>
  );
}
