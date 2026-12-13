import { ChevronLeft, ChevronRight } from "lucide-react";

type Props = {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
};

/** How many consecutive page numbers are shown around the current page. */
const WINDOW = 5;

/**
 * Eneba-style pagination: ‹ 1 2 3 4 5 … 500 ›. Page numbers are plain bold text, the current one yellow,
 * the others turning yellow on hover; the arrows are outlined squares, dimmed and disabled at either end.
 */
export function Pagination({ page, totalPages, onChange }: Props) {
  if (totalPages <= 1) return null;

  const arrow =
    "flex size-10 items-center justify-center rounded-button border transition-colors " +
    "enabled:border-text enabled:hover:border-accent enabled:hover:bg-outline-hover " +
    "disabled:cursor-not-allowed disabled:border-border disabled:text-text-subtle";

  return (
    <nav className="mt-8 flex items-center justify-center gap-2 sm:gap-3" aria-label="Pagination">
      <button
        type="button"
        className={arrow}
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label="Previous page"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </button>

      {pageWindow(page, totalPages).map((p, i) =>
        p === null ? (
          <span key={`gap-${i}`} className="px-1 font-bold" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            aria-current={p === page ? "page" : undefined}
            aria-label={`Page ${p}`}
            className={`min-w-6 px-1 text-lg font-extrabold transition-colors ${
              p === page ? "text-accent" : "hover:text-accent"
            }`}
          >
            {p}
          </button>
        ),
      )}

      <button
        type="button"
        className={arrow}
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Next page"
      >
        <ChevronRight className="size-5" aria-hidden="true" />
      </button>
    </nav>
  );
}

/**
 * WINDOW consecutive pages around the current one (kept inside 1..total), plus the first and last page,
 * with null for a "…" gap: page 1 of 500 → [1, 2, 3, 4, 5, null, 500]; page 10 → [1, null, 8, …, 12, null, 500].
 */
function pageWindow(page: number, total: number): (number | null)[] {
  const start = Math.max(1, Math.min(page - Math.floor(WINDOW / 2), total - WINDOW + 1));
  const end = Math.min(total, start + WINDOW - 1);

  const result: (number | null)[] = [];
  if (start > 1) result.push(1);
  if (start > 2) result.push(null);
  for (let p = start; p <= end; p++) result.push(p);
  if (end < total - 1) result.push(null);
  if (end < total) result.push(total);
  return result;
}
