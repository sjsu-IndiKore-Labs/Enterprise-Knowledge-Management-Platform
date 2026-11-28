import type { ReactNode } from 'react';

/**
 * One headline number: label (sentence case), value (proportional figures, not tabular, so large
 * numbers do not look loose), and an optional line of context. `tone` only colours the context
 * line for something that needs attention; it always comes with words, never colour alone.
 */
export function StatTile({
  label,
  value,
  hint,
  tone = 'normal',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'normal' | 'attention';
}) {
  return (
    <div className="rounded-xl bg-surface-2 px-4 py-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-3xl font-semibold tracking-tight">{value}</div>
      {hint !== undefined && (
        <div
          className={`mt-1 text-xs ${tone === 'attention' ? 'font-medium text-bad' : 'text-muted'}`}
        >
          {hint}
        </div>
      )}
    </div>
  );
}
