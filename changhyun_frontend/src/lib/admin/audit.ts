import type { AuditAction, AuditLog } from '@/lib/api/types';

/** Values mirror the AuditAction enum in contracts/openapi/core-api.yaml (audit.test.ts compares them with the contract). */
export const AUDIT_ACTIONS: readonly AuditAction[] = [
  'LOGIN_SUCCEEDED',
  'LOGIN_FAILED',
  'DOCUMENT_UPLOADED',
  'DOCUMENT_VERSION_UPLOADED',
  'DOCUMENT_UPDATED',
  'DOCUMENT_DELETED',
  'DOCUMENT_VIEWED',
  'DOCUMENT_INDEXED',
  'DOCUMENT_FAILED',
  'QUERY_ASKED',
  'SEARCH_PERFORMED',
  'ACCESS_DENIED',
  'USER_CREATED',
  'USER_UPDATED',
  'KNOWLEDGE_GAP_UPDATED',
  'FEEDBACK_SUBMITTED',
];

/** 'LOGIN_SUCCEEDED' -> 'Login succeeded'; works for resource types too ('ANALYTICS_READ' -> 'Analytics read'). */
export function humanize(code: string): string {
  const text = code.replace(/_/g, ' ').toLowerCase().trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Events a security reviewer looks at first. They are always shown with their words, the colour only helps scanning. */
export function isSecurityEvent(action: AuditAction): boolean {
  return action === 'LOGIN_FAILED' || action === 'ACCESS_DENIED';
}

/** '3f2a1b4c-0000-…' -> '3f2a1b4c…' so a UUID fits in a table cell; short ids stay as they are. */
export function shortId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

/** What the event was about, for one line of the table: 'Document 3f2a1b4c…', or null when it names nothing. */
export function resourceLabel(log: Pick<AuditLog, 'resourceType' | 'resourceId'>): string | null {
  if (!log.resourceType) return null;
  const type = humanize(log.resourceType);
  return log.resourceId ? `${type} ${shortId(log.resourceId)}` : type;
}

/** Metadata as indented JSON for the details view; '' when there is nothing to show. */
export function prettyMetadata(metadata: AuditLog['metadata'] | null | undefined): string {
  if (!metadata || Object.keys(metadata).length === 0) return '';
  return JSON.stringify(metadata, null, 2);
}

/**
 * One line that says what a query, search or document event was about (the question asked, the document title),
 * so the list can be read without opening every row. Text only; long text is cut and the full value stays in Details.
 */
export function summaryText(log: Pick<AuditLog, 'metadata'>, max = 90): string | null {
  const meta = log.metadata;
  const value =
    meta &&
    (typeof meta.query === 'string'
      ? meta.query
      : typeof meta.title === 'string'
        ? meta.title
        : null);
  if (!value) return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
