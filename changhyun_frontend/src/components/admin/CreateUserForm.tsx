'use client';

import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import {
  PASSWORD_MIN_LENGTH,
  ROLES,
  ROLE_HINT,
  ROLE_LABEL,
  fieldErrorsFrom,
  generatePassword,
  toCreateRequest,
  validateNewUser,
  type FieldErrors,
  type NewUserDraft,
} from '@/lib/admin/users';
import { api } from '@/lib/api/client';
import { ApiError, toMessage, unwrap } from '@/lib/api/errors';
import { DEPARTMENT_CODES, type DepartmentCode, type Role } from '@/lib/api/types';

const EMPTY: NewUserDraft = {
  email: '',
  fullName: '',
  password: '',
  role: 'EMPLOYEE',
  department: 'GENERAL',
};

/**
 * Creates a user (POST /admin/users). The password is only ever typed or generated here: it goes to the server
 * once, is not shown again, and the form is cleared on success.
 */
export function CreateUserForm({
  deptName,
  onCreated,
  onCancel,
}: {
  deptName: (code: string) => string;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<NewUserDraft>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof NewUserDraft>(key: K, value: NewUserDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateNewUser(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const created = unwrap(
        await api.POST('/api/v1/admin/users', { body: toCreateRequest(draft) }),
      );
      toast.success(`Created ${created.fullName}. They can log in now.`);
      setDraft(EMPTY);
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setErrors({ email: 'A user with this e-mail already exists.' });
      } else if (
        err instanceof ApiError &&
        err.status === 400 &&
        Object.keys(fieldErrorsFrom(err.details)).length > 0
      ) {
        setErrors(fieldErrorsFrom(err.details));
      } else {
        toast.error(toMessage(err));
      }
    } finally {
      setSaving(false);
    }
  }

  const field = 'space-y-1';
  const hint = 'text-xs text-muted';
  const err = (msg?: string, id?: string) =>
    msg ? (
      <p id={id} className="field-error" role="alert">
        {msg}
      </p>
    ) : null;

  return (
    <form onSubmit={submit} noValidate aria-label="Add a user" className="card space-y-4 p-5">
      <h2 className="text-base font-semibold">Add a user</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <div className={field}>
          <label htmlFor="nu-name" className="text-sm font-medium">
            Full name
          </label>
          <input
            id="nu-name"
            className="input"
            autoComplete="off"
            value={draft.fullName}
            aria-invalid={!!errors.fullName}
            aria-describedby={errors.fullName ? 'nu-name-err' : undefined}
            onChange={(e) => set('fullName', e.target.value)}
          />
          {err(errors.fullName, 'nu-name-err')}
        </div>
        <div className={field}>
          <label htmlFor="nu-email" className="text-sm font-medium">
            E-mail
          </label>
          <input
            id="nu-email"
            type="email"
            className="input"
            autoComplete="off"
            value={draft.email}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'nu-email-err' : undefined}
            onChange={(e) => set('email', e.target.value)}
          />
          {err(errors.email, 'nu-email-err')}
        </div>
        <div className={field}>
          <label htmlFor="nu-role" className="text-sm font-medium">
            Role
          </label>
          <select
            id="nu-role"
            className="input"
            value={draft.role}
            onChange={(e) => set('role', e.target.value as Role)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          <p className={hint}>{ROLE_HINT[draft.role]}</p>
          {err(errors.role)}
        </div>
        <div className={field}>
          <label htmlFor="nu-dept" className="text-sm font-medium">
            Department
          </label>
          <select
            id="nu-dept"
            className="input"
            value={draft.department}
            onChange={(e) => set('department', e.target.value as DepartmentCode)}
          >
            {DEPARTMENT_CODES.map((c) => (
              <option key={c} value={c}>
                {deptName(c)}
              </option>
            ))}
          </select>
          {err(errors.department)}
        </div>
        <div className={`${field} md:col-span-2`}>
          <label htmlFor="nu-password" className="text-sm font-medium">
            Password
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="nu-password"
              type={showPassword ? 'text' : 'password'}
              className="input min-w-[14rem] flex-1"
              autoComplete="new-password"
              spellCheck={false}
              value={draft.password}
              aria-invalid={!!errors.password}
              aria-describedby={
                errors.password ? 'nu-password-err nu-password-hint' : 'nu-password-hint'
              }
              onChange={(e) => set('password', e.target.value)}
            />
            <button
              type="button"
              className="btn"
              onClick={() => setShowPassword((s) => !s)}
              aria-pressed={showPassword}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                set('password', generatePassword());
                setShowPassword(true);
              }}
            >
              Generate
            </button>
          </div>
          <p id="nu-password-hint" className={hint}>
            At least {PASSWORD_MIN_LENGTH} characters. Pass it on safely: it is not shown again.
          </p>
          {err(errors.password, 'nu-password-err')}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Creating…' : 'Create user'}
        </button>
      </div>
    </form>
  );
}
