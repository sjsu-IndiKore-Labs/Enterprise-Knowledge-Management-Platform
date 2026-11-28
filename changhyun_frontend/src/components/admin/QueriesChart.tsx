'use client';

import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount, longDay, shortDay } from '@/lib/admin/analytics';
import type { TimeSeriesPoint } from '@/lib/api/types';

const SERIES = [
  { key: 'queries', name: 'Questions', color: 'var(--chart-1)' },
  { key: 'unanswered', name: 'Not answered', color: 'var(--chart-2)' },
] as const;

type View = 'chart' | 'table';

interface TooltipEntry {
  dataKey?: string | number;
  value?: number | string;
}

/** One readout for the hovered (or keyboard-focused) day: every series at that x, value first, name second. */
function DayTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: readonly TooltipEntry[];
  label?: string | number;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-pop">
      <div className="mb-1 text-xs text-muted">{longDay(String(label))}</div>
      {SERIES.map((s) => {
        const entry = payload.find((p) => p.dataKey === s.key);
        if (!entry) return null;
        return (
          <div key={s.key} className="flex items-center gap-2">
            <span
              aria-hidden
              className="inline-block h-0.5 w-3 rounded-full"
              style={{ background: s.color }}
            />
            <span className="font-semibold tabular-nums">{formatCount(Number(entry.value))}</span>
            <span className="text-muted">{s.name}</span>
          </div>
        );
      })}
    </div>
  );
}

export function QueriesChart({ points, loading }: { points: TimeSeriesPoint[]; loading: boolean }) {
  const [view, setView] = useState<View>('chart');
  const [width, setWidth] = useState(0);

  const totals = useMemo(() => {
    const total = points.reduce((n, p) => n + p.queries, 0);
    const unanswered = points.reduce((n, p) => n + p.unanswered, 0);
    const peak = points.reduce<TimeSeriesPoint | undefined>(
      (best, p) => (!best || p.queries > best.queries ? p : best),
      undefined,
    );
    return { total, unanswered, peak };
  }, [points]);

  const summary = totals.total
    ? `Questions per day, ${formatCount(totals.total)} in total, ${formatCount(totals.unanswered)} not answered. Busiest day ${longDay(totals.peak?.date ?? '')} with ${formatCount(totals.peak?.queries ?? 0)}.`
    : 'No questions in this period.';

  // Direct labels at the line ends need room on the right; on a narrow chart the legend and tooltip carry identity.
  const endLabels = width >= 520;
  const lastIndex = points.length - 1;

  return (
    <section aria-labelledby="chart-queries" className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="chart-queries" className="text-base font-semibold">
            Questions over time
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Per day, UTC. Not answered = no good source found.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ul className="flex items-center gap-4 text-sm" aria-label="Legend">
            {SERIES.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5 whitespace-nowrap text-muted">
                <span
                  aria-hidden
                  className="inline-block h-0.5 w-4 rounded-full"
                  style={{ background: s.color }}
                />
                {s.name}
              </li>
            ))}
          </ul>
          <div
            role="group"
            aria-label="View"
            className="inline-flex rounded-md border border-line p-0.5 text-xs"
          >
            {(['chart', 'table'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`rounded px-2.5 py-1 capitalize ${view === v ? 'bg-surface-2 font-medium text-ink' : 'text-muted hover:text-ink'}`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={`mt-4 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
        {totals.total === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-line text-sm text-muted">
            No questions were asked in this period.
          </div>
        ) : view === 'chart' ? (
          <div role="img" aria-label={summary} className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
              <LineChart
                data={points}
                margin={{ top: 8, right: endLabels ? 96 : 12, bottom: 0, left: 0 }}
              >
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis
                  dataKey="date"
                  tickFormatter={shortDay}
                  tick={{ fill: 'var(--muted)', fontSize: 12 }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--line)' }}
                  minTickGap={28}
                  interval="preserveStartEnd"
                />
                <YAxis
                  allowDecimals={false}
                  width={40}
                  tick={{ fill: 'var(--muted)', fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => formatCount(v)}
                />
                <Tooltip
                  content={<DayTooltip />}
                  cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }}
                  isAnimationActive={false}
                />
                {SERIES.map((s) => (
                  <Line
                    key={s.key}
                    dataKey={s.key}
                    name={s.name}
                    type="monotone"
                    stroke={s.color}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    dot={false}
                    activeDot={{ r: 5, fill: s.color, stroke: 'var(--surface)', strokeWidth: 2 }}
                    isAnimationActive={false}
                    label={
                      endLabels
                        ? (props: { x?: string | number; y?: string | number; index?: number }) =>
                            props.index === lastIndex ? (
                              <text
                                key={s.key}
                                x={Number(props.x ?? 0) + 10}
                                y={Number(props.y ?? 0) + 4}
                                fill="var(--ink)"
                                fontSize={12}
                              >
                                {s.name}
                              </text>
                            ) : (
                              <g key={`${s.key}-${props.index}`} />
                            )
                        : false
                    }
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="max-h-64 overflow-auto rounded-lg border border-line">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{summary}</caption>
              <thead className="sticky top-0 bg-surface text-[11px] uppercase tracking-wider text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Day
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Questions
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Not answered
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...points].reverse().map((p) => (
                  <tr key={p.date} className="border-line/60 border-b last:border-0">
                    <th scope="row" className="px-3 py-1.5 font-normal text-muted">
                      {longDay(p.date)}
                    </th>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {formatCount(p.queries)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {formatCount(p.unanswered)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
