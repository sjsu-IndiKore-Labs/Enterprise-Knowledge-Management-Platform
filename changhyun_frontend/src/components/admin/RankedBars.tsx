import type { ReactNode } from 'react';

export interface RankedItem {
  key: string;
  label: ReactNode;
  /** Plain-text name for the tooltip and screen readers. */
  name: string;
  value: number;
  /** Small text after the label (for example a department). */
  hint?: ReactNode;
  /** Share of the total, 0..1, shown next to the value when given. */
  share?: number;
}

/**
 * Ranked horizontal bars: one baseline, one colour (the label already names each category, so a
 * colour per bar would add nothing). Thin bars with a rounded data end, the value at the tip, so
 * every number is readable without hovering.
 */
export function RankedBars({ items, unit }: { items: RankedItem[]; unit: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const pct = (item.value / max) * 100;
        const title = `${item.name}: ${item.value.toLocaleString('en-US')} ${unit}${item.share !== undefined ? ` (${Math.round(item.share * 100)}%)` : ''}`;
        return (
          <li
            key={item.key}
            title={title}
            className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5"
          >
            <div className="min-w-0 break-words text-sm">
              {item.label}
              {item.hint !== undefined && (
                <span className="ml-2 text-xs text-muted">{item.hint}</span>
              )}
            </div>
            <div className="text-right text-sm font-medium tabular-nums">
              {item.value.toLocaleString('en-US')}
              {item.share !== undefined && (
                <span className="ml-1.5 font-normal text-muted">
                  {Math.round(item.share * 100)}%
                </span>
              )}
            </div>
            <div className="col-span-2 h-2 rounded-r-[4px]">
              <div
                role="presentation"
                className="h-2 rounded-r-[4px] bg-[var(--chart-1)] transition-opacity group-hover:opacity-75"
                style={{ width: `${Math.max(pct, 1.5)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
