import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUDIT_ACTIONS,
  humanize,
  isSecurityEvent,
  prettyMetadata,
  resourceLabel,
  shortId,
  summaryText,
} from './audit';

describe('AUDIT_ACTIONS', () => {
  it('matches the AuditAction enum in the contract, so a new action there fails this test', () => {
    const yaml = readFileSync(
      resolve(__dirname, '../../../../contracts/openapi/core-api.yaml'),
      'utf8',
    );
    const block = /\n {4}AuditAction:\n[\s\S]*?enum: \[([\s\S]*?)\]/.exec(yaml)?.[1] ?? '';
    const fromContract = block
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(fromContract.length).toBeGreaterThan(10);
    expect([...AUDIT_ACTIONS].sort()).toEqual([...fromContract].sort());
  });
});

describe('labels', () => {
  it('turns codes into sentences', () => {
    expect(humanize('LOGIN_SUCCEEDED')).toBe('Login succeeded');
    expect(humanize('KNOWLEDGE_GAP_UPDATED')).toBe('Knowledge gap updated');
    expect(humanize('ANALYTICS_READ')).toBe('Analytics read');
  });
  it('flags only failed logins and denied access as security events', () => {
    expect(AUDIT_ACTIONS.filter(isSecurityEvent)).toEqual(['LOGIN_FAILED', 'ACCESS_DENIED']);
  });
  it('shortens long ids and leaves short ones', () => {
    expect(shortId('11111111-1111-4111-8111-000000000003')).toBe('11111111…');
    expect(shortId('42')).toBe('42');
  });
  it('describes the resource of an event, if it has one', () => {
    expect(
      resourceLabel({
        resourceType: 'DOCUMENT',
        resourceId: '3f2a1b4c-aaaa-4bbb-8ccc-000000000001',
      }),
    ).toBe('Document 3f2a1b4c…');
    expect(resourceLabel({ resourceType: 'ANALYTICS_READ', resourceId: null })).toBe(
      'Analytics read',
    );
    expect(resourceLabel({ resourceType: null, resourceId: null })).toBeNull();
    expect(resourceLabel({})).toBeNull();
  });
});

describe('prettyMetadata', () => {
  it('indents objects and returns nothing for empty ones', () => {
    expect(prettyMetadata({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(prettyMetadata({})).toBe('');
    expect(prettyMetadata(undefined)).toBe('');
  });
});

describe('summaryText', () => {
  it('shows the question or the document title, whichever the event has', () => {
    expect(
      summaryText({ metadata: { query: 'what is the minimum password length', answered: true } }),
    ).toBe('what is the minimum password length');
    expect(summaryText({ metadata: { title: 'Remote Work Policy' } })).toBe('Remote Work Policy');
  });
  it('cuts long text, squeezes white space, and shows nothing when there is nothing', () => {
    expect(summaryText({ metadata: { query: 'x'.repeat(200) } }, 20)).toBe(`${'x'.repeat(19)}…`);
    expect(summaryText({ metadata: { query: '  a \n\n b  ' } })).toBe('a b');
    expect(summaryText({ metadata: { email: 'a@b.c' } })).toBeNull();
    expect(summaryText({ metadata: { query: 42 } })).toBeNull();
    expect(summaryText({})).toBeNull();
  });
});
