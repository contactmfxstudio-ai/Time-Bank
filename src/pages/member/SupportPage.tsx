import React, { useEffect, useState } from 'react';
import { HelpCircle, ShieldCheck } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { useApp } from '../../context/AppContext';
import { SafetyReport } from '../../types/domain';
import { formatDateTimeWithZone } from '../../utils/format';

export const SupportPage: React.FC<{ tenantSlug: string }> = ({ tenantSlug }) => {
  const { api, session, tenantEpoch, setGlobalNotice } = useApp();

  const [reports, setReports] = useState<SafetyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [email, setEmail] = useState(session.user?.email ?? '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketRef, setTicketRef] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getMyReports(tenantSlug);
      setReports(list);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setEmail(session.user?.email ?? '');
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantEpoch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const ticket = await api.submitSupportTicket(tenantSlug, {
        email,
        subject,
        message,
      });
      setTicketRef(ticket.referenceNumber);
      setSubject('');
      setMessage('');
      setGlobalNotice({
        type: 'success',
        text: `Support request ${ticket.referenceNumber} submitted to community moderators.`,
      });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="support" pageTitle="Help, Safety & Support">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monitored Support Form */}
        <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-[#0F2137]">
              Contact monitored community support
            </h2>
          </div>
          <p className="text-xs text-[#42546B]">
            Use this form if a 48-hour dispute window has closed, your account needs review, or you need assistance from a human moderator.
          </p>

          {ticketRef && (
            <div className="bg-[#DCFCE7] border border-[#BBF7D0] text-[#166534] rounded-md p-3.5 text-xs">
              Ticket <strong className="font-mono">{ticketRef}</strong> has been logged for moderator review.
            </div>
          )}

          {error != null && <ErrorBanner error={error} />}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <div>
              <label htmlFor="sup-email" className="block text-xs font-medium text-[#0F2137] mb-1">
                Reply email
              </label>
              <input
                id="sup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="sup-subj" className="block text-xs font-medium text-[#0F2137] mb-1">
                Subject
              </label>
              <input
                id="sup-subj"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Late session issue after 48h window"
                className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="sup-msg" className="block text-xs font-medium text-[#0F2137] mb-1">
                Message (min 10 characters)
              </label>
              <textarea
                id="sup-msg"
                rows={4}
                required
                minLength={10}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold hover:bg-[#095656] disabled:opacity-50"
            >
              {submitting ? 'Sending…' : 'Send to community support'}
            </button>
          </form>
        </section>

        {/* My Submitted Safety Reports & Quick Rules */}
        <div className="space-y-6">
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[#0F2137]">
                Your safety reports
              </h2>
            </div>

            {loading ? (
              <LoadingSkeleton rows={2} />
            ) : reports.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                You have not filed any safety reports in this community.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {reports.map((rep) => (
                  <li
                    key={rep.id}
                    className="border border-[#E2DFD7] rounded-md p-3 bg-[#F9F8F5] space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#0F2137]">
                        {rep.referenceNumber} · {rep.targetLabel}
                      </span>
                      <StatusBadge status={rep.status} />
                    </div>
                    <p className="text-[#42546B]">{rep.description}</p>
                    <p className="text-[11px] font-mono text-[#64748B]">
                      Submitted {formatDateTimeWithZone(rep.createdAtUtc)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-2 text-xs text-[#42546B]">
            <h3 className="font-display text-sm font-semibold text-[#0F2137]">
              Credit &amp; safety rules summary
            </h3>
            <ul className="list-disc pl-4 space-y-1">
              <li>1 hour = 1.00 Time Credit; sessions are 30, 60, 90, or 120 minutes.</li>
              <li>Credits stay inside the community where you earned or received them.</li>
              <li>Free cancellation at least 24 hours before start; late learner cancel splits 50/50.</li>
              <li>Disputes are resolved by community moderators within 3 business days.</li>
            </ul>
          </section>
        </div>
      </div>
    </AppShell>
  );
};
