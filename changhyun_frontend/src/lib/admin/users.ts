import type {
  CreateUserRequest,
  DepartmentCode,
  Role,
  UpdateUserRequest,
  User,
} from '@/lib/api/types';

/** Values mirror the Role enum in contracts/openapi/core-api.yaml. */
export const ROLES: readonly Role[] = ['ADMIN', 'MANAGER', 'EMPLOYEE'];

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

/** What each role can do (contracts/auth.md), so the person choosing one knows what they are granting. */
export const ROLE_HINT: Record<Role, string> = {
  ADMIN: 'Everything: all departments, users, analytics, audit log',
  MANAGER: 'Reads their department and General, uploads and edits their department’s documents',
  EMPLOYEE: 'Reads their department and General, asks questions',
};

export const PASSWORD_MIN_LENGTH = 10; // CreateUserRequest.password.minLength

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type NewUserDraft = {
  email: string;
  fullName: string;
  password: string;
  role: Role;
  department: DepartmentCode;
};
export type FieldErrors = Partial<Record<keyof NewUserDraft, string>>;

/** The same rules as the server, so most mistakes are caught before sending. The server stays the authority. */
export function validateNewUser(d: NewUserDraft): FieldErrors {
  const errors: FieldErrors = {};
  if (!EMAIL_RE.test(d.email.trim())) errors.email = 'Enter a valid e-mail address.';
  if (!d.fullName.trim()) errors.fullName = 'Enter the full name.';
  if (d.password.length < PASSWORD_MIN_LENGTH)
    errors.password = `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  return errors;
}

export function toCreateRequest(d: NewUserDraft): CreateUserRequest {
  return {
    email: d.email.trim(),
    fullName: d.fullName.trim(),
    password: d.password,
    role: d.role,
    department: d.department,
  };
}

export type UserDraft = {
  fullName: string;
  role: Role;
  department: DepartmentCode;
  active: boolean;
};

export const draftOf = (u: User): UserDraft => ({
  fullName: u.fullName,
  role: u.role,
  department: u.department,
  active: u.active,
});

/** Only what changed, or null when nothing did (so Save can stay disabled and no empty request is sent). */
export function changesOf(user: User, draft: UserDraft): UpdateUserRequest | null {
  const body: UpdateUserRequest = {};
  const name = draft.fullName.trim();
  if (name !== user.fullName) body.fullName = name;
  if (draft.role !== user.role) body.role = draft.role;
  if (draft.department !== user.department) body.department = draft.department;
  if (draft.active !== user.active) body.active = draft.active;
  return Object.keys(body).length ? body : null;
}

/** A change that is worth a second question: it takes access away, or gives admin rights. */
export function riskOf(user: User, change: UpdateUserRequest): string | null {
  if (change.active === false)
    return `${user.fullName} will be signed out and will not be able to log in.`;
  if (change.role === 'ADMIN')
    return `${user.fullName} will become an admin: all departments, users, analytics and the audit log.`;
  if (user.role === 'ADMIN' && change.role) return `${user.fullName} will lose admin rights.`;
  return null;
}

/** The server does not stop an admin from locking themselves out, so the portal does not offer it. */
export const isSelf = (me: Pick<User, 'id'> | null | undefined, user: Pick<User, 'id'>): boolean =>
  !!me && me.id === user.id;

const KNOWN_FIELDS: ReadonlyArray<keyof NewUserDraft> = [
  'email',
  'fullName',
  'password',
  'role',
  'department',
];

/** Field messages from a 400 body ({ details: { password: '...' } }); anything unexpected is ignored. */
export function fieldErrorsFrom(details: unknown): FieldErrors {
  const out: FieldErrors = {};
  if (details && typeof details === 'object') {
    for (const f of KNOWN_FIELDS) {
      const v = (details as Record<string, unknown>)[f];
      if (typeof v === 'string' && v) out[f] = v;
    }
  }
  return out;
}

/** A random password the admin can hand over (16 characters, no look-alike letters). Uses the browser's secure random source. */
export function generatePassword(length = 16): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  // Rejection-free mapping is fine here: 2^32 is large next to 57, so the bias is far below anything that matters.
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}
