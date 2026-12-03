import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { HttpApiAdapter, TimeBankApiClient } from '../api/client';
import { MockApiAdapter } from '../api/mockEngine';
import { ApiError, NetworkSimMode, SessionState, SimulatedEmailPreview } from '../types/domain';

export type AdapterMode = 'mock' | 'real';

interface AppContextValue {
  api: TimeBankApiClient;
  adapterMode: AdapterMode;
  setAdapterMode: (mode: AdapterMode) => void;
  session: SessionState;
  sessionLoading: boolean;
  currentPath: string;
  navigate: (path: string) => void;
  refreshSession: () => Promise<SessionState>;
  switchTenant: (tenantSlug: string, targetSubPath?: string) => Promise<void>;
  logout: () => Promise<void>;
  returnToPath: string | null;
  setReturnToPath: (path: string | null) => void;
  tenantEpoch: number;
  unreadNotifications: number;
  setUnreadNotifications: (count: number) => void;
  globalNotice: { type: 'success' | 'error' | 'info'; text: string } | null;
  setGlobalNotice: (notice: { type: 'success' | 'error' | 'info'; text: string } | null) => void;
  // Demo-specific tools (present only when adapterMode === 'mock')
  networkMode: NetworkSimMode;
  setNetworkMode: (mode: NetworkSimMode) => void;
  demoSwitchPersona: (email: string, preferredTenantSlug?: string) => Promise<void>;
  demoReset: () => Promise<void>;
  demoExpireSession: () => void;
  demoRunSweep: () => Promise<{ expiredCount: number; autoReleasedCount: number }>;
  simulatedEmails: SimulatedEmailPreview[];
  refreshSimulatedEmails: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const initialAdapterEnv: AdapterMode =
  import.meta.env.VITE_API_ADAPTER === 'real' ? 'real' : 'mock';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [adapterMode, setAdapterModeState] = useState<AdapterMode>(initialAdapterEnv);
  const mockRef = useRef<MockApiAdapter>(new MockApiAdapter());
  const httpRef = useRef<HttpApiAdapter>(new HttpApiAdapter());

  const api: TimeBankApiClient = adapterMode === 'mock' ? mockRef.current : httpRef.current;

  const [currentPath, setCurrentPath] = useState<string>(() => {
    const p = window.location.pathname + window.location.search;
    return p && p !== '/' ? p : '/';
  });

  const [session, setSession] = useState<SessionState>({
    authenticated: false,
    user: null,
    memberships: [],
    activeTenantSlug: null,
  });
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [returnToPath, setReturnToPath] = useState<string | null>(null);
  const [tenantEpoch, setTenantEpoch] = useState<number>(1);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);
  const [globalNotice, setGlobalNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [networkMode, setNetworkModeState] = useState<NetworkSimMode>('normal');
  const [simulatedEmails, setSimulatedEmails] = useState<SimulatedEmailPreview[]>([]);

  const navigate = useCallback((path: string) => {
    const normalized = path.startsWith('/') ? path : `/${path}`;
    if (window.location.pathname + window.location.search !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setCurrentPath(normalized);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname + window.location.search || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshSimulatedEmails = useCallback(() => {
    if (api.demoGetSimulatedEmails) {
      setSimulatedEmails(api.demoGetSimulatedEmails());
    }
  }, [api]);

  const refreshSession = useCallback(async (): Promise<SessionState> => {
    setSessionLoading(true);
    try {
      const next = await api.getSession();
      setSession(next);
      if (next.authenticated && next.activeTenantSlug) {
        try {
          const notifs = await api.getNotifications(next.activeTenantSlug);
          setUnreadNotifications(notifs.filter((n) => !n.read).length);
        } catch {
          setUnreadNotifications(0);
        }
      } else {
        setUnreadNotifications(0);
      }
      refreshSimulatedEmails();
      return next;
    } catch {
      const fallback: SessionState = {
        authenticated: false,
        user: null,
        memberships: [],
        activeTenantSlug: null,
      };
      setSession(fallback);
      return fallback;
    } finally {
      setSessionLoading(false);
    }
  }, [api, refreshSimulatedEmails]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession, adapterMode]);

  const setAdapterMode = useCallback(
    (mode: AdapterMode) => {
      setAdapterModeState(mode);
      setTenantEpoch((e) => e + 1);
      setGlobalNotice({
        type: 'info',
        text:
          mode === 'mock'
            ? 'Switched to Mock API Adapter (seeded demo engine).'
            : 'Switched to Real HTTP API Adapter (same-origin cookies + CSRF).',
      });
    },
    []
  );

  const switchTenant = useCallback(
    async (tenantSlug: string, targetSubPath = 'dashboard') => {
      try {
        const updated = await api.switchTenant(tenantSlug);
        // Clear previous tenant-scoped UI state by bumping tenantEpoch before navigating
        setUnreadNotifications(0);
        setSession(updated);
        setTenantEpoch((e) => e + 1);
        const cleanSub = targetSubPath.replace(/^\/+/, '');
        navigate(`/t/${tenantSlug}/${cleanSub}`);
        try {
          const notifs = await api.getNotifications(tenantSlug);
          setUnreadNotifications(notifs.filter((n) => !n.read).length);
        } catch {
          // ignore if admin/no notif
        }
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to switch community.';
        setGlobalNotice({ type: 'error', text: msg });
      }
    },
    [api, navigate]
  );

  const logout = useCallback(async () => {
    await api.logout();
    setSession({ authenticated: false, user: null, memberships: [], activeTenantSlug: null });
    setUnreadNotifications(0);
    setTenantEpoch((e) => e + 1);
    navigate('/');
  }, [api, navigate]);

  const setNetworkMode = useCallback(
    (mode: NetworkSimMode) => {
      api.demoSetNetworkMode?.(mode);
      setNetworkModeState(mode);
    },
    [api]
  );

  const demoSwitchPersona = useCallback(
    async (email: string, preferredTenantSlug?: string) => {
      if (!api.demoSwitchPersona) return;
      const next = await api.demoSwitchPersona(email, preferredTenantSlug);
      setSession(next);
      setTenantEpoch((e) => e + 1);
      if (next.user?.platformRole === 'platform_operator') {
        navigate('/ops');
      } else if (next.activeTenantSlug) {
        const activeMem = next.memberships.find((m) => m.tenantSlug === next.activeTenantSlug);
        if (activeMem?.role === 'tenant_admin') {
          navigate(`/t/${next.activeTenantSlug}/admin`);
        } else {
          navigate(`/t/${next.activeTenantSlug}/dashboard`);
        }
      }
      refreshSimulatedEmails();
    },
    [api, navigate, refreshSimulatedEmails]
  );

  const demoReset = useCallback(async () => {
    if (!api.demoReset) return;
    const next = await api.demoReset();
    setNetworkModeState('normal');
    setSession(next);
    setTenantEpoch((e) => e + 1);
    setGlobalNotice({ type: 'success', text: 'Demo data reset to clean initial seed state.' });
    refreshSimulatedEmails();
    if (next.activeTenantSlug) {
      navigate(`/t/${next.activeTenantSlug}/dashboard`);
    }
  }, [api, navigate, refreshSimulatedEmails]);

  const demoExpireSession = useCallback(() => {
    api.demoExpireSession?.();
    setReturnToPath(currentPath);
    setSession({
      authenticated: false,
      user: null,
      memberships: [],
      activeTenantSlug: null,
      sessionExpired: true,
    });
    navigate('/login?expired=1');
  }, [api, currentPath, navigate]);

  const demoRunSweep = useCallback(async () => {
    if (!api.demoRunScheduledSweep) return { expiredCount: 0, autoReleasedCount: 0 };
    const res = await api.demoRunScheduledSweep();
    setTenantEpoch((e) => e + 1);
    setGlobalNotice({
      type: 'info',
      text: `Simulated +48h worker sweep: ${res.expiredCount} expired, ${res.autoReleasedCount} auto-settled.`,
    });
    return res;
  }, [api]);

  const value = useMemo<AppContextValue>(
    () => ({
      api,
      adapterMode,
      setAdapterMode,
      session,
      sessionLoading,
      currentPath,
      navigate,
      refreshSession,
      switchTenant,
      logout,
      returnToPath,
      setReturnToPath,
      tenantEpoch,
      unreadNotifications,
      setUnreadNotifications,
      globalNotice,
      setGlobalNotice,
      networkMode,
      setNetworkMode,
      demoSwitchPersona,
      demoReset,
      demoExpireSession,
      demoRunSweep,
      simulatedEmails,
      refreshSimulatedEmails,
    }),
    [
      api,
      adapterMode,
      setAdapterMode,
      session,
      sessionLoading,
      currentPath,
      navigate,
      refreshSession,
      switchTenant,
      logout,
      returnToPath,
      tenantEpoch,
      unreadNotifications,
      globalNotice,
      networkMode,
      setNetworkMode,
      demoSwitchPersona,
      demoReset,
      demoExpireSession,
      demoRunSweep,
      simulatedEmails,
      refreshSimulatedEmails,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
