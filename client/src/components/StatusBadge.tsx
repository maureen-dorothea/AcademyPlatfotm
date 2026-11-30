import { CheckCircle2, AlertTriangle, XCircle, Clock, ShieldAlert } from 'lucide-react';

interface StatusBadgeProps {
  status: string;
  label?: string;
}

const GREEN_SET = new Set([
  'ACTIVE',
  'PRESENT',
  'PASS',
  'COMPETENT',
  'OPTIMAL',
  'EFFECTIVE',
  'APPROVED',
  'VERIFIED',
  'COMPLETED',
  'CONFIRMED',
  'OK',
]);

const MAROON_SET = new Set([
  'REMEDIAL',
  'NOT_COMPETENT',
  'INEFFECTIVE',
  'EXPIRED',
  'H-30',
  'OFFBOARDING_ALERT',
  'ABSENT',
  'BREACHED',
  'CANCELLED',
  'RESIGNED',
  'UNSIGNED',
]);

const AMBER_SET = new Set([
  'PENDING',
  'H-60',
  'H-90',
  'RESCHEDULED',
  'IN_PROGRESS',
  'FAIR',
  'SWAPPED_OUT',
  'TRANSFERRED',
  'REGISTERED',
  'PLANNED',
]);

export function StatusBadge({ status, label }: StatusBadgeProps) {
  const key = (status || '').toUpperCase();
  const display = label || status;

  if (GREEN_SET.has(key)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#2E6F40] bg-[#FFFFFF] px-2 py-0.5 text-xs font-medium text-[#2E6F40] tabular-nums">
        <CheckCircle2 size={14} strokeWidth={1.5} aria-hidden="true" />
        <span>{display}</span>
      </span>
    );
  }

  if (MAROON_SET.has(key)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#7A1C24] bg-[#FFFFFF] px-2 py-0.5 text-xs font-medium text-[#7A1C24] tabular-nums">
        {key === 'OFFBOARDING_ALERT' ? (
          <ShieldAlert size={14} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <XCircle size={14} strokeWidth={1.5} aria-hidden="true" />
        )}
        <span>{display}</span>
      </span>
    );
  }

  if (AMBER_SET.has(key)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#B45309] bg-[#FFFFFF] px-2 py-0.5 text-xs font-medium text-[#B45309] tabular-nums">
        {key === 'PENDING' || key === 'IN_PROGRESS' ? (
          <Clock size={14} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />
        )}
        <span>{display}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#334155] tabular-nums">
      <span>{display}</span>
    </span>
  );
}
