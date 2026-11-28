import { describe, expect, it } from 'vitest';
import { GAP_STATUSES, GAP_STATUS_CLASS, GAP_STATUS_LABEL, timeAgo } from './gaps';

const NOW = Date.parse('2026-11-27T12:00:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe('timeAgo', () => {
  it('reads like a person would say it', () => {
    expect(timeAgo(ago(20 * 1000), NOW)).toBe('just now');
    expect(timeAgo(ago(5 * 60 * 1000), NOW)).toBe('5 min ago');
    expect(timeAgo(ago(60 * 60 * 1000), NOW)).toBe('1 hour ago');
    expect(timeAgo(ago(3 * 3600 * 1000), NOW)).toBe('3 hours ago');
    expect(timeAgo(ago(24 * 3600 * 1000), NOW)).toBe('1 day ago');
    expect(timeAgo(ago(6 * 24 * 3600 * 1000), NOW)).toBe('6 days ago');
  });
  it('falls back to the date after a month and copes with bad input and clock skew', () => {
    // Midday UTC, so it is the same calendar day in every time zone the test might run in.
    expect(timeAgo('2026-09-01T12:00:00Z', NOW)).toBe('Sep 1, 2026');
    expect(timeAgo(null, NOW)).toBe('-');
    expect(timeAgo('nope', NOW)).toBe('-');
    expect(timeAgo(new Date(NOW + 5000).toISOString(), NOW)).toBe('just now');
  });
});

describe('status tables', () => {
  it('cover every status of the workflow with a label and a style', () => {
    expect(GAP_STATUSES).toEqual(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED']);
    for (const s of GAP_STATUSES) {
      expect(GAP_STATUS_LABEL[s]).toBeTruthy();
      expect(GAP_STATUS_CLASS[s]).toBeTruthy();
    }
  });
});
