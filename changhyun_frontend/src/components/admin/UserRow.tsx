'use client';

import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import {
  ROLES,
  ROLE_HINT,
  ROLE_LABEL,
  changesOf,
  draftOf,
  riskOf,
  type UserDraft,
} from '@/lib/admin/users';
import { api } from '@/lib/api/client';
import { toMessage, unwrap } from '@/lib/api/errors';
import { DEPARTMENT_CODES, type DepartmentCode, type Role, type User } from '@/lib/api/types';
import { formatDate } from '@/lib/format';

const ROLE_PILL: Record<Role, string> = {
  ADMIN: 'bg-accent-soft text-accent',
  MANAGER: 'bg-surface-2 text-ink',
  EMPLOYEE: 'bg-surface-2 text-muted',
};

/** One user of the list, with an inline editor. Your own row has no editor: see the note there. */
export function UserRow({
  user,
  isMe,
  deptName,
  onSaved,
}: {
  user: User;
  isMe: boolean;
  deptName: (code: string) => string;
  onSaved: (updated: User) => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<UserDraft>(draftOf(user));
  const [confirm, setConfirm] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const change = changesOf(user, draft);
  // The department the person has today may be one the contract does not list (the backend has OPERATIONS); keep it selectable.
  const departments: string[] = DEPARTMENT_CODES.includes(user.department)
    ? [...DEPARTMENT_CODES]
    : [...DEPARTMENT_CODES, user.department];

  const edit = (patch: Partial<UserDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setConfirm(null); // what was confirmed is no longer what is on screen
  };
  const open = () => {
    setDraft(draftOf(user));
    setConfirm(null);
    setEditing(true);
  };

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    if (!change) return;
    const risk = riskOf(user, change);
    if (risk && confirm !== risk) {
      setConfirm(risk);
      return;
    }
    setSaving(true);
    try {
      const updated = unwrap(
        await api.PATCH('/api/v1/admin/users/{userId}', {
          params: { path: { userId: user.id } },
          body: change,
        }),
      );
      onSaved(updated);
      setEditing(false);
      setConfirm(null);
      toast.success(`Saved ${updated.fullName}`);
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className={`py-4 ${user.active ? '' : 'bg-surface-2/40'}`}>
      <div className="grid gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1fr)_auto_auto] md:items-center">
        <div className="min-w-0">
          <p className={`font-medium ${user.active ? '' : 'text-muted'}`}>
            {user.fullName}
            {isMe && <span className="ml-2 text-xs font-normal text-muted">(you)</span>}
          </p>
          <p className="break-words text-sm text-muted">{user.email}</p>
        </div>
        <span
          className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_PILL[user.role]}`}
        >
          {ROLE_LABEL[user.role]}
        </span>
        <span className="text-sm text-muted">
          {deptName(user.department)} · added {formatDate(user.createdAt)}
        </span>
        <span
          className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-medium ${user.active ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-muted'}`}
        >
          {user.active ? 'Active' : 'Deactivated'}
        </span>
        {isMe ? (
          <span className="text-xs text-muted md:text-right">Not editable here</span>
        ) : (
          <button
            type="button"
            className="btn w-fit md:justify-self-end"
            aria-expanded={editing}
            aria-label={`${editing ? 'Close' : 'Edit'} ${user.fullName}`}
            onClick={() => (editing ? setEditing(false) : open())}
          >
            {editing ? 'Close' : 'Edit'}
          </button>
        )}
      </div>

      {isMe && (
        <p className="mt-1 text-xs text-muted">
          You cannot change your own role or deactivate yourself, so you cannot lock yourself out.
          Ask another admin.
        </p>
      )}

      {editing && !isMe && (
        <form
          onSubmit={save}
          aria-label={`Edit ${user.fullName}`}
          className="mt-4 space-y-4 rounded-xl border border-line bg-surface p-4"
        >
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor={`u-name-${user.id}`} className="text-sm font-medium">
                Full name
              </label>
              <input
                id={`u-name-${user.id}`}
                className="input"
                value={draft.fullName}
                onChange={(e) => edit({ fullName: e.target.value })}
              />
              {!draft.fullName.trim() && <p className="field-error">The name cannot be empty.</p>}
            </div>
            <div className="space-y-1">
              <label htmlFor={`u-role-${user.id}`} className="text-sm font-medium">
                Role
              </label>
              <select
                id={`u-role-${user.id}`}
                className="input"
                value={draft.role}
                onChange={(e) => edit({ role: e.target.value as Role })}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted">{ROLE_HINT[draft.role]}</p>
            </div>
            <div className="space-y-1">
              <label htmlFor={`u-dept-${user.id}`} className="text-sm font-medium">
                Department
              </label>
              <select
                id={`u-dept-${user.id}`}
                className="input"
                value={draft.department}
                onChange={(e) => edit({ department: e.target.value as DepartmentCode })}
              >
                {departments.map((c) => (
                  <option key={c} value={c}>
                    {deptName(c)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.active}
              onChange={(e) => edit({ active: e.target.checked })}
            />
            <span>
              Active{' '}
              <span className="text-muted">
                (untick to deactivate: they are signed out and cannot log in)
              </span>
            </span>
          </label>

          {confirm && (
            <div role="alert" className="rounded-lg border border-warn bg-warn-soft p-3 text-sm">
              <p className="font-medium">Are you sure?</p>
              <p className="mt-0.5">{confirm}</p>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className="btn"
              onClick={() => setEditing(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || !change || !draft.fullName.trim()}
            >
              {saving ? 'Saving…' : confirm ? 'Yes, save it' : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
