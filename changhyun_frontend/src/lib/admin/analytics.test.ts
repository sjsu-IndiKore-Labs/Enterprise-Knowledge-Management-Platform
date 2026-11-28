import { describe, expect, it } from 'vitest';
import {
  fillDays,
  formatLatency,
  formatPercent,
  longDay,
  rangeFor,
  rankDepartments,
  shortDay,
} from './analytics';

describe('rangeFor', () => {
  it('starts at the beginning of the first UTC day so 7 days means 7 points', () => {
    const { from, to } = rangeFor(7, new Date('2026-11-27T15:30:00Z'));
    expect(from).toBe('2026-11-21T00:00:00.000Z');
    expect(to).toBe('2026-11-27T15:30:00.000Z');
    expect(fillDays([], from, to)).toHaveLength(7);
  });
  it('works across a month boundary', () => {
    expect(rangeFor(30, new Date('2026-12-02T01:00:00Z')).from).toBe('2026-11-03T00:00:00.000Z');
  });
});

describe('fillDays', () => {
  it('adds zero points for days the API left out and keeps real ones', () => {
    const points = [
      { date: '2026-11-21', queries: 5, unanswered: 1 },
      { date: '2026-11-23', queries: 9, unanswered: 0 },
    ];
    const filled = fillDays(points, '2026-11-21T00:00:00Z', '2026-11-24T10:00:00Z');
    expect(filled.map((p) => p.date)).toEqual([
      '2026-11-21',
      '2026-11-22',
      '2026-11-23',
      '2026-11-24',
    ]);
    expect(filled.map((p) => p.queries)).toEqual([5, 0, 9, 0]);
  });
  it('returns a zero line for an empty answer', () => {
    const filled = fillDays([], '2026-11-21T00:00:00Z', '2026-11-22T00:00:00Z');
    expect(filled.every((p) => p.queries === 0 && p.unanswered === 0)).toBe(true);
  });
});

describe('formatting', () => {
  it('shows days in UTC so a label never shifts with the viewer time zone', () => {
    expect(shortDay('2026-11-27')).toBe('Nov 27');
    expect(longDay('2026-11-27')).toBe('Fri, Nov 27, 2026');
    expect(shortDay('nope')).toBe('nope');
  });
  it('formats percentages, latency, and missing values', () => {
    expect(formatPercent(0.824)).toBe('82%');
    expect(formatPercent(null)).toBe('-');
    expect(formatLatency(840)).toBe('840 ms');
    expect(formatLatency(1840)).toBe('1.8 s');
    expect(formatLatency(undefined)).toBe('-');
  });
});

describe('rankDepartments', () => {
  it('sorts by count, drops zeros, and computes shares that add up to 1', () => {
    const ranked = rankDepartments({ HR: 30, ENGINEERING: 60, LEGAL: 0, FINANCE: 10 });
    expect(ranked.map((r) => r.department)).toEqual(['ENGINEERING', 'HR', 'FINANCE']);
    expect(ranked.reduce((n, r) => n + r.share, 0)).toBeCloseTo(1);
    expect(ranked[0].share).toBeCloseTo(0.6);
  });
  it('copes with no data', () => {
    expect(rankDepartments(undefined)).toEqual([]);
    expect(rankDepartments({})).toEqual([]);
  });
});
