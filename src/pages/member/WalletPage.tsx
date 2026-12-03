import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { WalletPageData } from '../../api/client';
import { AppShell } from '../../components/layout/AppShell';
import { BalanceDisplay } from '../../components/ui/BalanceDisplay';
import { DataTable, TableColumn } from '../../components/ui/DataTable';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { useApp } from '../../context/AppContext';
import { LedgerEntryType, LedgerTransaction } from '../../types/domain';
import { formatCredits, formatDateTimeWithZone, formatSignedCredits } from '../../utils/format';

const ENTRY_TYPES: Array<{ value: LedgerEntryType | 'all'; label: string }> = [
  { value: 'all', label: 'All movements' },
  { value: 'signup_bonus', label: 'Signup bonus' },
  { value: 'hold', label: 'Escrow holds' },
  { value: 'release', label: 'Hold releases' },
  { value: 'refund', label: 'Refunds' },
  { value: 'earn', label: 'Earnings' },
  { value: 'spend', label: 'Completed spends' },
  { value: 'penalty', label: 'Late-cancel splits' },
  { value: 'admin_adjustment', label: 'Admin adjustments' },
];

export const WalletPage: React.FC<{ tenantSlug: string }> = ({ tenantSlug }) => {
  const { api, navigate, tenantEpoch, session } = useApp();
  const [typeFilter, setTypeFilter] = useState<LedgerEntryType | 'all'>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<WalletPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const activeTenantName =
    session.memberships.find((m) => m.tenantSlug === tenantSlug)?.tenantName ?? tenantSlug;

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getWallet(tenantSlug, { type: typeFilter, page, pageSize: 20 });
      setData(res);
    } catch (err) {
      setData(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setData(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantEpoch, typeFilter, page]);

  const columns: TableColumn<LedgerTransaction>[] = [
    {
      key: 'createdAtUtc',
      header: 'Timestamp',
      render: (tx) => (
        <span className="font-mono text-xs text-[#42546B] whitespace-nowrap">
          {formatDateTimeWithZone(tx.createdAtUtc)}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Movement',
      render: (tx) => (
        <span className="text-xs font-semibold uppercase tracking-wide text-[#0F2137]">
          {tx.type.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'Details',
      render: (tx) => (
        <div className="space-y-0.5">
          <p className="text-xs text-[#0F2137]">{tx.description}</p>
          {tx.bookingId && tx.bookingRef && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/t/${tenantSlug}/bookings/${tx.bookingId}`);
              }}
              className="font-mono text-[11px] font-semibold text-[#0D6E6E] hover:underline"
            >
              Booking #{tx.bookingRef} →
            </button>
          )}
        </div>
      ),
    },
    {
      key: 'availDelta',
      header: 'Available Δ',
      align: 'right',
      render: (tx) => {
        const val = tx.availableDeltaHundredths;
        const cls =
          val > 0 ? 'text-[#166534] font-semibold' : val < 0 ? 'text-[#991B1B]' : 'text-[#64748B]';
        return (
          <span className={`font-mono text-xs ${cls}`}>
            {val === 0 ? '0.00 cr' : formatSignedCredits(val)}
          </span>
        );
      },
    },
    {
      key: 'heldDelta',
      header: 'Held Δ',
      align: 'right',
      render: (tx) => {
        const val = tx.heldDeltaHundredths;
        const cls =
          val > 0 ? 'text-[#92400E] font-semibold' : val < 0 ? 'text-[#42546B]' : 'text-[#64748B]';
        return (
          <span className={`font-mono text-xs ${cls}`}>
            {val === 0 ? '0.00 cr' : formatSignedCredits(val)}
          </span>
        );
      },
    },
    {
      key: 'after',
      header: 'Avail / Held after',
      align: 'right',
      render: (tx) => (
        <span className="font-mono text-xs text-[#0F2137] whitespace-nowrap">
          {formatCredits(tx.availableAfterHundredths, false)} /{' '}
          {formatCredits(tx.heldAfterHundredths, false)} cr
        </span>
      ),
    },
  ];

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="wallet" pageTitle="Wallet & Immutable Ledger">
      {loading && <LoadingSkeleton rows={4} label="Loading tenant wallet and ledger…" />}
      {!loading && error != null && <ErrorBanner error={error} onRetry={() => void load()} />}

      {!loading && data && (
        <div className="space-y-6">
          <BalanceDisplay
            availableHundredths={data.wallet.availableHundredths}
            heldHundredths={data.wallet.heldHundredths}
            tenantName={activeTenantName}
          />

          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0F2137]">
                  Append-only credit ledger
                </h2>
                <p className="text-xs text-[#64748B]">
                  Every hold, release, split refund, and settlement is stored with fixed hundredths precision.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="wallet-filter" className="text-xs font-medium text-[#42546B]">
                  Filter:
                </label>
                <select
                  id="wallet-filter"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value as LedgerEntryType | 'all');
                    setPage(1);
                  }}
                  className="rounded-md border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs text-[#0F2137]"
                >
                  {ENTRY_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <DataTable
              columns={columns}
              rows={data.transactions}
              rowKey={(tx) => tx.id}
              emptyText="No ledger movements match this filter."
            />

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#C5C0B4] bg-white text-xs font-medium disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className="font-mono text-xs text-[#42546B] tabular-nums">
                  Page {data.page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#C5C0B4] bg-white text-xs font-medium disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
};
