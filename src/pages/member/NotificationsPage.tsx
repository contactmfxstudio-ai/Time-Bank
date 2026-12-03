import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { useApp } from '../../context/AppContext';
import { NotificationItem } from '../../types/domain';
import { formatDateTimeWithZone } from '../../utils/format';

export const NotificationsPage: React.FC<{ tenantSlug: string }> = ({ tenantSlug }) => {
  const { api, navigate, tenantEpoch, setUnreadNotifications } = useApp();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getNotifications(tenantSlug);
      setItems(list);
      setUnreadNotifications(list.filter((n) => !n.read).length);
    } catch (err) {
      setItems([]);
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setItems([]);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantEpoch]);

  const handleOpen = async (n: NotificationItem) => {
    if (!n.read) {
      await api.markNotificationRead(tenantSlug, n.id);
      const updated = items.map((x) => (x.id === n.id ? { ...x, read: true } : x));
      setItems(updated);
      setUnreadNotifications(updated.filter((x) => !x.read).length);
    }
    if (n.bookingId) {
      navigate(`/t/${tenantSlug}/bookings/${n.bookingId}`);
    }
  };

  const handleMarkAll = async () => {
    await api.markAllNotificationsRead(tenantSlug);
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    setUnreadNotifications(0);
  };

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="notifications" pageTitle="Notifications">
      <div className="max-w-3xl space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-xs text-[#64748B]">
            Notifications are scoped strictly to your active community.
          </p>
          {items.some((n) => !n.read) && (
            <button
              type="button"
              onClick={() => void handleMarkAll()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#C5C0B4] bg-white text-xs font-medium text-[#0F2137] hover:bg-[#F2F0EB]"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[#0D6E6E]" aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {loading && <LoadingSkeleton rows={3} label="Loading notifications…" />}
        {!loading && error != null && <ErrorBanner error={error} onRetry={() => void load()} />}

        {!loading && error == null && items.length === 0 && (
          <EmptyState
            title="You are all caught up"
            description="Booking requests, confirmations, cancellations, and dispute updates will appear here."
          />
        )}

        {!loading && items.length > 0 && (
          <ul className="bg-white border border-[#E2DFD7] rounded-lg divide-y divide-[#E2DFD7] overflow-hidden">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => void handleOpen(n)}
                  className={`w-full text-left p-4 flex items-start justify-between gap-3 transition-colors hover:bg-[#F9F8F5] ${
                    !n.read ? 'bg-[#E6F3F3]/40' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Bell
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        n.read ? 'text-[#64748B]' : 'text-[#0D6E6E]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5 min-w-0">
                      <p className={`text-sm ${n.read ? 'font-medium' : 'font-semibold'} text-[#0F2137]`}>
                        {n.title}
                      </p>
                      <p className="text-xs text-[#42546B]">{n.body}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {formatDateTimeWithZone(n.createdAtUtc)}
                    </p>
                    {!n.read && (
                      <span className="inline-block text-[11px] font-semibold text-[#0D6E6E]">
                        Unread
                      </span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
};
