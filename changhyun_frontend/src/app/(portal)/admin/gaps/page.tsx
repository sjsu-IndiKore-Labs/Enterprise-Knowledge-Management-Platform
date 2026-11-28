'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { GapStatusSelect } from '@/components/admin/GapStatusSelect';
import { Pager } from '@/components/admin/Pager';
import { RequirePermission } from '@/components/admin/RequirePermission';
import { useToast } from '@/components/ui/Toast';
import { GAP_STATUSES, GAP_STATUS_LABEL, NOTES_MAX_LENGTH, timeAgo } from '@/lib/admin/gaps';
import { api } from '@/lib/api/client';
import { toMessage, unwrap } from '@/lib/api/errors';
import {
  DEPARTMENT_CODES,
  type DepartmentCode,
  type KnowledgeGap,
  type KnowledgeGapStatus,
  type UpdateKnowledgeGapRequest,
} from '@/lib/api/types';
import { titleCase } from '@/lib/format';
import { useAsync, useDepartments } from '@/lib/hooks';

const PAGE_SIZE = 20;

export default function KnowledgeGapsPage() {
  return (
    <RequirePermission permission="ANALYTICS_READ">
      <Gaps />
    </RequirePermission>
  );
}

function Gaps() {
  const toast = useToast();
  const departments = useDepartments();
  const deptName = (code: string) =>
    departments.find((d) => d.code === code)?.name ?? titleCase(code);

  // Most admins come here to work through what is new, so the list starts on "Open".
  const [status, setStatus] = useState<KnowledgeGapStatus | ''>('OPEN');
  const [department, setDepartment] = useState<DepartmentCode | ''>('');
  const [page, setPage] = useState(0);

  const loadList = useCallback(
    async () =>
      unwrap(
        await api.GET('/api/v1/admin/knowledge-gaps', {
          params: {
            query: {
              page,
              size: PAGE_SIZE,
              ...(status ? { status } : {}),
              ...(department ? { department } : {}),
            },
          },
        }),
      ),
    [page, status, department],
  );
  const list = useAsync(loadList);

  // One small query per status so the filter can show how many gaps are in each.
  const loadCounts = useCallback(async () => {
    const count = async (s: KnowledgeGapStatus) =>
      unwrap(
        await api.GET('/api/v1/admin/knowledge-gaps', {
          params: { query: { page: 0, size: 1, status: s, ...(department ? { department } : {}) } },
        }),
      ).totalItems;
    const [open, inProgress, resolved, dismissed] = await Promise.all(GAP_STATUSES.map(count));
    return {
      OPEN: open,
      IN_PROGRESS: inProgress,
      RESOLVED: resolved,
      DISMISSED: dismissed,
    } as Record<KnowledgeGapStatus, number>;
  }, [department]);
  const counts = useAsync(loadCounts);
  const total = counts.data ? Object.values(counts.data).reduce((a, b) => a + b, 0) : undefined;

  // Changes made on this page, shown at once and replaced by what the server answers. A new load clears them.
  const [patched, setPatched] = useState<Record<string, KnowledgeGap>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  useEffect(() => setPatched({}), [list.data]);
  const rows = (list.data?.items ?? []).map((g) => patched[g.id] ?? g);

  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);

  async function save(
    gap: KnowledgeGap,
    change: UpdateKnowledgeGapRequest,
    done: string,
  ): Promise<boolean> {
    setSaving((s) => ({ ...s, [gap.id]: true }));
    if (change.status) setPatched((p) => ({ ...p, [gap.id]: { ...gap, status: change.status! } }));
    try {
      const updated = unwrap(
        await api.PATCH('/api/v1/admin/knowledge-gaps/{gapId}', {
          params: { path: { gapId: gap.id } },
          body: change,
        }),
      );
      setPatched((p) => ({ ...p, [gap.id]: updated }));
      toast.success(done);
      if (change.status) counts.reload();
      return true;
    } catch (err) {
      // Put the row back as the server last had it.
      setPatched((p) => {
        const rest = { ...p };
        delete rest[gap.id];
        return rest;
      });
      toast.error(toMessage(err));
      return false;
    } finally {
      setSaving((s) => ({ ...s, [gap.id]: false }));
    }
  }

  const changeFilter = (next: KnowledgeGapStatus | '') => {
    setStatus(next);
    setPage(0);
  };

  const tabs: { value: KnowledgeGapStatus | ''; label: string; count: number | undefined }[] = [
    ...GAP_STATUSES.map((s) => ({ value: s, label: GAP_STATUS_LABEL[s], count: counts.data?.[s] })),
    { value: '' as const, label: 'All', count: total },
  ];

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Knowledge gaps</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Questions the assistant could not answer, grouped by wording. Add the missing document,
            then mark the gap resolved.
          </p>
        </div>
        <Link href="/documents/upload" className="btn btn-primary">
          Upload a document
        </Link>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div
          role="radiogroup"
          aria-label="Status"
          className="inline-flex flex-wrap rounded-full border border-line bg-surface p-0.5 text-sm"
        >
          {tabs.map((t) => {
            const active = status === t.value;
            return (
              <button
                key={t.label}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => changeFilter(t.value)}
                className={`rounded-full px-3.5 py-1 transition-colors ${active ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-surface-2 hover:text-ink'}`}
              >
                {t.label}
                {t.count !== undefined && (
                  <span className="ml-1.5 tabular-nums opacity-70">{t.count}</span>
                )}
              </button>
            );
          })}
        </div>
        <label htmlFor="gap-dept" className="sr-only">
          Department
        </label>
        <select
          id="gap-dept"
          className="rounded-full border border-line bg-surface py-1.5 pl-3.5 pr-8 text-sm text-ink transition-colors hover:bg-surface-2"
          value={department}
          onChange={(e) => {
            setDepartment(e.target.value as DepartmentCode | '');
            setPage(0);
          }}
        >
          <option value="">All departments</option>
          {DEPARTMENT_CODES.map((c) => (
            <option key={c} value={c}>
              {deptName(c)}
            </option>
          ))}
        </select>
      </div>

      {list.error ? (
        <div role="alert" className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-bad">{toMessage(list.error)}</span>
          <button type="button" className="btn" onClick={list.reload}>
            Retry
          </button>
        </div>
      ) : list.loading && !list.data ? (
        <p role="status" className="p-6 text-sm text-muted">
          Loading knowledge gaps…
        </p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-10 text-center">
          <p className="text-sm font-medium">
            {status === 'OPEN' && !department
              ? 'No open gaps. Every question so far found an answer.'
              : 'No gaps match these filters.'}
          </p>
          {status !== '' && (
            <button type="button" className="btn mt-4" onClick={() => changeFilter('')}>
              Show all statuses
            </button>
          )}
        </div>
      ) : (
        <ul
          className={`divide-line/70 divide-y transition-opacity ${list.loading ? 'opacity-60' : ''}`}
        >
          {rows.map((gap) => {
            const isEditing = editing?.id === gap.id;
            const busy = saving[gap.id] === true;
            return (
              <li
                key={gap.id}
                className="grid gap-x-4 gap-y-3 py-4 md:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div className="min-w-0">
                  <p className="font-medium">{gap.sampleQuery}</p>
                  <p className="mt-1 text-sm text-muted">
                    {deptName(gap.department)} · asked {gap.occurrences}{' '}
                    {gap.occurrences === 1 ? 'time' : 'times'} · last{' '}
                    <time dateTime={gap.lastSeenAt}>{timeAgo(gap.lastSeenAt)}</time>
                  </p>
                  {gap.notes && !isEditing && (
                    <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-surface-2 px-3 py-2 text-sm">
                      {gap.notes}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-start gap-2 md:justify-end">
                  <button
                    type="button"
                    className="btn"
                    aria-expanded={isEditing}
                    disabled={busy}
                    onClick={() =>
                      setEditing(isEditing ? null : { id: gap.id, text: gap.notes ?? '' })
                    }
                  >
                    {gap.notes ? 'Edit note' : 'Add note'}
                  </button>
                  <GapStatusSelect
                    value={gap.status}
                    label={`Status of: ${gap.sampleQuery}`}
                    disabled={busy}
                    onChange={(next) =>
                      void save(
                        gap,
                        { status: next },
                        `Marked as ${GAP_STATUS_LABEL[next].toLowerCase()}`,
                      )
                    }
                  />
                </div>
                {isEditing && editing && (
                  <form
                    className="space-y-2 md:col-span-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (await save(gap, { notes: editing.text }, 'Note saved')) setEditing(null);
                    }}
                  >
                    <label htmlFor={`note-${gap.id}`} className="sr-only">
                      Note for: {gap.sampleQuery}
                    </label>
                    <textarea
                      id={`note-${gap.id}`}
                      autoFocus
                      rows={3}
                      maxLength={NOTES_MAX_LENGTH}
                      className="input"
                      placeholder="What is missing, who is on it, where the answer will live…"
                      value={editing.text}
                      onChange={(e) => setEditing({ id: gap.id, text: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditing(null);
                      }}
                    />
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs tabular-nums text-muted">
                        {editing.text.length} / {NOTES_MAX_LENGTH}
                      </span>
                      <div className="flex gap-2">
                        <button type="button" className="btn" onClick={() => setEditing(null)}>
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={busy || editing.text === (gap.notes ?? '')}
                        >
                          {busy ? 'Saving…' : 'Save note'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {list.data && (
        <Pager
          page={page}
          size={PAGE_SIZE}
          totalItems={list.data.totalItems}
          totalPages={list.data.totalPages}
          onPage={setPage}
        />
      )}
    </section>
  );
}
