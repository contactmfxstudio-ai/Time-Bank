import React from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { BookingStatus, DisputeStatus, OutcomeCode, ReportStatus } from '../../types/domain';

interface StatusBadgeProps {
  status: BookingStatus | DisputeStatus | ReportStatus | 'Active' | 'Suspended' | 'Paused';
  outcomeCode?: OutcomeCode;
}

const OUTCOME_LABELS: Partial<Record<OutcomeCode, string>> = {
  mutual_confirmation: 'Mutually confirmed',
  auto_release: 'Auto-released (48h)',
  inactivity_refund: 'Inactivity refund',
  no_show_uncontested: 'No-show settled',
  learner_cancel_full: 'Cancelled (100% refund)',
  learner_cancel_split: 'Late cancel (50/50 split)',
  teacher_cancel: 'Cancelled by teacher',
  declined: 'Declined',
  expired: 'Expired (48h)',
  dispute_release: 'Resolved: Released to teacher',
  dispute_refund: 'Resolved: Refunded learner',
  dispute_split: 'Resolved: 50/50 split',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, outcomeCode }) => {
  const label = outcomeCode && OUTCOME_LABELS[outcomeCode] ? OUTCOME_LABELS[outcomeCode]! : status;

  let tone = 'bg-[#F2F0EB] text-[#42546B] border-[#E2DFD7]';
  let Icon = Clock;

  switch (status) {
    case 'Scheduled':
    case 'Completed':
    case 'Active':
    case 'Resolved':
    case 'Actioned':
      tone = 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]';
      Icon = CheckCircle2;
      break;
    case 'Requested':
    case 'Delivered':
    case 'Open':
    case 'Responded':
    case 'Paused':
      tone = 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]';
      Icon = status === 'Requested' ? Clock : status === 'Delivered' ? Sparkles : AlertTriangle;
      break;
    case 'Disputed':
    case 'Suspended':
      tone = 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]';
      Icon = ShieldAlert;
      break;
    case 'Declined':
    case 'Cancelled':
    case 'Expired':
    case 'Dismissed':
      tone = 'bg-[#F2F0EB] text-[#42546B] border-[#E2DFD7]';
      Icon = status === 'Expired' ? Clock : status === 'Cancelled' ? Ban : XCircle;
      break;
    default:
      Icon = Lock;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-xs font-medium whitespace-nowrap shrink-0 ${tone}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
