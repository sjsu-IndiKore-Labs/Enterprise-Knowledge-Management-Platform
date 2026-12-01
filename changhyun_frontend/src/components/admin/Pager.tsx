'use client';

/** Floating pager used by the admin lists ("1-20 of 53"). Pages are 0-based like the API. */
export function Pager({
  page,
  size,
  totalItems,
  totalPages,
  onPage,
}: {
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  if (totalItems === 0) return null;
  return (
    <nav
      aria-label="Pagination"
      className="sticky bottom-4 mx-auto flex w-fit items-center gap-4 rounded-full border border-line bg-surface px-4 py-2 text-sm shadow-pop"
    >
      <span className="text-muted">
        {page * size + 1}–{Math.min((page + 1) * size, totalItems)} of {totalItems}
      </span>
      <div className="flex gap-1">
        <button
          type="button"
          aria-label="Previous page"
          className="rounded-full px-2.5 py-0.5 hover:bg-surface-2 disabled:opacity-40"
          disabled={page === 0}
          onClick={() => onPage(Math.max(0, page - 1))}
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="Next page"
          className="rounded-full px-2.5 py-0.5 hover:bg-surface-2 disabled:opacity-40"
          disabled={page + 1 >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          ›
        </button>
      </div>
    </nav>
  );
}
