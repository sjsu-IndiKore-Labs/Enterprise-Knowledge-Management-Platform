'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { QueriesChart } from '@/components/admin/QueriesChart';
import { RangeSelect } from '@/components/admin/RangeSelect';
import { RankedBars } from '@/components/admin/RankedBars';
import { RequirePermission } from '@/components/admin/RequirePermission';
import { StatTile } from '@/components/admin/StatTile';
import {
  DEFAULT_RANGE,
  fillDays,
  formatCount,
  formatLatency,
  formatPercent,
  rangeFor,
  rankDepartments,
  shortDay,
  type RangeDays,
} from '@/lib/admin/analytics';
import { api } from '@/lib/api/client';
import { toMessage, unwrap } from '@/lib/api/errors';
import { useAsync, useDepartments } from '@/lib/hooks';
import { titleCase } from '@/lib/format';

export default function AdminDashboardPage() {
  return (
    <RequirePermission permission="ANALYTICS_READ">
      <Dashboard />
    </RequirePermission>
  );
}

function Dashboard() {
  const departments = useDepartments();
  const deptName = (code: string) =>
    departments.find((d) => d.code === code)?.name ?? titleCase(code);

  const [days, setDays] = useState<RangeDays>(DEFAULT_RANGE);
  // The window is fixed until the viewer changes the range or presses Refresh, so every card shows the same slice.
  const [stamp, setStamp] = useState(() => Date.now());
  const win = useMemo(() => rangeFor(days, new Date(stamp)), [days, stamp]);
  const query = useMemo(() => ({ from: win.from, to: win.to }), [win]);

  const summary = useAsync(
    useCallback(
      async () => unwrap(await api.GET('/api/v1/admin/analytics/summary', { params: { query } })),
      [query],
    ),
  );
  const series = useAsync(
    useCallback(
      async () =>
        unwrap(await api.GET('/api/v1/admin/analytics/queries-over-time', { params: { query } })),
      [query],
    ),
  );
  const topQueries = useAsync(
    useCallback(
      async () =>
        unwrap(
          await api.GET('/api/v1/admin/analytics/top-queries', {
            params: { query: { ...query, limit: 8 } },
          }),
        ),
      [query],
    ),
  );
  const topDocuments = useAsync(
    useCallback(
      async () =>
        unwrap(
          await api.GET('/api/v1/admin/analytics/top-documents', {
            params: { query: { ...query, limit: 8 } },
          }),
        ),
      [query],
    ),
  );

  const points = useMemo(() => fillDays(series.data ?? [], win.from, win.to), [series.data, win]);
  const s = summary.data;
  // With no questions the API reports 0% answered and 0 ms; showing those as results would read as "nothing worked".
  const noQuestions = s?.totalQueries === 0;
  const refresh = () => setStamp(Date.now());
  const busy = summary.loading || series.loading || topQueries.loading || topDocuments.loading;

  return (
    <section className="space-y-6">
      <header className="pt-2">
        <h1 className="text-4xl font-bold tracking-tight">Dashboard</h1>
        <p className="mt-2 text-sm text-muted">
          How people use the assistant, and what it could not answer.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <RangeSelect value={days} onChange={setDays} />
        <span className="text-sm text-muted">
          {shortDay(win.from.slice(0, 10))} – {shortDay(win.to.slice(0, 10))} (UTC days)
        </span>
        <button type="button" className="btn ml-auto" onClick={refresh} disabled={busy}>
          {busy ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {summary.error ? (
        <ErrorCard error={summary.error} onRetry={summary.reload} />
      ) : (
        <div
          role="group"
          aria-label="Key numbers"
          className={`grid grid-cols-2 gap-3 transition-opacity lg:grid-cols-4 ${summary.loading && s ? 'opacity-60' : ''}`}
        >
          <StatTile label="Questions asked" value={s ? formatCount(s.totalQueries) : '–'} />
          <StatTile
            label="Answered"
            value={s && !noQuestions ? formatPercent(s.answeredRate) : '–'}
            hint={s ? (noQuestions ? 'No questions yet' : 'Found a good source') : undefined}
          />
          <StatTile
            label="Response time"
            value={s && !noQuestions ? formatLatency(s.avgLatencyMs) : '–'}
            hint={
              s?.p95LatencyMs && !noQuestions
                ? `${formatLatency(s.p95LatencyMs)} for the slowest 5%`
                : undefined
            }
          />
          <StatTile label="Active users" value={s ? formatCount(s.activeUsers) : '–'} />
          <StatTile
            label="Documents indexed"
            value={
              s ? `${formatCount(s.indexedDocuments)} / ${formatCount(s.totalDocuments)}` : '–'
            }
            hint={s ? 'Ready to be searched' : undefined}
          />
          <StatTile
            label="Failed documents"
            value={s ? formatCount(s.failedDocuments ?? 0) : '–'}
            hint={s ? ((s.failedDocuments ?? 0) > 0 ? 'Need a new upload' : 'None') : undefined}
            tone={s && (s.failedDocuments ?? 0) > 0 ? 'attention' : 'normal'}
          />
          <StatTile
            label="Open knowledge gaps"
            href="/admin/gaps"
            value={s ? formatCount(s.openKnowledgeGaps) : '–'}
            hint={s ? 'Questions without an answer' : undefined}
            tone={s && s.openKnowledgeGaps > 0 ? 'attention' : 'normal'}
          />
          <StatTile
            label="Helpful answers"
            value={s ? formatPercent(s.positiveFeedbackRate) : '–'}
            hint={
              s
                ? s.positiveFeedbackRate === null
                  ? 'No feedback yet'
                  : 'Thumbs up of all ratings'
                : undefined
            }
          />
        </div>
      )}

      {series.error ? (
        <ErrorCard error={series.error} onRetry={series.reload} />
      ) : (
        <QueriesChart points={points} loading={series.loading} />
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Questions by department"
          subtitle="Which part of the company asks the most."
          error={summary.error}
          onRetry={summary.reload}
          loading={summary.loading && !s}
        >
          {s &&
            (rankDepartments(s.queriesByDepartment).length === 0 ? (
              <Empty>No questions in this period.</Empty>
            ) : (
              <RankedBars
                unit="questions"
                items={rankDepartments(s.queriesByDepartment).map((d) => ({
                  key: d.department,
                  label: deptName(d.department),
                  name: deptName(d.department),
                  value: d.count,
                  share: d.share,
                }))}
              />
            ))}
        </Card>

        <Card
          title="Most cited documents"
          subtitle="Sources the assistant relied on the most."
          error={topDocuments.error}
          onRetry={topDocuments.reload}
          loading={topDocuments.loading && !topDocuments.data}
        >
          {topDocuments.data &&
            (topDocuments.data.length === 0 ? (
              <Empty>No document was cited in this period.</Empty>
            ) : (
              <RankedBars
                unit="citations"
                items={topDocuments.data.map((d) => ({
                  key: d.documentId,
                  name: d.title,
                  label: (
                    <Link
                      href={`/documents/${d.documentId}`}
                      className="hover:text-accent hover:underline"
                    >
                      {d.title}
                    </Link>
                  ),
                  hint: deptName(d.department),
                  value: d.citationCount,
                }))}
              />
            ))}
        </Card>
      </div>

      <Card
        title="Top questions"
        subtitle="Normalized to lower case. A low answered share often points to a missing document."
        error={topQueries.error}
        onRetry={topQueries.reload}
        loading={topQueries.loading && !topQueries.data}
      >
        {topQueries.data &&
          (topQueries.data.length === 0 ? (
            <Empty>No questions in this period.</Empty>
          ) : (
            <div>
              <table className="w-full text-left text-sm">
                <thead className="text-[11px] uppercase tracking-wider text-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-2 py-2 font-semibold sm:px-3">
                      Question
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold sm:px-3">
                      Asked
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold sm:px-3">
                      Answered
                    </th>
                  </tr>
                </thead>
                <tbody className={topQueries.loading ? 'opacity-60' : ''}>
                  {topQueries.data.map((row) => (
                    <tr
                      key={row.query}
                      className="border-line/60 border-b last:border-0 hover:bg-surface-2"
                    >
                      <td className="px-2 py-2.5 sm:px-3">{row.query}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums sm:px-3">
                        {formatCount(row.count)}
                      </td>
                      <td
                        className={`px-2 py-2.5 text-right tabular-nums sm:px-3 ${row.answeredRate < 0.5 ? 'font-medium text-bad' : 'text-muted'}`}
                      >
                        {formatPercent(row.answeredRate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </Card>
    </section>
  );
}

function Card({
  title,
  subtitle,
  error,
  onRetry,
  loading,
  children,
}: {
  title: string;
  subtitle: string;
  error: unknown;
  onRetry: () => void;
  loading: boolean;
  children: ReactNode;
}) {
  return (
    <section className="card p-5" aria-label={title}>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mb-4 mt-0.5 text-sm text-muted">{subtitle}</p>
      {error ? (
        <ErrorCard error={error} onRetry={onRetry} />
      ) : loading ? (
        <p role="status" className="py-6 text-sm text-muted">
          Loading…
        </p>
      ) : (
        children
      )}
    </section>
  );
}

function ErrorCard({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="card flex items-center justify-between gap-3 p-4 text-sm">
      <span className="text-bad">{toMessage(error)}</span>
      <button type="button" className="btn" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">
      {children}
    </div>
  );
}
