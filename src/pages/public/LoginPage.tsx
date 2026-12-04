import React, { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { SimulatedEmailPreview } from '../../types/domain';
import { ErrorBanner } from '../../components/ui/StateViews';

export const LoginPage: React.FC = () => {
  const {
    api,
    currentPath,
    navigate,
    refreshSession,
    returnToPath,
    setReturnToPath,
    adapterMode,
    refreshSimulatedEmails,
    setGlobalNotice,
  } = useApp();

  const queryParams = (() => {
    const idx = currentPath.indexOf('?');
    return idx === -1 ? new URLSearchParams() : new URLSearchParams(currentPath.slice(idx));
  })();

  const [initialResetToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('resetToken') ?? queryParams.get('resetToken') ?? ''
  );

  useEffect(() => {
    if (initialResetToken) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [initialResetToken]);
  const expiredFlag = queryParams.get('expired') === '1';

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>(initialResetToken ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [simEmail, setSimEmail] = useState<SimulatedEmailPreview | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const next = await api.login(email, password);
      await refreshSession();
      if (returnToPath) {
        const dest = returnToPath;
        setReturnToPath(null);
        navigate(dest);
      } else if (next.user?.platformRole === 'platform_operator') {
        navigate('/ops');
      } else {
        const slug = next.activeTenantSlug ?? 'fergusson-campus';
        const activeMem = next.memberships.find((m) => m.tenantSlug === slug);
        navigate(activeMem?.role === 'tenant_admin' ? `/t/${slug}/admin` : `/t/${slug}/dashboard`);
      }
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setInfoMessage(null);
    try {
      const res = await api.forgotPassword(email);
      setInfoMessage(res.message);
      setSimEmail(res.simulatedEmail ?? null);
      refreshSimulatedEmails();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.resetPassword(resetToken, newPassword);
      setGlobalNotice({ type: 'success', text: res.message });
      setMode('login');
      setPassword('');
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F8F5] text-[#0F2137]">
      <PublicHeader />

      <main className="flex-1 max-w-md w-full mx-auto px-4 py-10">
        <div className="bg-white border border-[#E2DFD7] rounded-lg p-6 sm:p-8 space-y-5">
          {expiredFlag && (
            <div className="p-3 rounded-md bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] text-xs font-medium">
              Your session expired due to inactivity. Sign in again to return to your requested page.
            </div>
          )}

          {mode === 'login' && (
            <>
              <div>
                <h1 className="font-display text-2xl font-bold text-[#0F2137]">Sign in to TimeBank</h1>
                <p className="text-sm text-[#42546B] mt-1">
                  One identity across all your authorized communities.
                </p>
              </div>

              {error && <ErrorBanner error={error} />}

              <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-sm font-medium text-[#0F2137] mb-1">
                    Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="maviya.shaikh@fergusson.edu"
                    className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-sm font-medium text-[#0F2137] mb-1">
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656] disabled:opacity-60"
                >
                  {submitting ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              {adapterMode === 'mock' && (
                <div className="p-3 rounded-md bg-[#F9F8F5] border border-[#E2DFD7] text-xs text-[#42546B] space-y-1">
                  <p className="font-semibold text-[#0F2137]">Demo Reviewer Tip</p>
                  <p>
                    You can also switch instantly between fictional Member, Tenant Admin, and Platform Ops roles from the <strong>DEMO MODE</strong> control in the bottom-right corner, or sign in with <span className="font-mono">maviya.shaikh@fergusson.edu</span> / <span className="font-mono">DemoPass1!</span>.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-[#E2DFD7] text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoMessage(null);
                    setMode('forgot');
                  }}
                  className="text-[#0D6E6E] font-medium hover:underline"
                >
                  Forgot password?
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  className="text-[#42546B] hover:text-[#0F2137]"
                >
                  Create account
                </button>
              </div>
            </>
          )}

          {mode === 'forgot' && (
            <>
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-[#0D6E6E]" aria-hidden="true" />
                <h1 className="font-display text-xl font-bold text-[#0F2137]">Reset your password</h1>
              </div>
              {error && <ErrorBanner error={error} />}
              {infoMessage && (
                <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-[#166534] text-xs">
                  {infoMessage}
                </div>
              )}
              {adapterMode === 'mock' && simEmail && simEmail.actionToken && (
                <div className="p-3 rounded-md bg-[#E6F3F3] border border-[#B2D8D8] text-xs space-y-2">
                  <p className="font-semibold text-[#084C4C]">Simulated Reset Email (Demo Mode)</p>
                  <p className="text-[#42546B]">{simEmail.body}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setResetToken(simEmail.actionToken!);
                      setMode('reset');
                    }}
                    className="px-3 py-1.5 rounded bg-[#0D6E6E] text-white font-medium"
                  >
                    Open single-use reset form
                  </button>
                </div>
              )}
              <form onSubmit={(e) => void handleForgot(e)} className="space-y-4">
                <div>
                  <label htmlFor="forgot-email" className="block text-sm font-medium text-[#0F2137] mb-1">
                    Account email
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656]"
                >
                  Send reset link
                </button>
              </form>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-xs text-[#0D6E6E] font-medium hover:underline"
              >
                ← Back to sign in
              </button>
            </>
          )}

          {mode === 'reset' && (
            <>
              <h1 className="font-display text-xl font-bold text-[#0F2137]">Set new password</h1>
              {error && <ErrorBanner error={error} />}
              <form onSubmit={(e) => void handleReset(e)} className="space-y-4">
                <div>
                  <label htmlFor="reset-pw" className="block text-sm font-medium text-[#0F2137] mb-1">
                    New password
                  </label>
                  <input
                    id="reset-pw"
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars, upper, lower, digit"
                    className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656]"
                >
                  Update password &amp; revoke old sessions
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
