import React from 'react';
import { Lock, Wallet } from 'lucide-react';
import { formatCredits } from '../../utils/format';

interface BalanceDisplayProps {
  availableHundredths: number;
  heldHundredths: number;
  tenantName?: string;
  compact?: boolean;
}

export const BalanceDisplay: React.FC<BalanceDisplayProps> = ({
  availableHundredths,
  heldHundredths,
  tenantName,
  compact = false,
}) => {
  if (compact) {
    return (
      <div className="inline-flex items-center gap-3 text-xs font-mono tabular-nums text-[#0F2137]">
        <span className="inline-flex items-center gap-1 text-[#0D6E6E] font-medium">
          <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{formatCredits(availableHundredths)}</span>
        </span>
        {heldHundredths > 0 && (
          <span className="inline-flex items-center gap-1 text-[#92400E]">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{formatCredits(heldHundredths)} held</span>
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="bg-white border border-[#E2DFD7] rounded-lg p-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-[#42546B]">Available balance</span>
          <Wallet className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
        </div>
        <p className="font-mono text-2xl font-semibold text-[#0D6E6E] tabular-nums">
          {formatCredits(availableHundredths)}
        </p>
        <p className="text-xs text-[#64748B]">
          {tenantName ? `Spendable only inside ${tenantName}.` : '1 hour = 1.00 Time Credit.'}
        </p>
      </div>

      <div className="bg-white border border-[#E2DFD7] rounded-lg p-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-[#42546B]">Held in escrow</span>
          <Lock className="w-4 h-4 text-[#92400E]" aria-hidden="true" />
        </div>
        <p className="font-mono text-2xl font-semibold text-[#92400E] tabular-nums">
          {formatCredits(heldHundredths)}
        </p>
        <p className="text-xs text-[#64748B]">
          Reserved for active requests, scheduled sessions, or open disputes.
        </p>
      </div>
    </div>
  );
};
