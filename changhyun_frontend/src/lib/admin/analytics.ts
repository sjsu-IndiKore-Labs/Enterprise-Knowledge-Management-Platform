import type { DepartmentCode, TimeSeriesPoint } from '@/lib/api/types';

/** Presets of the date filter on the dashboard. The API default is 30 days. */
export const RANGE_OPTIONS = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
] as const;

export type RangeDays = (typeof RANGE_OPTIONS)[number]['days'];
export const DEFAULT_RANGE: RangeDays = 30;

const DAY_MS = 24 * 3600 * 1000;

const utcDayStart = (ms: number): number => ms - (((ms % DAY_MS) + DAY_MS) % DAY_MS);
const dayKey = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * The window of "last N days": today plus the N-1 days before it, so a 7 day range draws 7 points.
 * `from` is the start of that first UTC day (so no bucket is cut in half); `to` is now.
 */
export function rangeFor(days: number, now: Date = new Date()): { from: string; to: string } {
  const from = utcDayStart(now.getTime()) - (days - 1) * DAY_MS;
  return { from: new Date(from).toISOString(), to: now.toISOString() };
}

/**
 * One point per UTC day from `from` to `to`, including days the API left out (no questions = zero).
 * A line chart that skips empty days would draw a slope that is not in the data.
 */
export function fillDays(
  points: readonly TimeSeriesPoint[],
  from: string,
  to: string,
): TimeSeriesPoint[] {
  const known = new Map(points.map((p) => [p.date, p]));
  const result: TimeSeriesPoint[] = [];
  const last = utcDayStart(Date.parse(to));
  for (let day = utcDayStart(Date.parse(from)); day <= last; day += DAY_MS) {
    const key = dayKey(day);
    result.push(known.get(key) ?? { date: key, queries: 0, unanswered: 0 });
  }
  return result;
}

/** 'YYYY-MM-DD' (a UTC day) -> 'Nov 27'. */
export function shortDay(date: string): string {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms)) return date;
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** 'YYYY-MM-DD' -> 'Fri, Nov 27, 2026'. */
export function longDay(date: string): string {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms)) return date;
  return new Date(ms).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatCount(n: number): string {
  return Number.isFinite(n) ? n.toLocaleString('en-US') : '-';
}

/** 0..1 -> '82%'. null (no data, for example no feedback yet) -> '-'. */
export function formatPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '-';
  return `${Math.round(ratio * 100)}%`;
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '-';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export interface DepartmentShare {
  department: DepartmentCode;
  count: number;
  /** 0..1 of all questions in the range. */
  share: number;
}

/** Questions per department, most first. Departments with no questions are left out. */
export function rankDepartments(
  byDepartment: Record<string, number> | undefined,
): DepartmentShare[] {
  const entries = Object.entries(byDepartment ?? {}).filter(([, count]) => count > 0);
  const total = entries.reduce((n, [, count]) => n + count, 0);
  return entries
    .map(([department, count]) => ({
      department: department as DepartmentCode,
      count,
      share: total ? count / total : 0,
    }))
    .sort((a, b) => b.count - a.count || a.department.localeCompare(b.department));
}
