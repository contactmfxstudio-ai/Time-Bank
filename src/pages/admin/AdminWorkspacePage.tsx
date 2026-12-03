import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Plus,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { ModalDialog } from '../../components/ui/ModalDialog';
import {
  AccessDeniedView,
  ErrorBanner,
  LoadingSkeleton,
} from '../../components/ui/StateViews';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useApp } from '../../context/AppContext';
import {
  AdminDashboardData,
  AdminMemberRecord,
  ApiError,
  AuditLogEntry,
  Booking,
  BookingStatus,
  DisputeCase,
  DisputeResolution,
  LedgerEntryType,
  LedgerTransaction,
  SafetyReport,
  SkillCategory,
  SkillItem,
} from '../../types/domain';
import {
  formatCredits,
  formatDateTimeWithZone,
  formatRelativeAge,
  formatSignedCredits,
  generateSubmissionKey,
  isValidHttpsUrl,
} from '../../utils/format';

type AdminTab = 'overview' | 'disputes' | 'reports' | 'users' | 'skills' | 'explorers' | 'audit';

export const AdminWorkspacePage: React.FC<{ tenantSlug: string }> = ({ tenantSlug }) => {
  const { api, navigate, tenantEpoch, session, setGlobalNotice } = useApp();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [disputes, setDisputes] = useState<DisputeCase[]>([]);
  const [reports, setReports] = useState<SafetyReport[]>([]);
  const [users, setUsers] = useState<AdminMemberRecord[]>([]);
  const [categories, setCategories] = useState<SkillCategory[]>([]);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<BookingStatus | 'all'>('all');
  const [txTypeFilter, setTxTypeFilter] = useState<LedgerEntryType | 'all'>('all');
  const [explorerSearch, setExplorerSearch] = useState('');

  // Dispute resolution modal
  const [selectedDispute, setSelectedDispute] = useState<DisputeCase | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeResolution, setDisputeResolution] =
    useState<DisputeResolution>('split_equal');
  const [disputeKey, setDisputeKey] = useState(() => generateSubmissionKey('disp'));

  // Report moderation modal
  const [selectedReport, setSelectedReport] = useState<SafetyReport | null>(null);
  const [reportAction, setReportAction] = useState<
    'dismiss' | 'warn' | 'remove_review' | 'suspend_user'
  >('dismiss');
  const [reportNote, setReportNote] = useState('');

  // User status modal
  const [selectedUser, setSelectedUser] = useState<AdminMemberRecord | null>(null);
  const [userReason, setUserReason] = useState('');

  // Skills & category inputs
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newSkillCategoryId, setNewSkillCategoryId] = useState('');
  const [newSkillName, setNewSkillName] = useState('');
  const [renamingSkillId, setRenamingSkillId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, disp, reps, usr, sk, bks, txs, aud] = await Promise.all([
        api.getAdminDashboard(tenantSlug),
        api.getAdminDisputes(tenantSlug),
        api.getAdminReports(tenantSlug),
        api.getAdminUsers(tenantSlug),
        api.getAdminSkills(tenantSlug),
        api.getAdminBookings(tenantSlug),
        api.getAdminTransactions(tenantSlug),
        api.getAdminAuditLog(tenantSlug),
      ]);
      setDashboard(dash);
      setDisputes(disp);
      setReports(reps);
      setUsers(usr);
      setCategories(sk.categories);
      setSkills(sk.skills);
      if (sk.categories.length > 0 && !newSkillCategoryId) {
        setNewSkillCategoryId(sk.categories[0].id);
      }
      setBookings(bks);
      setTransactions(txs);
      setAuditLogs(aud);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setDashboard(null);
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantEpoch]);

  const isDenied =
    error instanceof ApiError &&
    (error.code === 'FORBIDDEN' || error.code === 'TENANT_ISOLATION_DENIED');
  const fallbackTenant = session.memberships[0]?.tenantSlug ?? 'fergusson-campus';

  if (!loading && isDenied) {
    return (
      <AppShell tenantSlug={tenantSlug} activeNav="admin" pageTitle="Tenant Admin Console">
        <AccessDeniedView
          title="403 — Tenant Admin Access Required"
          message={error.message}
          primaryLabel="Return to dashboard"
          onPrimaryAction={() => navigate(`/t/${fallbackTenant}/dashboard`)}
        />
      </AppShell>
    );
  }

  const handleResolveDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDispute || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const resolved = await api.resolveAdminDispute(
        tenantSlug,
        selectedDispute.id,
        disputeResolution,
        disputeReason,
        disputeKey
      );
      setSelectedDispute(null);
      setDisputeReason('');
      setDisputeKey(generateSubmissionKey('disp'));
      setGlobalNotice({
        type: 'success',
        text: `Dispute #${resolved.caseNumber} resolved (${resolved.resolution?.replace(
          /_/g,
          ' '
        )}). Wallet and ledger updated atomically.`,
      });
      await loadAll();
    } catch (err) {
      setActionError(err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleActionReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReport || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const updated = await api.actionAdminReport(
        tenantSlug,
        selectedReport.id,
        reportAction,
        reportNote
      );
      setSelectedReport(null);
      setReportNote('');
      setGlobalNotice({
        type: 'success',
        text: `Report ${updated.referenceNumber} marked ${updated.status}.`,
      });
      await loadAll();
    } catch (err) {
      setActionError(err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleUserStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    const nextStatus = selectedUser.status === 'active' ? 'suspended' : 'active';
    try {
      await api.updateAdminUserStatus(tenantSlug, selectedUser.userId, nextStatus, userReason);
      setSelectedUser(null);
      setUserReason('');
      setGlobalNotice({
        type: 'success',
        text: `${selectedUser.name}'s membership status updated to ${nextStatus}.`,
      });
      await loadAll();
    } catch (err) {
      setActionError(err);
    } finally {
      setActionBusy(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    return !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const filteredBookings = bookings.filter((b) => {
    const q = explorerSearch.trim().toLowerCase();
    const matchStatus = bookingStatusFilter === 'all' || b.status === bookingStatusFilter;
    const matchQ =
      !q ||
      b.referenceCode.toLowerCase().includes(q) ||
      b.learnerName.toLowerCase().includes(q) ||
      b.teacherName.toLowerCase().includes(q) ||
      b.skillName.toLowerCase().includes(q);
    return matchStatus && matchQ;
  });

  const filteredTransactions = transactions.filter((t) => {
    const q = explorerSearch.trim().toLowerCase();
    const matchType = txTypeFilter === 'all' || t.type === txTypeFilter;
    const matchQ =
      !q ||
      t.description.toLowerCase().includes(q) ||
      (t.bookingRef?.toLowerCase().includes(q) ?? false);
    return matchType && matchQ;
  });

  const userColumns: TableColumn<AdminMemberRecord>[] = [
    {
      key: 'name',
      header: 'Member',
      render: (u) => (
        <div>
          <p className="font-semibold text-xs text-[#0F2137]">{u.name}</p>
          <p className="text-[11px] text-[#64748B]">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => (
        <span className="text-xs text-[#42546B]">
          {u.role === 'tenant_admin' ? 'Tenant Admin' : 'Member'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => <StatusBadge status={u.status === 'active' ? 'Active' : 'Suspended'} />,
    },
    {
      key: 'balances',
      header: 'Avail / Held',
      align: 'right',
      render: (u) => (
        <span className="font-mono text-xs">
          {formatCredits(u.availableHundredths, false)} / {formatCredits(u.heldHundredths, false)} cr
        </span>
      ),
    },
    {
      key: 'strikes',
      header: 'Strikes (90d)',
      align: 'right',
      render: (u) => <span className="font-mono text-xs">{u.strikesLast90Days}</span>,
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (u) =>
        u.role === 'tenant_admin' ? (
          <span className="text-[11px] text-[#64748B]">Protected</span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setSelectedUser(u);
              setUserReason('');
              setActionError(null);
            }}
            className={`px-2.5 py-1 rounded text-xs font-medium border ${
              u.status === 'active'
                ? 'border-[#FECACA] text-[#991B1B] hover:bg-[#FEE2E2]'
                : 'border-[#BBF7D0] text-[#166534] hover:bg-[#DCFCE7]'
            }`}
          >
            {u.status === 'active' ? 'Suspend' : 'Reactivate'}
          </button>
        ),
    },
  ];

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="admin" pageTitle="Tenant Admin Console">
      {loading && <LoadingSkeleton rows={4} label="Loading tenant admin workspace…" />}
      {!loading && error != null && !isDenied && (
        <ErrorBanner error={error} onRetry={() => void loadAll()} />
      )}

      {!loading && dashboard && (
        <div className="space-y-6">
          {/* Sub-navigation Tabs */}
          <div
            role="tablist"
            aria-label="Admin workspace sections"
            className="bg-white border border-[#E2DFD7] rounded-lg p-2 flex flex-wrap gap-1.5"
          >
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'disputes', label: `Disputes (${dashboard.openDisputesCount} open)` },
                { id: 'reports', label: `Reports (${dashboard.openReportsCount} open)` },
                { id: 'users', label: `Members (${dashboard.totalMembers})` },
                { id: 'skills', label: 'Skills & categories' },
                { id: 'explorers', label: 'Bookings & ledger' },
                { id: 'audit', label: `Audit log (${auditLogs.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-[#0F2137] text-white'
                    : 'text-[#42546B] hover:bg-[#F2F0EB] hover:text-[#0F2137]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {actionError != null && <ErrorBanner error={actionError} />}

          {/* TAB 1: OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              {dashboard.alerts.length > 0 && (
                <div className="space-y-2">
                  {dashboard.alerts.map((al) => (
                    <div
                      key={al.id}
                      className={`rounded-lg px-4 py-3 border text-xs font-medium flex items-center justify-between gap-3 ${
                        al.severity === 'error'
                          ? 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]'
                          : al.severity === 'warning'
                            ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                            : 'bg-[#E6F3F3] border-[#B2D8D8] text-[#084C4C]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{al.message}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setTab(al.id === 'al-rep' ? 'reports' : 'disputes')}
                        className="underline font-semibold shrink-0"
                      >
                        Open queue →
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E2DFD7] rounded-lg p-4">
                  <p className="text-xs text-[#64748B]">Members (active / suspended)</p>
                  <p className="font-mono text-2xl font-bold text-[#0F2137] mt-1 tabular-nums">
                    {dashboard.activeMembers}{' '}
                    <span className="text-sm font-normal text-[#64748B]">
                      / {dashboard.suspendedMembers} susp.
                    </span>
                  </p>
                </div>
                <div className="bg-white border border-[#E2DFD7] rounded-lg p-4">
                  <p className="text-xs text-[#64748B]">Completed exchange hours</p>
                  <p className="font-mono text-2xl font-bold text-[#0D6E6E] mt-1 tabular-nums">
                    {dashboard.completedHoursThisWeek.toFixed(1)} h
                  </p>
                </div>
                <div className="bg-white border border-[#E2DFD7] rounded-lg p-4">
                  <p className="text-xs text-[#64748B]">Credits in circulation / held</p>
                  <p className="font-mono text-lg font-bold text-[#0F2137] mt-1 tabular-nums">
                    {formatCredits(dashboard.creditsInCirculationHundredths)}{' '}
                    <span className="text-xs font-normal text-[#92400E]">
                      ({formatCredits(dashboard.creditsHeldHundredths)} held)
                    </span>
                  </p>
                </div>
                <div className="bg-white border border-[#E2DFD7] rounded-lg p-4">
                  <p className="text-xs text-[#64748B]">Ledger reconciliation mismatch</p>
                  <p className="font-mono text-2xl font-bold text-[#166534] mt-1 tabular-nums">
                    {dashboard.reconciliationMismatchCount}
                  </p>
                </div>
              </div>

              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-[#0F2137]">
                  Bookings by lifecycle status ({dashboard.tenant.name})
                </h2>
                <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2 text-center">
                  {Object.entries(dashboard.bookingsByStatus).map(([st, count]) => (
                    <div key={st} className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-2.5">
                      <p className="font-mono text-lg font-bold text-[#0F2137] tabular-nums">{count}</p>
                      <p className="text-[11px] text-[#42546B]">{st}</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: DISPUTES QUEUE */}
          {tab === 'disputes' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#42546B]">
                  Ordered oldest-first. Cases older than 2 business days (48h) are highlighted against the 3-business-day SLA.
                </p>
              </div>
              {disputes.length === 0 ? (
                <p className="bg-white border border-[#E2DFD7] rounded-lg p-6 text-sm text-[#64748B]">
                  No disputes in {dashboard.tenant.name}.
                </p>
              ) : (
                disputes.map((d) => {
                  const ageHours = (Date.now() - new Date(d.openedAtUtc).getTime()) / (3600 * 1000);
                  const slaWarning = d.status !== 'Resolved' && ageHours >= 48;
                  return (
                    <article
                      key={d.id}
                      className={`bg-white rounded-lg p-5 space-y-4 border ${
                        slaWarning ? 'border-[#DC2626]' : 'border-[#E2DFD7]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#0F2137]">
                            #{d.caseNumber}
                          </span>
                          <StatusBadge status={d.status} />
                          <span className="text-sm font-semibold text-[#0F2137]">
                            {d.skillName} (Booking #{d.bookingRef})
                          </span>
                          {slaWarning && (
                            <span className="text-xs font-semibold text-[#991B1B] bg-[#FEE2E2] px-2 py-0.5 rounded border border-[#FECACA]">
                              SLA &gt; 2 days ({formatRelativeAge(d.openedAtUtc)})
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#92400E] tabular-nums">
                          Frozen hold: {formatCredits(d.heldHundredths)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3.5 space-y-1">
                          <p className="font-semibold text-[#0F2137]">
                            Opener ({d.openedByUserId === d.learnerId ? `${d.learnerName} · Learner` : `${d.teacherName} · Teacher`})
                          </p>
                          <p className="text-[#42546B]">{d.openerStatement}</p>
                          {d.openerEvidenceUrl && isValidHttpsUrl(d.openerEvidenceUrl) && (
                            <a
                              href={d.openerEvidenceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#0D6E6E] underline"
                            >
                              <span>View evidence</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                        <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3.5 space-y-1">
                          <p className="font-semibold text-[#0F2137]">
                            Responder ({d.openedByUserId === d.learnerId ? `${d.teacherName} · Teacher` : `${d.learnerName} · Learner`})
                          </p>
                          <p className="text-[#42546B]">
                            {d.responderStatement ?? 'No response submitted yet.'}
                          </p>
                        </div>
                      </div>

                      {d.status === 'Resolved' ? (
                        <div className="bg-[#DCFCE7] border border-[#BBF7D0] text-[#166534] rounded p-3 text-xs">
                          <strong>Resolved:</strong> {d.resolution?.replace(/_/g, ' ')} — Reason:{' '}
                          {d.resolutionReason} (by {d.resolvedByName})
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2DFD7]">
                          <button
                            type="button"
                            onClick={() => navigate(`/t/${tenantSlug}/bookings/${d.bookingId}`)}
                            className="text-xs font-medium text-[#0D6E6E] hover:underline"
                          >
                            Inspect booking messages &amp; timeline →
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDispute(d);
                              setDisputeReason('');
                              setDisputeResolution('split_equal');
                              setDisputeKey(generateSubmissionKey('disp'));
                              setActionError(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold hover:bg-[#095656]"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Adjudicate &amp; settle credits</span>
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: REPORTS QUEUE */}
          {tab === 'reports' && (
            <div className="space-y-3">
              {reports.length === 0 ? (
                <p className="bg-white border border-[#E2DFD7] rounded-lg p-6 text-sm text-[#64748B]">
                  No safety reports filed in this community.
                </p>
              ) : (
                reports.map((rep) => (
                  <article
                    key={rep.id}
                    className="bg-white border border-[#E2DFD7] rounded-lg p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#0F2137]">
                          {rep.referenceNumber}
                        </span>
                        <StatusBadge status={rep.status} />
                        <span className="font-semibold text-[#0F2137]">
                          {rep.targetLabel} ({rep.targetType})
                        </span>
                      </div>
                      <p className="text-[#42546B]">{rep.description}</p>
                      <p className="text-[#64748B]">
                        Reporter: {rep.reporterName} · {formatRelativeAge(rep.createdAtUtc)}
                      </p>
                      {rep.moderationNote && (
                        <p className="text-[#166534] font-medium">
                          Note ({rep.moderationAction}): {rep.moderationNote}
                        </p>
                      )}
                    </div>
                    {rep.status === 'Open' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedReport(rep);
                          setReportAction('dismiss');
                          setReportNote('');
                        }}
                        className="px-3.5 py-2 rounded-md bg-[#0F2137] text-white text-xs font-medium shrink-0"
                      >
                        Take moderation action
                      </button>
                    )}
                  </article>
                ))
              )}
            </div>
          )}

          {/* TAB 4: USERS */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search community members"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by name or email…"
                  className="w-full rounded-md border border-[#C5C0B4] bg-white pl-9 pr-3 py-2 text-xs"
                />
              </div>
              <DataTable columns={userColumns} rows={filteredUsers} rowKey={(u) => u.userId} />
            </div>
          )}

          {/* TAB 5: SKILLS & CATEGORIES */}
          {tab === 'skills' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
                <h2 className="font-display text-sm font-semibold text-[#0F2137]">
                  Categories ({categories.length})
                </h2>
                <ul className="space-y-1.5 text-xs">
                  {categories.map((c) => (
                    <li
                      key={c.id}
                      className="flex items-center justify-between px-3 py-2 rounded bg-[#F9F8F5] border border-[#E2DFD7]"
                    >
                      <span className="font-medium text-[#0F2137]">{c.name}</span>
                      <StatusBadge status={c.active ? 'Active' : 'Paused'} />
                    </li>
                  ))}
                </ul>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setActionError(null);
                    try {
                      await api.createAdminCategory(tenantSlug, newCategoryName);
                      setNewCategoryName('');
                      await loadAll();
                    } catch (err) {
                      setActionError(err);
                    }
                  }}
                  className="flex gap-2 pt-2 border-t border-[#E2DFD7]"
                >
                  <input
                    type="text"
                    required
                    placeholder="New category name"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    className="flex-1 rounded-md border border-[#C5C0B4] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-md bg-[#0D6E6E] text-white text-xs font-medium"
                  >
                    Create
                  </button>
                </form>
              </section>

              <section className="lg:col-span-2 bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
                <h2 className="font-display text-sm font-semibold text-[#0F2137]">
                  Community skills ({skills.length})
                </h2>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setActionError(null);
                    try {
                      await api.createAdminSkill(tenantSlug, newSkillCategoryId, newSkillName);
                      setNewSkillName('');
                      await loadAll();
                    } catch (err) {
                      setActionError(err);
                    }
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <select
                    aria-label="Category for new skill"
                    value={newSkillCategoryId}
                    onChange={(e) => setNewSkillCategoryId(e.target.value)}
                    className="rounded-md border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="New skill name…"
                    value={newSkillName}
                    onChange={(e) => setNewSkillName(e.target.value)}
                    className="flex-1 rounded-md border border-[#C5C0B4] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-md bg-[#0D6E6E] text-white text-xs font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add skill</span>
                  </button>
                </form>

                <ul className="divide-y divide-[#E2DFD7]">
                  {skills.map((s) => (
                    <li key={s.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      {renamingSkillId === s.id ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            await api.renameAdminSkill(tenantSlug, s.id, renameText);
                            setRenamingSkillId(null);
                            await loadAll();
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            required
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            className="rounded border border-[#C5C0B4] px-2 py-1 text-xs"
                          />
                          <button type="submit" className="text-[#0D6E6E] font-semibold">
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingSkillId(null)}
                            className="text-[#64748B]"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div>
                          <span className="font-semibold text-[#0F2137]">{s.name}</span> ·{' '}
                          <span className="text-[#64748B]">{s.categoryName}</span> ·{' '}
                          <span className="font-mono text-[#0D6E6E]">
                            {s.teacherCount} teachers
                          </span>
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <StatusBadge status={s.active ? 'Active' : 'Paused'} />
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingSkillId(s.id);
                            setRenameText(s.name);
                          }}
                          className="text-[#42546B] hover:underline"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.toggleAdminSkill(tenantSlug, s.id, !s.active);
                            await loadAll();
                          }}
                          className="text-[#0D6E6E] font-medium hover:underline"
                        >
                          {s.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}

          {/* TAB 6: BOOKINGS & TRANSACTIONS EXPLORERS (READ-ONLY) */}
          {tab === 'explorers' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={explorerSearch}
                  onChange={(e) => setExplorerSearch(e.target.value)}
                  placeholder="Filter by reference (#TB-...), member, or skill…"
                  className="w-full sm:w-72 rounded-md border border-[#C5C0B4] bg-white px-3 py-1.5 text-xs"
                />
                <select
                  aria-label="Booking status filter"
                  value={bookingStatusFilter}
                  onChange={(e) => setBookingStatusFilter(e.target.value as BookingStatus | 'all')}
                  className="rounded-md border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="all">All booking statuses</option>
                  {(
                    [
                      'Requested',
                      'Scheduled',
                      'Delivered',
                      'Completed',
                      'Disputed',
                      'Resolved',
                      'Cancelled',
                      'Declined',
                      'Expired',
                    ] as const
                  ).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Ledger type filter"
                  value={txTypeFilter}
                  onChange={(e) => setTxTypeFilter(e.target.value as LedgerEntryType | 'all')}
                  className="rounded-md border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="all">All ledger types</option>
                  <option value="signup_bonus">Signup bonus</option>
                  <option value="hold">Hold</option>
                  <option value="release">Release</option>
                  <option value="refund">Refund</option>
                  <option value="earn">Earn</option>
                  <option value="spend">Spend</option>
                  <option value="penalty">Penalty</option>
                </select>
              </div>

              <section className="space-y-2">
                <h2 className="font-display text-sm font-semibold text-[#0F2137]">
                  Bookings explorer (read-only · {filteredBookings.length})
                </h2>
                <DataTable
                  rows={filteredBookings}
                  rowKey={(b) => b.id}
                  onRowClick={(b) => navigate(`/t/${tenantSlug}/bookings/${b.id}`)}
                  columns={[
                    {
                      key: 'ref',
                      header: 'Ref',
                      render: (b) => <span className="font-mono text-xs">#{b.referenceCode}</span>,
                    },
                    {
                      key: 'skill',
                      header: 'Skill & Participants',
                      render: (b) => (
                        <div className="text-xs">
                          <p className="font-semibold text-[#0F2137]">{b.skillName}</p>
                          <p className="text-[#64748B]">
                            {b.learnerName} → {b.teacherName}
                          </p>
                        </div>
                      ),
                    },
                    {
                      key: 'status',
                      header: 'Status',
                      render: (b) => <StatusBadge status={b.status} outcomeCode={b.outcomeCode} />,
                    },
                    {
                      key: 'credits',
                      header: 'Credits',
                      align: 'right',
                      render: (b) => (
                        <span className="font-mono text-xs">{formatCredits(b.creditCostHundredths)}</span>
                      ),
                    },
                  ]}
                />
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-sm font-semibold text-[#0F2137]">
                  Transaction ledger explorer (read-only · {filteredTransactions.length})
                </h2>
                <DataTable
                  rows={filteredTransactions.slice(0, 40)}
                  rowKey={(t) => t.id}
                  columns={[
                    {
                      key: 'time',
                      header: 'Time',
                      render: (t) => (
                        <span className="font-mono text-xs text-[#64748B]">
                          {formatDateTimeWithZone(t.createdAtUtc)}
                        </span>
                      ),
                    },
                    {
                      key: 'type',
                      header: 'Type',
                      render: (t) => (
                        <span className="font-mono text-xs uppercase">{t.type}</span>
                      ),
                    },
                    {
                      key: 'desc',
                      header: 'Description',
                      render: (t) => <span className="text-xs">{t.description}</span>,
                    },
                    {
                      key: 'delta',
                      header: 'Avail Δ / Held Δ',
                      align: 'right',
                      render: (t) => (
                        <span className="font-mono text-xs">
                          {formatSignedCredits(t.availableDeltaHundredths)} /{' '}
                          {formatSignedCredits(t.heldDeltaHundredths)}
                        </span>
                      ),
                    },
                  ]}
                />
              </section>
            </div>
          )}

          {/* TAB 7: AUDIT LOG */}
          {tab === 'audit' && (
            <section className="space-y-2">
              <p className="text-xs text-[#64748B]">
                Immutable tenant audit trail (suspensions, dispute resolutions, skill catalogue edits).
              </p>
              <DataTable
                rows={auditLogs}
                rowKey={(a) => a.id}
                columns={[
                  {
                    key: 'time',
                    header: 'Timestamp',
                    render: (a) => (
                      <span className="font-mono text-xs text-[#64748B]">
                        {formatDateTimeWithZone(a.createdAtUtc)}
                      </span>
                    ),
                  },
                  {
                    key: 'actor',
                    header: 'Actor',
                    render: (a) => <span className="text-xs font-medium">{a.actorName}</span>,
                  },
                  {
                    key: 'action',
                    header: 'Action & Object',
                    render: (a) => (
                      <div className="text-xs">
                        <span className="font-mono font-semibold text-[#0F2137]">{a.action}</span>{' '}
                        <span className="text-[#64748B]">
                          · {a.objectType} ({a.objectId})
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: 'change',
                    header: 'Change / Reason',
                    render: (a) => (
                      <div className="text-xs text-[#42546B]">
                        {a.beforeValue || a.afterValue ? (
                          <p className="font-mono text-[11px]">
                            {a.beforeValue ?? '—'} → {a.afterValue ?? '—'}
                          </p>
                        ) : null}
                        {a.reason && <p>{a.reason}</p>}
                      </div>
                    ),
                  },
                ]}
              />
            </section>
          )}
        </div>
      )}

      {/* Resolve Dispute Modal */}
      <ModalDialog
        open={selectedDispute !== null}
        title={selectedDispute ? `Resolve Dispute #${selectedDispute.caseNumber}` : 'Resolve dispute'}
        onClose={() => setSelectedDispute(null)}
      >
        {selectedDispute && (
          <form onSubmit={(e) => void handleResolveDispute(e)} className="space-y-4">
            <p className="text-xs text-[#42546B]">
              Frozen escrow: <strong className="font-mono">{formatCredits(selectedDispute.heldHundredths)}</strong>.
              Once committed, the ledger updates atomically and both parties are notified.
            </p>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#0F2137]">Decision</p>
              {(
                [
                  {
                    value: 'refund_learner',
                    label: `Refund ${selectedDispute.learnerName} 100%`,
                  },
                  {
                    value: 'split_equal',
                    label: 'Split escrow hold equally (50% / 50%)',
                  },
                  {
                    value: 'release_to_teacher',
                    label: `Release 100% to ${selectedDispute.teacherName}`,
                  },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.value}
                  className="flex items-center gap-2 p-2.5 rounded border border-[#E2DFD7] text-xs cursor-pointer hover:bg-[#F9F8F5]"
                >
                  <input
                    type="radio"
                    name="dispute-resolution"
                    checked={disputeResolution === opt.value}
                    onChange={() => setDisputeResolution(opt.value)}
                  />
                  <span className="font-medium text-[#0F2137]">{opt.label}</span>
                </label>
              ))}
            </div>

            <div>
              <label htmlFor="disp-audit-reason" className="block text-xs font-semibold text-[#0F2137] mb-1">
                Written audit reason (required, min 10 characters)
              </label>
              <textarea
                id="disp-audit-reason"
                rows={3}
                required
                minLength={10}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Document findings from both statements and session logs…"
                className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedDispute(null)}
                className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy || disputeReason.trim().length < 10}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold disabled:opacity-40"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{actionBusy ? 'Settling…' : 'Commit resolution'}</span>
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Moderation Report Action Modal */}
      <ModalDialog
        open={selectedReport !== null}
        title={selectedReport ? `Moderate ${selectedReport.referenceNumber}` : 'Moderate report'}
        onClose={() => setSelectedReport(null)}
      >
        {selectedReport && (
          <form onSubmit={(e) => void handleActionReport(e)} className="space-y-4">
            <div>
              <label htmlFor="mod-act" className="block text-xs font-semibold text-[#0F2137] mb-1">
                Action
              </label>
              <select
                id="mod-act"
                value={reportAction}
                onChange={(e) =>
                  setReportAction(e.target.value as 'dismiss' | 'warn' | 'remove_review' | 'suspend_user')
                }
                className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
              >
                <option value="dismiss">Dismiss report</option>
                <option value="warn">Issue formal warning</option>
                <option value="remove_review">Remove offending review</option>
                <option value="suspend_user">Suspend reported user</option>
              </select>
            </div>
            <div>
              <label htmlFor="mod-note" className="block text-xs font-semibold text-[#0F2137] mb-1">
                Moderation note (required, min 5 characters)
              </label>
              <textarea
                id="mod-note"
                rows={3}
                required
                minLength={5}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy || reportNote.trim().length < 5}
                className="px-4 py-2 rounded-md bg-[#0F2137] text-white text-xs font-semibold disabled:opacity-40"
              >
                Apply &amp; log
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* User Suspend / Reactivate Modal */}
      <ModalDialog
        open={selectedUser !== null}
        title={
          selectedUser
            ? `${selectedUser.status === 'active' ? 'Suspend' : 'Reactivate'} ${selectedUser.name}`
            : 'Update member status'
        }
        onClose={() => setSelectedUser(null)}
      >
        {selectedUser && (
          <form onSubmit={(e) => void handleToggleUserStatus(e)} className="space-y-4">
            <p className="text-xs text-[#42546B]">
              {selectedUser.status === 'active'
                ? 'Suspending this membership hides the member from search, blocks tenant actions, and auto-cancels pending requests addressed to them.'
                : 'Reactivating restores member access to this community.'}
            </p>
            <div>
              <label htmlFor="usr-reason" className="block text-xs font-semibold text-[#0F2137] mb-1">
                Written audit reason (min 5 characters)
              </label>
              <textarea
                id="usr-reason"
                rows={3}
                required
                minLength={5}
                value={userReason}
                onChange={(e) => setUserReason(e.target.value)}
                className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy || userReason.trim().length < 5}
                className="px-4 py-2 rounded-md bg-[#991B1B] text-white text-xs font-semibold disabled:opacity-40"
              >
                Confirm {selectedUser.status === 'active' ? 'suspension' : 'reactivation'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </AppShell>
  );
};
