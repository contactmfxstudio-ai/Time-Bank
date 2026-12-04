import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { ApiError, SimulatedEmailPreview, TenantConfig } from '../../types/domain';
import { ErrorBanner } from '../../components/ui/StateViews';

export const RegisterPage: React.FC = () => {
  const { api, navigate, refreshSession, refreshSimulatedEmails, adapterMode, setGlobalNotice } = useApp();

  const [verificationToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('verifyToken')
  );

  useEffect(() => {
    if (verificationToken) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, [verificationToken]);

  const [tenants, setTenants] = useState<TenantConfig[]>([]);
  const [tenantSlug, setTenantSlug] = useState('fergusson-campus');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);

  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [simEmail, setSimEmail] = useState<SimulatedEmailPreview | null>(null);
  const [resendInfo, setResendInfo] = useState<string | null>(null);

  useEffect(() => {
    void api.getPublicTenants().then(setTenants).catch(() => {});
  }, [api]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await api.register({
        tenantSlug,
        name,
        email,
        password,
        ageConfirmed,
        termsAccepted,
      });
      if (res.directSignIn) {
        try {
          const next = await api.login(email, password, tenantSlug);
          await refreshSession();
          navigate(`/t/${next.activeTenantSlug ?? tenantSlug}/dashboard`);
        } catch {
          setGlobalNotice({ type: 'success', text: res.message });
          navigate('/login');
        }
        return;
      }
      setPendingVerifyEmail(email.trim().toLowerCase());
      setSimEmail(res.simulatedEmail ?? null);
      if (adapterMode === 'real') setResendInfo(res.simulatedEmail ? res.message : 'Verification requested. If you are waiting for a link, check your inbox and spam folder. If nothing arrives, contact TimeBank support.');
      refreshSimulatedEmails();
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        setFieldErrors(err.details);
      }
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSimulateVerify = async (token: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.verifyEmail(token);
      const nextSession = await refreshSession();
      setGlobalNotice({ type: 'success', text: res.message });
      navigate(nextSession.activeTenantSlug ? `/t/${nextSession.activeTenantSlug}/dashboard` : '/login');
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!pendingVerifyEmail) return;
    setError(null);
    setResendInfo(null);
    try {
      const res = await api.resendVerification(pendingVerifyEmail);
      setResendInfo(res.simulatedEmail ? res.message : 'Verification requested. If you are waiting for a link, check your inbox and spam folder. If nothing arrives, contact TimeBank support.');
      if (res.simulatedEmail) setSimEmail(res.simulatedEmail);
      refreshSimulatedEmails();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F8F5] text-[#0F2137]">
      <PublicHeader />

      <main className="flex-1 max-w-lg w-full mx-auto px-4 py-10">
        {verificationToken ? (
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-6 space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#0F2137]">Verify your email</h1>
            {error != null && <ErrorBanner error={error} />}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSimulateVerify(verificationToken)}
              className="rounded-md bg-teal-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
            >
              {submitting ? 'Verifying…' : 'Verify email'}
            </button>
          </section>
        ) : !pendingVerifyEmail ? (
          <div className="bg-white border border-[#E2DFD7] rounded-lg p-6 sm:p-8 space-y-6">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0F2137]">Create your TimeBank account</h1>
              <p className="text-sm text-[#42546B] mt-1">
                Verified new members receive a one-time 2.00 Time Credit starter bonus in their community.
              </p>
            </div>

            {error != null && <ErrorBanner error={error} />}

            <form onSubmit={(e) => void handleRegister(e)} className="space-y-4" noValidate>
              <div>
                <label htmlFor="reg-tenant" className="block text-sm font-medium text-[#0F2137] mb-1">
                  Community
                </label>
                <select
                  id="reg-tenant"
                  value={tenantSlug}
                  onChange={(e) => setTenantSlug(e.target.value)}
                  className="w-full rounded-md border border-[#C5C0B4] bg-white px-3 py-2 text-sm text-[#0F2137]"
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.slug}>
                      {t.name} ({t.region})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="reg-name" className="block text-sm font-medium text-[#0F2137] mb-1">
                  Full name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="2–60 characters"
                  className={`w-full rounded-md border px-3 py-2 text-sm ${
                    fieldErrors.name ? 'border-[#991B1B] bg-[#FEF2F2]' : 'border-[#C5C0B4]'
                  }`}
                />
                {fieldErrors.name && <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.name}</p>}
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-sm font-medium text-[#0F2137] mb-1">
                  Email address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@campus.edu"
                  className={`w-full rounded-md border px-3 py-2 text-sm ${
                    fieldErrors.email ? 'border-[#991B1B] bg-[#FEF2F2]' : 'border-[#C5C0B4]'
                  }`}
                />
                {fieldErrors.email && <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.email}</p>}
              </div>

              <div>
                <label htmlFor="reg-password" className="block text-sm font-medium text-[#0F2137] mb-1">
                  Password
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, upper, lower, and digit"
                  className={`w-full rounded-md border px-3 py-2 text-sm ${
                    fieldErrors.password ? 'border-[#991B1B] bg-[#FEF2F2]' : 'border-[#C5C0B4]'
                  }`}
                />
                {fieldErrors.password && <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.password}</p>}
              </div>

              <div className="space-y-2.5 pt-2">
                <label className="flex items-start gap-2.5 text-sm text-[#0F2137] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ageConfirmed}
                    onChange={(e) => setAgeConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-[#C5C0B4] text-[#0D6E6E]"
                  />
                  <span>I confirm that I am 18 years of age or older.</span>
                </label>
                {fieldErrors.ageConfirmed && (
                  <p className="text-xs text-[#991B1B]">{fieldErrors.ageConfirmed}</p>
                )}

                <label className="flex items-start gap-2.5 text-sm text-[#0F2137] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5 rounded border-[#C5C0B4] text-[#0D6E6E]"
                  />
                  <span>
                    I accept the{' '}
                    <button
                      type="button"
                      onClick={() => navigate('/help')}
                      className="text-[#0D6E6E] underline"
                    >
                      Terms of Use and Privacy Policy
                    </button>
                    .
                  </span>
                </label>
                {fieldErrors.termsAccepted && (
                  <p className="text-xs text-[#991B1B]">{fieldErrors.termsAccepted}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656] disabled:opacity-60"
              >
                {submitting ? 'Creating account…' : 'Create account'}
              </button>
            </form>

            <p className="text-xs text-center text-[#64748B]">
              Already verified?{' '}
              <button type="button" onClick={() => navigate('/login')} className="text-[#0D6E6E] font-medium hover:underline">
                Sign in
              </button>
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#E2DFD7] rounded-lg p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#E6F3F3] text-[#0D6E6E] flex items-center justify-center">
                <Mail className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold text-[#0F2137]">Verify your email</h1>
                <p className="text-xs text-[#64748B]">Sent to {pendingVerifyEmail}</p>
              </div>
            </div>

            {error != null && <ErrorBanner error={error} />}
            {resendInfo && (
              <div className="p-3 rounded bg-[#DCFCE7] text-[#166534] text-xs font-medium">{resendInfo}</div>
            )}

            <p className="text-sm text-[#42546B]">
              Click the verification link in your email (valid for 24 hours) to activate your account and claim your 2.00 Time Credit starter bonus.
            </p>

            {adapterMode === 'mock' && simEmail && (
              <div className="border border-[#B2D8D8] bg-[#E6F3F3]/60 rounded-lg p-4 space-y-3">
                <p className="text-xs font-semibold text-[#084C4C]">
                  Simulated Email Delivery (Demo Mode)
                </p>
                <p className="text-xs text-[#0F2137] font-medium">{simEmail.subject}</p>
                <p className="text-xs text-[#42546B]">{simEmail.body}</p>
                {simEmail.actionToken && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSimulateVerify(simEmail.actionToken!)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656]"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Click simulated verification link</span>
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#E2DFD7] text-xs">
              <button
                type="button"
                onClick={() => void handleResend()}
                className="text-[#0D6E6E] font-medium hover:underline"
              >
                Resend verification email (max 3/hr)
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="text-[#42546B] hover:text-[#0F2137]"
              >
                Go to sign in
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
