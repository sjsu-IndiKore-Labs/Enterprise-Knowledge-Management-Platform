'use client';

import { useCallback, useEffect, useState } from 'react';
import { CreateUserForm } from '@/components/admin/CreateUserForm';
import { Pager } from '@/components/admin/Pager';
import { RequirePermission } from '@/components/admin/RequirePermission';
import { UserRow } from '@/components/admin/UserRow';
import { isSelf } from '@/lib/admin/users';
import { api } from '@/lib/api/client';
import { toMessage, unwrap } from '@/lib/api/errors';
import type { User } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/AuthContext';
import { titleCase } from '@/lib/format';
import { useAsync, useDepartments } from '@/lib/hooks';

const PAGE_SIZE = 25;

export default function UsersPage() {
  return (
    <RequirePermission permission="USER_ADMIN">
      <Users />
    </RequirePermission>
  );
}

function Users() {
  const { user: me } = useAuth();
  const departments = useDepartments();
  const deptName = (code: string) =>
    departments.find((d) => d.code === code)?.name ?? titleCase(code);

  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);
  const load = useCallback(
    async () =>
      unwrap(
        await api.GET('/api/v1/admin/users', { params: { query: { page, size: PAGE_SIZE } } }),
      ),
    [page],
  );
  const { data, error, loading, reload } = useAsync(load);

  // A saved row is shown as the server answered; a new load clears these.
  const [saved, setSaved] = useState<Record<string, User>>({});
  useEffect(() => setSaved({}), [data]);
  const rows = (data?.items ?? []).map((u) => saved[u.id] ?? u);
  const activeCount = rows.filter((u) => u.active).length;

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Users</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Who can sign in, and what they can see. A role or department change applies the next
            time the person signs in; a deactivated person can no longer log in.
          </p>
        </div>
        {!adding && (
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            Add user
          </button>
        )}
      </header>

      {adding && (
        <CreateUserForm
          deptName={deptName}
          onCancel={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            // New people are added at the end of the list; show the page they landed on.
            const total = data?.totalItems ?? 0;
            const lastPage = Math.floor(total / PAGE_SIZE);
            if (lastPage !== page) setPage(lastPage);
            else reload();
          }}
        />
      )}

      {error ? (
        <div role="alert" className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-bad">{toMessage(error)}</span>
          <button type="button" className="btn" onClick={reload}>
            Retry
          </button>
        </div>
      ) : loading && !data ? (
        <p role="status" className="p-6 text-sm text-muted">
          Loading users…
        </p>
      ) : (
        data && (
          <>
            <p className="text-sm text-muted" aria-live="polite">
              {data.totalItems} {data.totalItems === 1 ? 'user' : 'users'}
              {rows.length > 0 && ` · ${activeCount} of ${rows.length} on this page active`}
            </p>
            <ul
              className={`divide-line/70 divide-y transition-opacity ${loading ? 'opacity-60' : ''}`}
            >
              {rows.map((u) => (
                <UserRow
                  key={u.id}
                  user={u}
                  isMe={isSelf(me, u)}
                  deptName={deptName}
                  onSaved={(updated) => setSaved((s) => ({ ...s, [updated.id]: updated }))}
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
