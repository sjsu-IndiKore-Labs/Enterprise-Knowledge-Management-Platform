import type { KnowledgeGapStatus } from '@/lib/api/types';

/** Order of the workflow: new -> being worked on -> done, or set aside. Values mirror the enum in core-api.yaml. */
export const GAP_STATUSES: readonly KnowledgeGapStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'DISMISSED',
];

export const GAP_STATUS_LABEL: Record<KnowledgeGapStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  DISMISSED: 'Dismissed',
};

/** Status always shows its words; the colour only helps to scan a long list. */
export const GAP_STATUS_CLASS: Record<KnowledgeGapStatus, string> = {
  OPEN: 'bg-warn-soft text-warn',
  IN_PROGRESS: 'bg-accent-soft text-accent',
  RESOLVED: 'bg-ok-soft text-ok',
  DISMISSED: 'bg-surface-2 text-muted',
};

export const NOTES_MAX_LENGTH = 2000;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** '5 min ago', '3 hours ago', '2 days ago'; older than 30 days falls back to the date. */
export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  const then = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(then)) return '-';
  const diff = Math.max(0, now - then);
  if (diff < MINUTE) return 'just now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  if (diff < DAY) {
    const h = Math.floor(diff / HOUR);
    return `${h} hour${h === 1 ? '' : 's'} ago`;
  }
  if (diff < 30 * DAY) {
    const d = Math.floor(diff / DAY);
    return `${d} day${d === 1 ? '' : 's'} ago`;
  }
  return new Date(then).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
