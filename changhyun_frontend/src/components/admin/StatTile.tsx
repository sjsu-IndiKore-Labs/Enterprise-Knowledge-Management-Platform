import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * One headline number: label (sentence case), value (proportional figures, not tabular, so large
 * numbers do not look loose), and an optional line of context. `tone` only colours the context
 * line for something that needs attention; it always comes with words, never colour alone.
 * With `href` the whole tile is a link to the place where the number can be acted on.
 */
export function StatTile({
  label,
  value,
  hint,
  tone = 'normal',
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'normal' | 'attention';
  href?: string;
}) {
  const body = (
    <>
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-3xl font-semibold tracking-tight">{value}</div>
      {hint !== undefined && (
        <div
          className={`mt-1 text-xs ${tone === 'attention' ? 'font-medium text-bad' : 'text-muted'}`}
        >
          {hint}
        </div>
      )}
    </>
  );
  const base = 'block rounded-xl bg-surface-2 px-4 py-4';
  return href ? (
    <Link href={href} className={`${base} hover:bg-line/60 transition-colors`}>
      {body}
    </Link>
  ) : (
    <div className={base}>{body}</div>
  );
}
