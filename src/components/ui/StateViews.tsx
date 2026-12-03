import React from 'react';
import { AlertCircle, Lock, RefreshCw, WifiOff, Clock, Inbox } from 'lucide-react';
import { ApiError } from '../../types/domain';

export const LoadingSkeleton: React.FC<{ rows?: number; label?: string }> = ({
  rows = 3,
  label = 'Loading community data…',
}) => (
  <div className="space-y-3" role="status" aria-live="polite">
    <span className="sr-only">{label}</span>
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-16 rounded-lg bg-[#F2F0EB] border border-[#E2DFD7] animate-pulse"
      />
    ))}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="bg-white border border-[#E2DFD7] rounded-lg p-8 text-center flex flex-col items-center gap-3">
    <div className="w-11 h-11 rounded-lg bg-[#F2F0EB] text-[#0D6E6E] flex items-center justify-center">
      <Inbox className="w-5 h-5" aria-hidden="true" />
    </div>
    <h3 className="text-base font-semibold text-[#0F2137]">{title}</h3>
    <p className="text-sm text-[#42546B] max-w-md">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-1 px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656] whitespace-nowrap"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const ErrorBanner: React.FC<{
  error: unknown;
  onRetry?: () => void;
  retryLabel?: string;
}> = ({ error, onRetry, retryLabel = 'Retry' }) => {
  const apiErr = error instanceof ApiError ? error : null;
  const isOffline = apiErr?.code === 'OFFLINE' || apiErr?.code === 'NETWORK_TIMEOUT';
  const Icon = isOffline ? WifiOff : AlertCircle;
  const message =
    error instanceof Error ? error.message : 'Something went wrong while completing your request.';

  return (
    <div
      role="alert"
      className="bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5">
        <Icon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-sm">
          <p className="font-semibold">
            {apiErr?.code === 'OFFLINE'
              ? 'Offline — connection unavailable'
              : apiErr?.code === 'NETWORK_TIMEOUT'
                ? 'Network timeout — no duplicate submission'
                : 'Action could not be completed'}
          </p>
          <p className="mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-white border border-[#FECACA] text-[#991B1B] text-xs font-semibold hover:bg-[#FEF2F2] shrink-0 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{retryLabel}</span>
        </button>
      )}
    </div>
  );
};

export const AccessDeniedView: React.FC<{
  title?: string;
  message: string;
  onPrimaryAction?: () => void;
  primaryLabel?: string;
}> = ({
  title = '403 — Access Denied',
  message,
  onPrimaryAction,
  primaryLabel = 'Return to authorized workspace',
}) => (
  <div className="max-w-xl mx-auto my-8 bg-white border border-[#FECACA] rounded-lg p-8 flex flex-col items-start gap-4">
    <div className="w-11 h-11 rounded-lg bg-[#FEE2E2] text-[#991B1B] flex items-center justify-center">
      <Lock className="w-5 h-5" aria-hidden="true" />
    </div>
    <div>
      <h1 className="text-xl font-bold text-[#0F2137]">{title}</h1>
      <p className="text-sm text-[#42546B] mt-1.5">{message}</p>
    </div>
    {onPrimaryAction && (
      <button
        type="button"
        onClick={onPrimaryAction}
        className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656]"
      >
        {primaryLabel}
      </button>
    )}
  </div>
);

export const SessionExpiredView: React.FC<{
  onSignIn: () => void;
}> = ({ onSignIn }) => (
  <div className="max-w-lg mx-auto my-10 bg-white border border-[#FDE68A] rounded-lg p-8 flex flex-col items-start gap-4">
    <div className="w-11 h-11 rounded-lg bg-[#FEF3C7] text-[#92400E] flex items-center justify-center">
      <Clock className="w-5 h-5" aria-hidden="true" />
    </div>
    <div>
      <h1 className="text-xl font-bold text-[#0F2137]">Session expired</h1>
      <p className="text-sm text-[#42546B] mt-1.5">
        Your session expired after inactivity. Sign in again to return directly to where you left off.
      </p>
    </div>
    <button
      type="button"
      onClick={onSignIn}
      className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-sm font-medium hover:bg-[#095656]"
    >
      Sign in to continue
    </button>
  </div>
);
