'use client';

import { RANGE_OPTIONS, type RangeDays } from '@/lib/admin/analytics';

/** Date-range presets as one segmented control. It sits in a single row above everything it scopes. */
export function RangeSelect({
  value,
  onChange,
}: {
  value: RangeDays;
  onChange: (days: RangeDays) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Date range"
      className="inline-flex rounded-full border border-line bg-surface p-0.5 text-sm"
    >
      {RANGE_OPTIONS.map((o) => {
        const active = o.days === value;
        return (
          <button
            key={o.days}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.days)}
            className={`rounded-full px-3.5 py-1 transition-colors ${active ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-surface-2 hover:text-ink'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
