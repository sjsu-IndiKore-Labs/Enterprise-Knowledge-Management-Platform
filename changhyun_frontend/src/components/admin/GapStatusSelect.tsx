'use client';

import { GAP_STATUSES, GAP_STATUS_CLASS, GAP_STATUS_LABEL } from '@/lib/admin/gaps';
import type { KnowledgeGapStatus } from '@/lib/api/types';

/** The status of one gap as a coloured pill that is also the control to change it. */
export function GapStatusSelect({
  value,
  label,
  disabled,
  onChange,
}: {
  value: KnowledgeGapStatus;
  /** Accessible name, for example the question the gap is about. */
  label: string;
  disabled?: boolean;
  onChange: (next: KnowledgeGapStatus) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as KnowledgeGapStatus)}
      className={`cursor-pointer rounded-full border-0 py-1 pl-3 pr-7 text-sm font-medium transition-opacity hover:opacity-80 disabled:cursor-wait disabled:opacity-60 ${GAP_STATUS_CLASS[value]}`}
    >
      {GAP_STATUSES.map((s) => (
        <option key={s} value={s}>
          {GAP_STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  );
}
