import { useId, type ReactNode } from "react";

type Props = {
  /** Section heading from the homepage layout. Empty = no heading (the hero banner has none). */
  title: string;
  /** Names the section for screen readers when there is no visible title. */
  fallbackLabel: string;
  children: ReactNode;
};

/**
 * One full-width homepage band. Like Eneba, every second band is darker: `even:` counts the sections
 * actually on the page, so skipped or empty blocks never break the alternation.
 */
export function BlockSection({ title, fallbackLabel, children }: Props) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      aria-label={title ? undefined : fallbackLabel}
      className="even:bg-page-alt"
    >
      <div className="mx-auto max-w-page px-4 py-10">
        {title && (
          <h2 id={headingId} className="mb-6 text-2xl font-extrabold sm:text-3xl">
            {title}
          </h2>
        )}
        {children}
      </div>
    </section>
  );
}

/** A block whose content failed to load. The rest of the page keeps working. */
export function BlockError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 bg-card/50 px-4 py-10 text-center">
      <p className="font-semibold">This section couldn't be loaded.</p>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover transition-colors"
      >
        Try again
      </button>
    </div>
  );
}

/** Reads the {"limit": n} setting of a product-row block's config; anything else means "backend default". */
export function configLimit(config: Record<string, unknown>): number | undefined {
  const limit = config.limit;
  return typeof limit === "number" && Number.isInteger(limit) && limit > 0 ? limit : undefined;
}
