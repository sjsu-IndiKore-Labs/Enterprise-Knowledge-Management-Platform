import { describe, expect, it } from 'vitest';
import type { User } from '@/lib/api/types';
import {
  ROLES,
  changesOf,
  draftOf,
  fieldErrorsFrom,
  generatePassword,
  isSelf,
  riskOf,
  toCreateRequest,
  validateNewUser,
} from './users';

const user: User = {
  id: '11111111-1111-4111-8111-000000000003',
  email: 'hannah.hr@helios.example.com',
  fullName: 'Hannah Reyes',
  role: 'EMPLOYEE',
  department: 'HR',
  active: true,
  createdAt: '2026-10-01T09:00:00Z',
};
const draft = {
  email: 'a@b.co',
  fullName: 'Ann',
  password: 'long-enough-1',
  role: 'EMPLOYEE' as const,
  department: 'HR' as const,
};

describe('validateNewUser', () => {
  it('accepts a complete draft', () => {
    expect(validateNewUser(draft)).toEqual({});
  });
  it('reports each problem on its own field, with the same limit as the contract', () => {
    const errors = validateNewUser({
      ...draft,
      email: 'nope',
      fullName: '   ',
      password: '123456789',
    });
    expect(Object.keys(errors).sort()).toEqual(['email', 'fullName', 'password']);
    expect(validateNewUser({ ...draft, password: '1234567890' }).password).toBeUndefined();
  });
  it('trims the e-mail and name it sends, but never the password', () => {
    expect(
      toCreateRequest({
        ...draft,
        email: ' a@b.co ',
        fullName: ' Ann ',
        password: ' pw with spaces ',
      }),
    ).toEqual({
      email: 'a@b.co',
      fullName: 'Ann',
      password: ' pw with spaces ',
      role: 'EMPLOYEE',
      department: 'HR',
    });
  });
});

describe('changesOf', () => {
  it('is null when nothing changed, including a name that only differs by spaces', () => {
    expect(changesOf(user, draftOf(user))).toBeNull();
    expect(changesOf(user, { ...draftOf(user), fullName: '  Hannah Reyes ' })).toBeNull();
  });
  it('sends only the fields that changed', () => {
    expect(changesOf(user, { ...draftOf(user), role: 'MANAGER' })).toEqual({ role: 'MANAGER' });
    expect(changesOf(user, { ...draftOf(user), department: 'LEGAL', active: false })).toEqual({
      department: 'LEGAL',
      active: false,
    });
  });
});

describe('riskOf', () => {
  it('asks twice for deactivating and for admin rights, in both directions', () => {
    expect(riskOf(user, { active: false })).toMatch(/no longer be able to log in/);
    expect(riskOf(user, { role: 'ADMIN' })).toMatch(/become an admin/);
    expect(riskOf({ ...user, role: 'ADMIN' }, { role: 'MANAGER' })).toMatch(/lose admin rights/);
  });
  it('does not ask for harmless changes', () => {
    expect(riskOf(user, { fullName: 'H. Reyes' })).toBeNull();
    expect(riskOf(user, { role: 'MANAGER' })).toBeNull();
    expect(riskOf(user, { department: 'LEGAL' })).toBeNull();
    expect(riskOf(user, { active: true })).toBeNull();
  });
});

describe('isSelf', () => {
  it('is true only for the signed-in user', () => {
    expect(isSelf({ id: user.id }, user)).toBe(true);
    expect(isSelf({ id: 'other' }, user)).toBe(false);
    expect(isSelf(null, user)).toBe(false);
  });
});

describe('fieldErrorsFrom', () => {
  it('keeps messages for known fields and ignores everything else', () => {
    expect(
      fieldErrorsFrom({
        password: 'Password must be at least 10 characters',
        surprise: 'x',
        email: 5,
      }),
    ).toEqual({
      password: 'Password must be at least 10 characters',
    });
    expect(fieldErrorsFrom(undefined)).toEqual({});
    expect(fieldErrorsFrom('text')).toEqual({});
  });
});

describe('generatePassword', () => {
  it('makes a password that passes the rule, with no look-alike characters, and a different one each time', () => {
    const a = generatePassword();
    const b = generatePassword();
    expect(a).toHaveLength(16);
    expect(a).not.toBe(b);
    expect(a).not.toMatch(/[0O1lI]/);
    expect(validateNewUser({ ...draft, password: a }).password).toBeUndefined();
  });
});

describe('ROLES', () => {
  it('lists the three roles of the contract', () => {
    expect([...ROLES]).toEqual(['ADMIN', 'MANAGER', 'EMPLOYEE']);
  });
});
