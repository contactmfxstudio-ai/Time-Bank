import React, { useEffect, useState } from 'react';
import { Activity, KeyRound, Plus, ServerCog } from 'lucide-react';
import { BookingDetailResponse } from '../../api/client';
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
  ApiError,
  ElevatedAccessGrant,
  PlatformHealthSummary,
  PlatformTenantSummary,
} from '../../types/domain';
import { formatDateTimeWithZone } from '../../utils/format';

export const PlatformOpsPage: React.FC = () => {
  const { api, navigate, session, tenantEpoch, setGlobalNotice } = useApp();

  const [data, setData] = useState<PlatformHealthSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // Provision new tenant
  const [provName, setProvName] = useState('');
  const [provSlug, setProvSlug] = useState('');
  const [provRegion, setProvRegion] = useState('Mumbai, IN');
  const [provTimezone, setProvTimezone] = useState('Asia/Kolkata');

  // Toggle tenant status modal
  const [statusTarget, setStatusTarget] = useState<PlatformTenantSummary | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // Elevated support access (time-bound & audited)
  const [elevTenantSlug, setElevTenantSlug] = useState('fergusson-campus');
  const [elevReason, setElevReason] = useState('');
  const [activeGrant, setActiveGrant] = useState<ElevatedAccessGrant | null>(null);
  const [inspectBookingId, setInspectBookingId] = useState('bk-tb-2070');
  const [inspectedRecord, setInspectedRecord] = useState<BookingDetailResponse | null>(null);

  const [opError, setOpError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await api.getOpsOverview();
      setData(overview);
    } catch (err) {
      setData(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantEpoch, session.user?.id]);

  const isDenied = error instanceof ApiError && error.code === 'FORBIDDEN';
  const fallbackTenant = session.memberships[0]?.tenantSlug ?? 'fergusson-campus';

  if (!loading && isDenied) {
    return (
      <AppShell activeNav="ops" pageTitle="Platform Operations">
        <AccessDeniedView
          title="403 — Platform Operator Role Required"
          message="Platform Operations is strictly isolated from ordinary members and community admins. Private tenant workflows belong inside each tenant workspace."
          primaryLabel="Return to your community dashboard"
          onPrimaryAction={() => navigate(`/t/${fallbackTenant}/dashboard`)}
        />
      </AppShell>
    );
  }

  const tenantColumns: TableColumn<PlatformTenantSummary>[] = [
    {
      key: 'name',
      header: 'Tenant / Organization',
      render: (t) => (
        <div className="text-xs">
          <p className="font-semibold text-[#0F2137]">{t.name}</p>
          <p className="font-mono text-[11px] text-[#64748B]">/{t.slug}</p>
        </div>
      ),
    },
    {
      key: 'region',
      header: 'Region & TZ',
      render: (t) => (
        <span className="text-xs text-[#42546B]">
          {t.region} ({t.timezone})
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) => <StatusBadge status={t.status === 'active' ? 'Active' : 'Paused'} />,
    },
    {
      key: 'counts',
      header: 'Members / Active / Disputes',
      align: 'right',
      render: (t) => (
        <span className="font-mono text-xs">
          {t.memberCount} / {t.activeBookingsCount} / {t.openDisputesCount}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Control',
      align: 'right',
      render: (t) => (
        <button
          type="button"
          onClick={() => {
            setStatusTarget(t);
            setStatusReason('');
          }}
          className="px-2.5 py-1 rounded border border-[#C5C0B4] text-xs font-medium text-[#0F2137] hover:bg-[#F2F0EB]"
        >
          {t.status === 'active' ? 'Pause' : 'Activate'}
        </button>
      ),
    },
  ];

  return (
    <AppShell activeNav="ops" pageTitle="Platform Operations">
      {loading && <LoadingSkeleton rows={4} label="Loading platform operations summary…" />}
      {!loading && error != null && !isDenied && (
        <ErrorBanner error={error} onRetry={() => void load()} />
      )}

      {!loading && data && (
        <div className="space-y-6">
          {opError != null && <ErrorBanner error={opError} />}

          {/* Service Health Summary */}
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-[#0F2137]">
                  Platform service health
                </h2>
              </div>
              <StatusBadge status={data.apiStatus === 'healthy' ? 'Active' : 'Paused'} />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3">
                <p className="text-[#64748B]">Worker last run</p>
                <p className="font-mono font-semibold text-[#0F2137] mt-1">
                  {formatDateTimeWithZone(data.workerLastRunUtc)}
                </p>
              </div>
              <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3">
                <p className="text-[#64748B]">Outbox queue</p>
                <p className="font-mono text-lg font-bold text-[#0F2137] mt-1">
                  {data.outboxQueueDepth}
                </p>
              </div>
              <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3">
                <p className="text-[#64748B]">Email failures (24h)</p>
                <p className="font-mono text-lg font-bold text-[#0F2137] mt-1">
                  {data.emailFailureCount24h}
                </p>
              </div>
              <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3">
                <p className="text-[#64748B]">Ledger mismatch</p>
                <p className="font-mono text-lg font-bold text-[#166534] mt-1">
                  {data.reconciliationMismatchCount}
                </p>
              </div>
              <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-3">
                <p className="text-[#64748B]">HTTP 5xx (24h)</p>
                <p className="font-mono text-lg font-bold text-[#0F2137] mt-1">
                  {data.http5xxCount24h}
                </p>
              </div>
            </div>
          </section>

          {/* Tenant Provisioning + Registry */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ServerCog className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-[#0F2137]">
                  Provision new tenant
                </h2>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setOpError(null);
                  try {
                    const created = await api.provisionTenant({
                      name: provName,
                      slug: provSlug,
                      region: provRegion,
                      timezone: provTimezone,
                    });
                    setProvName('');
                    setProvSlug('');
                    setGlobalNotice({
                      type: 'success',
                      text: `Tenant "${created.name}" (/${created.slug}) provisioned cleanly.`,
                    });
                    await load();
                  } catch (err) {
                    setOpError(err);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="space-y-3 text-xs"
              >
                <div>
                  <label htmlFor="prov-name" className="block font-medium text-[#0F2137] mb-1">
                    Community / Campus Name
                  </label>
                  <input
                    id="prov-name"
                    type="text"
                    required
                    value={provName}
                    onChange={(e) => setProvName(e.target.value)}
                    placeholder="e.g., Symbiosis Tech Club"
                    className="w-full rounded-md border border-[#C5C0B4] px-3 py-1.5"
                  />
                </div>
                <div>
                  <label htmlFor="prov-slug" className="block font-medium text-[#0F2137] mb-1">
                    URL Slug
                  </label>
                  <input
                    id="prov-slug"
                    type="text"
                    required
                    value={provSlug}
                    onChange={(e) => setProvSlug(e.target.value)}
                    placeholder="e.g., symbiosis-pune"
                    className="w-full rounded-md border border-[#C5C0B4] px-3 py-1.5 font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="prov-reg" className="block font-medium text-[#0F2137] mb-1">
                      Region
                    </label>
                    <input
                      id="prov-reg"
                      type="text"
                      value={provRegion}
                      onChange={(e) => setProvRegion(e.target.value)}
                      className="w-full rounded-md border border-[#C5C0B4] px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label htmlFor="prov-tz" className="block font-medium text-[#0F2137] mb-1">
                      Default TZ
                    </label>
                    <input
                      id="prov-tz"
                      type="text"
                      value={provTimezone}
                      onChange={(e) => setProvTimezone(e.target.value)}
                      className="w-full rounded-md border border-[#C5C0B4] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md bg-[#0D6E6E] text-white font-semibold hover:bg-[#095656] disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Provision community</span>
                </button>
              </form>
            </section>

            <section className="lg:col-span-2 space-y-2">
              <h2 className="font-display text-sm font-semibold text-[#0F2137]">
                Tenant metadata registry (private exchange records hidden by default)
              </h2>
              <DataTable
                columns={tenantColumns}
                rows={data.tenants}
                rowKey={(t) => t.id}
              />
            </section>
          </div>

          {/* Time-Bound Authorized Support Elevation */}
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#92400E]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[#0F2137]">
                Time-bound elevated support access (audited)
              </h2>
            </div>
            <p className="text-xs text-[#42546B]">
              Platform operators see metadata only by default. Inspecting a specific private tenant record requires generating a time-bound (30-minute) audited elevation grant with a written incident reason.
            </p>

            {!activeGrant ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setOpError(null);
                  try {
                    const g = await api.requestElevatedAccess(elevTenantSlug, elevReason);
                    setActiveGrant(g);
                    setInspectedRecord(null);
                    await load();
                  } catch (err) {
                    setOpError(err);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end"
              >
                <div>
                  <label htmlFor="elev-slug" className="block font-medium text-[#0F2137] mb-1">
                    Target tenant
                  </label>
                  <select
                    id="elev-slug"
                    value={elevTenantSlug}
                    onChange={(e) => setElevTenantSlug(e.target.value)}
                    className="w-full rounded-md border border-[#C5C0B4] bg-white px-2.5 py-2"
                  >
                    {data.tenants.map((t) => (
                      <option key={t.id} value={t.slug}>
                        {t.name} ({t.slug})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="elev-reason" className="block font-medium text-[#0F2137] mb-1">
                    Incident / ticket reference &amp; reason (min 10 chars)
                  </label>
                  <input
                    id="elev-reason"
                    type="text"
                    required
                    minLength={10}
                    value={elevReason}
                    onChange={(e) => setElevReason(e.target.value)}
                    placeholder="e.g., INC-402 Escalated dispute ledger verification"
                    className="w-full rounded-md border border-[#C5C0B4] px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || elevReason.trim().length < 10}
                  className="px-4 py-2 rounded-md bg-[#0F2137] text-white font-semibold disabled:opacity-40"
                >
                  Request 30m elevation
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] rounded p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Active Grant <strong className="font-mono">{activeGrant.id}</strong> for{' '}
                    <strong>/{activeGrant.tenantSlug}</strong> — Expires{' '}
                    {formatDateTimeWithZone(activeGrant.expiresAtUtc)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGrant(null);
                      setInspectedRecord(null);
                    }}
                    className="underline font-semibold"
                  >
                    Close grant
                  </button>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setOpError(null);
                    try {
                      const rec = await api.getElevatedBookingDetail(
                        activeGrant.id,
                        activeGrant.tenantSlug,
                        inspectBookingId
                      );
                      setInspectedRecord(rec);
                      await load();
                    } catch (err) {
                      setOpError(err);
                    }
                  }}
                  className="flex flex-wrap gap-2 items-center text-xs"
                >
                  <label htmlFor="insp-bk" className="font-medium text-[#0F2137]">
                    Booking ID or Ref:
                  </label>
                  <input
                    id="insp-bk"
                    type="text"
                    value={inspectBookingId}
                    onChange={(e) => setInspectBookingId(e.target.value)}
                    placeholder="e.g., bk-tb-2070 or TB-2070"
                    className="rounded-md border border-[#C5C0B4] px-3 py-1.5 font-mono"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-md bg-[#0D6E6E] text-white font-semibold"
                  >
                    Inspect record (logged)
                  </button>
                </form>

                {inspectedRecord && (
                  <div className="bg-[#F9F8F5] border border-[#E2DFD7] rounded p-4 text-xs space-y-1">
                    <p className="font-semibold text-[#0F2137]">
                      Booking #{inspectedRecord.booking.referenceCode} —{' '}
                      {inspectedRecord.booking.skillName} ({inspectedRecord.booking.status})
                    </p>
                    <p className="text-[#42546B]">
                      Participants: {inspectedRecord.booking.learnerName} →{' '}
                      {inspectedRecord.booking.teacherName}
                    </p>
                    <p className="text-[#64748B]">
                      Messages attached: {inspectedRecord.messages.length} · Dispute:{' '}
                      {inspectedRecord.dispute?.caseNumber ?? 'None'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Platform Operator Audit Log */}
          <section className="space-y-2">
            <h2 className="font-display text-sm font-semibold text-[#0F2137]">
              Platform control-plane audit log
            </h2>
            <DataTable
              rows={data.platformAuditLog}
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
                  header: 'Operator',
                  render: (a) => <span className="text-xs font-medium">{a.actorName}</span>,
                },
                {
                  key: 'action',
                  header: 'Action',
                  render: (a) => (
                    <span className="font-mono text-xs font-semibold">
                      {a.action} · {a.objectId}
                    </span>
                  ),
                },
                {
                  key: 'reason',
                  header: 'Reason / Change',
                  render: (a) => (
                    <span className="text-xs text-[#42546B]">{a.reason ?? a.afterValue ?? '—'}</span>
                  ),
                },
              ]}
            />
          </section>
        </div>
      )}

      {/* Tenant Status Modal */}
      <ModalDialog
        open={statusTarget !== null}
        title={
          statusTarget
            ? `${statusTarget.status === 'active' ? 'Pause' : 'Activate'} ${statusTarget.name}`
            : 'Update tenant status'
        }
        onClose={() => setStatusTarget(null)}
      >
        {statusTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await api.updateTenantStatus(
                  statusTarget.slug,
                  statusTarget.status === 'active' ? 'paused' : 'active',
                  statusReason
                );
                setStatusTarget(null);
                setStatusReason('');
                await load();
              } catch (err) {
                setOpError(err);
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="ops-st-reason" className="block text-xs font-semibold text-[#0F2137] mb-1">
                Operational reason (min 5 characters)
              </label>
              <textarea
                id="ops-st-reason"
                rows={3}
                required
                minLength={5}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="px-3.5 py-2 rounded-md border border-[#C5C0B4] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || statusReason.trim().length < 5}
                className="px-4 py-2 rounded-md bg-[#0F2137] text-white text-xs font-semibold disabled:opacity-40"
              >
                Confirm change
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </AppShell>
  );
};
