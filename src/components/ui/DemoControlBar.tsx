import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Mail, RotateCcw, Shield, Wifi, Wrench } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NetworkSimMode } from '../../types/domain';
import { ModalDialog } from './ModalDialog';

const DEMO_PERSONAS = [
  {
    label: 'Maviya Shaikh (Member · 2 Tenants)',
    email: 'maviya.shaikh@fergusson.edu',
    tenantSlug: 'fergusson-campus',
    tag: 'Learner & Teacher',
  },
  {
    label: 'Rahul Sharma (Teacher · Fergusson)',
    email: 'rahul.sharma@fergusson.edu',
    tenantSlug: 'fergusson-campus',
    tag: 'Member',
  },
  {
    label: 'Sana Ansari (Admin · Fergusson)',
    email: 'sana.ansari@fergusson.edu',
    tenantSlug: 'fergusson-campus',
    tag: 'Tenant Admin',
  },
  {
    label: 'Vikram Rao (Admin · Indie Makers)',
    email: 'vikram.rao@indiemakers.in',
    tenantSlug: 'indie-makers-blr',
    tag: 'Tenant Admin',
  },
  {
    label: 'Meera Kulkarni (Platform Ops)',
    email: 'meera.kulkarni@timebank.ops',
    tenantSlug: undefined,
    tag: 'Platform Operator',
  },
];

export const DemoControlBar: React.FC = () => {
  const {
    adapterMode,
    setAdapterMode,
    session,
    networkMode,
    setNetworkMode,
    demoSwitchPersona,
    demoReset,
    demoExpireSession,
    demoRunSweep,
    simulatedEmails,
    api,
    navigate,
    refreshSession,
    setGlobalNotice,
  } = useApp();

  const [expanded, setExpanded] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleVerifyFromEmail = async (token: string) => {
    try {
      const res = await api.verifyEmail(token);
      await refreshSession();
      setInboxOpen(false);
      setGlobalNotice({ type: 'success', text: res.message });
      navigate('/t/fergusson-campus/dashboard');
    } catch (err) {
      setGlobalNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Verification failed.',
      });
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      await demoReset();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="fixed bottom-3 right-3 z-40 max-w-[calc(100vw-24px)]">
        {!expanded ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0F2137] text-white text-xs font-medium shadow-md hover:bg-[#1B3352] border border-[#0F2137]"
          >
            <Wrench className="w-3.5 h-3.5 text-[#5EEAD4]" aria-hidden="true" />
            <span className="whitespace-nowrap">
              {adapterMode === 'mock' ? 'DEMO MODE' : 'REAL API'}
              {session.user ? ` · ${session.user.name.split(' ')[0]}` : ' · Signed out'}
            </span>
            {simulatedEmails.length > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#0D6E6E] text-white font-mono text-[11px] tabular-nums">
                {simulatedEmails.length}
              </span>
            )}
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        ) : (
          <div className="w-[340px] sm:w-[400px] bg-white border border-[#C5C0B4] rounded-lg shadow-xl overflow-hidden text-xs">
            <div className="bg-[#0F2137] text-white px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#5EEAD4]" aria-hidden="true" />
                <span className="font-semibold tracking-wide">
                  {adapterMode === 'mock' ? 'DEMO MODE · FICTIONAL DATA' : 'REAL EXPRESS API MODE'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Minimize demo controls"
                className="p-1 rounded hover:bg-white/10"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-3 max-h-[70vh] overflow-y-auto">
              {/* Adapter Switch */}
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E2DFD7]">
                <span className="font-medium text-[#42546B]">API Adapter</span>
                <div className="inline-flex rounded border border-[#E2DFD7] p-0.5 bg-[#F9F8F5]">
                  <button
                    type="button"
                    onClick={() => setAdapterMode('mock')}
                    className={`px-2.5 py-1 rounded text-xs font-medium ${
                      adapterMode === 'mock'
                        ? 'bg-[#0D6E6E] text-white'
                        : 'text-[#42546B] hover:text-[#0F2137]'
                    }`}
                  >
                    Mock Seeded
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdapterMode('real')}
                    className={`px-2.5 py-1 rounded text-xs font-medium ${
                      adapterMode === 'real'
                        ? 'bg-[#0D6E6E] text-white'
                        : 'text-[#42546B] hover:text-[#0F2137]'
                    }`}
                  >
                    HTTP /api
                  </button>
                </div>
              </div>

              {adapterMode === 'mock' && (
                <>
                  {/* Role Switcher */}
                  <div>
                    <label
                      htmlFor="demo-persona-select"
                      className="block font-medium text-[#42546B] mb-1"
                    >
                      Demo role switcher (fictional accounts)
                    </label>
                    <select
                      id="demo-persona-select"
                      value={session.user?.email ?? ''}
                      onChange={(e) => {
                        const found = DEMO_PERSONAS.find((p) => p.email === e.target.value);
                        if (found) void demoSwitchPersona(found.email, found.tenantSlug);
                      }}
                      className="w-full rounded border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs text-[#0F2137]"
                    >
                      <option value="" disabled>
                        Select demo persona…
                      </option>
                      {DEMO_PERSONAS.map((p) => (
                        <option key={p.email} value={p.email}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Network Simulator */}
                  <div>
                    <label
                      htmlFor="demo-network-select"
                      className="flex items-center gap-1.5 font-medium text-[#42546B] mb-1"
                    >
                      <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Network / fault simulation</span>
                    </label>
                    <select
                      id="demo-network-select"
                      value={networkMode}
                      onChange={(e) => setNetworkMode(e.target.value as NetworkSimMode)}
                      className="w-full rounded border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs text-[#0F2137]"
                    >
                      <option value="normal">Normal (90ms)</option>
                      <option value="slow">Slow connection (650ms)</option>
                      <option value="timeout_next">Simulate timeout on next write</option>
                      <option value="offline">Offline mode</option>
                    </select>
                  </div>

                  {/* Cross-tenant quick test */}
                  <div className="pt-1 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => navigate('/t/indie-makers-blr/bookings/bk-tb-2070')}
                      className="px-2.5 py-1.5 rounded border border-[#E2DFD7] bg-[#F9F8F5] hover:bg-[#F2F0EB] text-[#0F2137] font-medium"
                    >
                      Test cross-tenant 403
                    </button>
                    <button
                      type="button"
                      onClick={() => void demoRunSweep()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#E2DFD7] bg-[#F9F8F5] hover:bg-[#F2F0EB] text-[#0F2137] font-medium"
                    >
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      <span>+48h worker sweep</span>
                    </button>
                    <button
                      type="button"
                      onClick={demoExpireSession}
                      className="px-2.5 py-1.5 rounded border border-[#E2DFD7] bg-[#F9F8F5] hover:bg-[#F2F0EB] text-[#0F2137] font-medium"
                    >
                      Simulate expired session
                    </button>
                    <button
                      type="button"
                      onClick={() => setInboxOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#E2DFD7] bg-[#F9F8F5] hover:bg-[#F2F0EB] text-[#0F2137] font-medium"
                    >
                      <Mail className="w-3 h-3" aria-hidden="true" />
                      <span>Simulated emails ({simulatedEmails.length})</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReset()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#FECACA] bg-[#FEE2E2] text-[#991B1B] font-medium hover:bg-[#FECACA]/70"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset demo</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <ModalDialog
        open={inboxOpen}
        title="Simulated Email Delivery (Demo Mode Only)"
        onClose={() => setInboxOpen(false)}
      >
        {simulatedEmails.length === 0 ? (
          <p className="text-sm text-[#42546B]">
            No simulated emails sent yet. Register a new account or request a password reset to preview email delivery here.
          </p>
        ) : (
          <div className="space-y-3">
            {simulatedEmails.map((mail) => (
              <div key={mail.id} className="border border-[#E2DFD7] rounded-lg p-3.5 bg-[#F9F8F5] space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
                  <span>To: {mail.to}</span>
                  <span className="font-mono">{new Date(mail.sentAtUtc).toLocaleTimeString()}</span>
                </div>
                <p className="text-sm font-semibold text-[#0F2137]">{mail.subject}</p>
                <p className="text-xs text-[#42546B]">{mail.body}</p>
                {mail.actionToken && mail.actionType === 'verify' && (
                  <button
                    type="button"
                    onClick={() => void handleVerifyFromEmail(mail.actionToken!)}
                    className="px-3 py-1.5 rounded bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656]"
                  >
                    {mail.actionLabel ?? 'Verify email'}
                  </button>
                )}
                {mail.actionToken && mail.actionType === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setInboxOpen(false);
                      navigate(`/login?resetToken=${encodeURIComponent(mail.actionToken!)}`);
                    }}
                    className="px-3 py-1.5 rounded bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656]"
                  >
                    {mail.actionLabel ?? 'Reset password'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </ModalDialog>
    </>
  );
};
