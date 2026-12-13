type Props = {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
};

/** Page numbers around the current page, with first/last always reachable: 1 … 4 5 6 … 12 */
export function Pagination({ page, totalPages, onChange }: Props) {
  if (totalPages <= 1) return null;

  const pages = pageWindow(page, totalPages);
  const base = "flex h-9 min-w-9 items-center justify-center rounded-button px-2 text-sm font-bold";

  return (
    <nav className="mt-8 flex items-center justify-center gap-1" aria-label="Pagination">
      {page > 1 && (
        <button className={`${base} hover:bg-card`} onClick={() => onChange(page - 1)} aria-label="Previous page">
          ‹
        </button>
      )}
      {pages.map((p, i) =>
        p === null ? (
          <span key={`gap-${i}`} className="px-1 text-text-subtle">
            …
          </span>
        ) : (
          <button
            key={p}
            className={p === page ? `${base} bg-accent text-on-accent` : `${base} hover:bg-card`}
            onClick={() => onChange(p)}
            aria-current={p === page ? "page" : undefined}
          >
            {p}
          </button>
        ),
      )}
      {page < totalPages && (
        <button className={`${base} hover:bg-card`} onClick={() => onChange(page + 1)} aria-label="Next page">
          ›
        </button>
      )}
    </nav>
  );
}

/** Returns e.g. [1, null, 4, 5, 6, null, 12] where null is a "…" gap. */
function pageWindow(page: number, total: number): (number | null)[] {
  const result: (number | null)[] = [];
  for (let p = 1; p <= total; p++) {
    const nearCurrent = Math.abs(p - page) <= 1;
    if (p === 1 || p === total || nearCurrent) {
      result.push(p);
    } else if (result[result.length - 1] !== null) {
      result.push(null);
    }
  }
  return result;
}
