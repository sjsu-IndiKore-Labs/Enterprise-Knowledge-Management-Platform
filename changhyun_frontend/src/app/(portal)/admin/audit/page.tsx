'use client';

import { useCallback, useMemo, useState } from 'react';
import { Pager } from '@/components/admin/Pager';
import { RangeSelect } from '@/components/admin/RangeSelect';
import { RequirePermission } from '@/components/admin/RequirePermission';
import {
  AUDIT_ACTIONS,
  humanize,
  isSecurityEvent,
  prettyMetadata,
  resourceLabel,
  summaryText,
} from '@/lib/admin/audit';
import { DEFAULT_RANGE, rangeFor, shortDay, type RangeDays } from '@/lib/admin/analytics';
import { api } from '@/lib/api/client';
import { toMessage, unwrap } from '@/lib/api/errors';
import type { AuditAction, AuditLog } from '@/lib/api/types';
import { formatDateTime, titleCase } from '@/lib/format';
import { useAsync } from '@/lib/hooks';

const PAGE_SIZE = 25;

export default function AuditLogPage() {
  return (
    <RequirePermission permission="ANALYTICS_READ">
      <Audit />
    </RequirePermission>
  );
}

function Audit() {
  const [days, setDays] = useState<RangeDays>(DEFAULT_RANGE);
  // The window stays fixed until the range changes or Refresh is pressed, so paging through it is stable.
  const [stamp, setStamp] = useState(() => Date.now());
  const [action, setAction] = useState<AuditAction | ''>('');
  const [who, setWho] = useState<{ id: string; label: string } | null>(null);
  const [page, setPage] = useState(0);

  const win = useMemo(() => rangeFor(days, new Date(stamp)), [days, stamp]);
  const load = useCallback(
    async () =>
      unwrap(
        await api.GET('/api/v1/admin/audit-logs', {
          params: {
            query: {
              page,
              size: PAGE_SIZE,
              from: win.from,
              to: win.to,
              ...(action ? { action } : {}),
              ...(who ? { userId: who.id } : {}),
            },
          },
        }),
      ),
    [page, win, action, who],
  );
  const { data, error, loading, reload } = useAsync(load);

  const filtersActive = action !== '' || who !== null;
  const reset = () => {
    setAction('');
    setWho(null);
    setPage(0);
  };

  return (
    <section className="space-y-6">
      <header className="pt-2">
        <h1 className="text-4xl font-bold tracking-tight">Audit log</h1>
        <p className="mt-2 text-sm text-muted">
          Who did what, newest first. This list is read only.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <RangeSelect
          value={days}
          onChange={(d) => {
            setDays(d);
            setPage(0);
          }}
        />
        <label htmlFor="audit-action" className="sr-only">
          Action
        </label>
        <select
          id="audit-action"
          className="rounded-full border border-line bg-surface py-1.5 pl-3.5 pr-8 text-sm text-ink transition-colors hover:bg-surface-2"
          value={action}
          onChange={(e) => {
            setAction(e.target.value as AuditAction | '');
            setPage(0);
          }}
        >
          <option value="">All actions</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {humanize(a)}
            </option>
          ))}
        </select>
        {who && (
          <button
            type="button"
            aria-label={`Remove the filter for ${who.label}`}
            onClick={() => {
              setWho(null);
              setPage(0);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1.5 text-sm text-accent hover:opacity-80"
          >
            User: {who.label} <span aria-hidden>×</span>
          </button>
        )}
        {filtersActive && (
          <button type="button" onClick={reset} className="px-2 text-sm text-muted hover:text-ink">
            Clear filters
          </button>
        )}
        <span className="text-sm text-muted">
          {shortDay(win.from.slice(0, 10))} – {shortDay(win.to.slice(0, 10))} (UTC days)
        </span>
        <button
          type="button"
          className="btn ml-auto"
          disabled={loading}
          onClick={() => {
            setStamp(Date.now());
            setPage(0);
          }}
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {error ? (
        <div role="alert" className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-bad">{toMessage(error)}</span>
          <button type="button" className="btn" onClick={reload}>
            Retry
          </button>
        </div>
      ) : loading && !data ? (
        <p role="status" className="p-6 text-sm text-muted">
          Loading the audit log…
        </p>
      ) : data && data.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-10 text-center">
          <p className="text-sm font-medium">
            {filtersActive ? 'No events match these filters.' : 'No events in this period.'}
          </p>
          {filtersActive && (
            <button type="button" className="btn mt-4" onClick={reset}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        data && (
          <>
            <p className="text-sm text-muted" aria-live="polite">
              {data.totalItems.toLocaleString('en-US')} {data.totalItems === 1 ? 'event' : 'events'}
            </p>
            <ul
              className={`divide-line/70 divide-y transition-opacity ${loading ? 'opacity-60' : ''}`}
            >
              {data.items.map((log) => (
                <LogRow
                  key={log.id}
                  log={log}
                  onlyThisUser={() => {
                    if (!log.actorUserId) return;
                    setWho({ id: log.actorUserId, label: log.actorEmail ?? log.actorUserId });
                    setPage(0);
                  }}
                />
              ))}
            </ul>
          </>
        )
      )}

      {data && (
        <Pager
          page={page}
          size={PAGE_SIZE}
          totalItems={data.totalItems}
          totalPages={data.totalPages}
          onPage={setPage}
        />
      )}
    </section>
  );
}

function LogRow({ log, onlyThisUser }: { log: AuditLog; onlyThisUser: () => void }) {
  const security = isSecurityEvent(log.action);
  const resource = resourceLabel(log);
  const details = prettyMetadata(log.metadata);
  const summary = summaryText(log);
  // A failed login has no signed-in user; the e-mail that was typed is in the metadata.
  const attempted = typeof log.metadata?.email === 'string' ? log.metadata.email : null;

  return (
    <li className="grid gap-x-4 gap-y-1.5 py-3.5 text-sm md:grid-cols-[10.5rem_minmax(0,1fr)_minmax(0,1fr)]">
      <time dateTime={log.occurredAt} title={`${log.occurredAt} (UTC)`} className="text-muted">
        {formatDateTime(log.occurredAt)}
      </time>

      <div className="min-w-0">
        <span className="font-medium">{humanize(log.action)}</span>
        {security && (
          <span className="ml-2 rounded-full bg-bad-soft px-2 py-0.5 text-xs font-medium text-bad">
            Security
          </span>
        )}
        {resource && <div className="mt-0.5 break-words text-muted">{resource}</div>}
        {summary && <div className="mt-0.5 break-words">{summary}</div>}
      </div>

      <div className="min-w-0">
        {log.actorUserId ? (
          <>
            <div className="break-words">
              {log.actorEmail ?? log.actorUserId}{' '}
              <button
                type="button"
                onClick={onlyThisUser}
                aria-label={`Show only events by ${log.actorEmail ?? log.actorUserId}`}
                className="ml-1 text-xs text-accent hover:underline"
              >
                Only this user
              </button>
            </div>
            <div className="text-muted">
              {[
                log.actorRole && titleCase(log.actorRole),
                log.actorDepartment && titleCase(log.actorDepartment),
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </>
        ) : (
          <>
            <div>Not signed in</div>
            {attempted && <div className="break-words text-muted">Tried {attempted}</div>}
          </>
        )}
        {log.ipAddress && <div className="text-muted">From {log.ipAddress}</div>}
      </div>

      <details className="md:col-span-3">
        <summary className="w-fit cursor-pointer text-xs text-muted hover:text-ink">
          Details
        </summary>
        <div className="mt-2 space-y-2">
          <p className="text-xs text-muted">
            Event {log.id} · {log.occurredAt} (UTC)
            {log.resourceId ? ` · resource ${log.resourceId}` : ''}
          </p>
          {details && (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-2 p-3 text-xs">
              {details}
            </pre>
          )}
        </div>
      </details>
    </li>
  );
}
