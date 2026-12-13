import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";

import { fetchSuggestions, type ProductSummary } from "../../api/catalog";
import { ProductCover } from "../../components/ProductCover";
import { formatPrice } from "../../lib/money";
import { useDebouncedValue } from "../../lib/useDebouncedValue";

const MIN_LENGTH = 2; // the API returns nothing for shorter queries
const MAX_LENGTH = 100; // the API rejects longer ones
const DEBOUNCE_MS = 200;

/** One row of the dropdown that keyboard navigation can land on. */
type Choice = { id: string; href: string; product?: ProductSummary };

/**
 * The header search: suggestions appear as you type (typos and partial names are fine, the API handles
 * them), Enter or "See all results" opens the store filtered by the query, a suggestion opens its product.
 * Built as an ARIA combobox: the input keeps focus and arrow keys move a highlight through the options.
 */
export function SearchBox() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  // On the results page the box shows the current search; on other pages it starts empty.
  const urlQuery = location.pathname === "/store" ? (searchParams.get("q") ?? "") : "";
  const [text, setText] = useState(urlQuery);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1); // -1 = nothing highlighted

  useEffect(() => {
    setText(urlQuery);
  }, [urlQuery]);

  const query = collapseSpaces(text);
  const debouncedQuery = useDebouncedValue(query, DEBOUNCE_MS);

  const suggestions = useQuery({
    queryKey: ["search-suggest", debouncedQuery],
    queryFn: ({ signal }) => fetchSuggestions(debouncedQuery, signal),
    enabled: debouncedQuery.length >= MIN_LENGTH,
    // Keep the previous results on screen while the next ones load, instead of flashing a spinner.
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const data = suggestions.data;
  // True while the results on screen belong to an older query (typing, debounce or request in flight).
  const isStale = !data || data.query !== query;
  const showDropdown = open && query.length >= MIN_LENGTH;

  const choices: Choice[] = (data?.items ?? []).map((product) => ({
    id: `${listboxId}-${product.id}`,
    href: `/product/${product.slug}`,
    product,
  }));
  const noResults = !isStale && data.total === 0;
  if (!noResults) {
    choices.push({ id: `${listboxId}-all`, href: searchResultsHref(query) });
  }

  // The list can shrink while a row is highlighted (new results arrived); then nothing is highlighted.
  const highlighted = activeIndex < choices.length ? activeIndex : -1;

  function goTo(href: string) {
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.blur();
    navigate(href);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (query) goTo(searchResultsHref(query));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!showDropdown) {
      if (e.key === "ArrowDown") setOpen(true);
      return;
    }

    const count = choices.length;
    if (count === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault(); // don't move the text cursor
      setActiveIndex((highlighted + 1) % count);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(highlighted <= 0 ? count - 1 : highlighted - 1);
    } else if (e.key === "Enter" && highlighted >= 0) {
      e.preventDefault(); // open the highlighted row instead of submitting the form
      goTo(choices[highlighted].href);
    }
  }

  return (
    <form role="search" className="relative w-full max-w-xl" onSubmit={handleSubmit}>
      <SearchIcon />
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Search products"
        aria-autocomplete="list"
        aria-expanded={showDropdown}
        aria-controls={listboxId}
        aria-activedescendant={showDropdown && highlighted >= 0 ? choices[highlighted].id : undefined}
        placeholder="Search for games, gift cards and more"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={MAX_LENGTH}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        className="h-10 w-full rounded-field border border-border-strong bg-field pr-10 pl-10 text-sm font-semibold placeholder:text-text-subtle focus:border-text focus:bg-card focus:outline-none"
      />

      {text && (
        <button
          type="button"
          aria-label="Clear search"
          className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center text-text-muted hover:text-text"
          // preventDefault keeps focus in the input, so the dropdown doesn't close and reopen.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setText("");
            setActiveIndex(-1);
            inputRef.current?.focus();
          }}
        >
          <CloseIcon />
        </button>
      )}

      {showDropdown && (
        <div className="absolute inset-x-0 top-full z-50 mt-1 max-h-[70vh] overflow-y-auto bg-popover shadow-2xl shadow-black/50">
          {data === undefined ? (
            <StatusRow>{suggestions.isError ? "Couldn't load suggestions." : "Searching…"}</StatusRow>
          ) : noResults ? (
            <StatusRow>
              No results for <strong className="text-text">“{query}”</strong>. Check the spelling or try a
              shorter name.
            </StatusRow>
          ) : null}

          <ul
            id={listboxId}
            role="listbox"
            aria-label="Search suggestions"
            className={isStale && data ? "opacity-60 transition-opacity" : ""}
          >
            {choices.map((choice, index) => (
              <li
                key={choice.id}
                id={choice.id}
                role="option"
                aria-selected={index === highlighted}
                className={`border-b border-divider last:border-b-0 ${index === highlighted ? "bg-popover-hover" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <Link
                  to={choice.href}
                  tabIndex={-1} // keyboard users move through options with the arrow keys
                  // Stop the input losing focus on mousedown, which would close the dropdown before the click lands.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setOpen(false);
                    setActiveIndex(-1);
                    inputRef.current?.blur();
                  }}
                  className="flex items-center gap-3 px-4 py-2"
                >
                  {choice.product ? (
                    <SuggestionRow product={choice.product} />
                  ) : (
                    <span className="py-1 text-sm font-bold text-accent">
                      {seeAllLabel(isStale ? null : (data?.total ?? null), query)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}

function SuggestionRow({ product }: { product: ProductSummary }) {
  return (
    <>
      <span className="w-9 shrink-0">
        <ProductCover product={product} showName={false} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{product.name}</span>
        <span className="block text-xs text-text-muted">
          {product.platform.label} · <span className="font-bold text-region uppercase">{product.region.label}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        {product.minPriceCents === null ? (
          <span className="text-xs font-semibold text-text-subtle">Out of stock</span>
        ) : (
          <>
            <span className="block text-xs text-text-muted">From</span>
            <span className="block text-sm font-extrabold">{formatPrice(product.minPriceCents)}</span>
          </>
        )}
      </span>
    </>
  );
}

function StatusRow({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="px-4 py-3 text-sm text-text-muted">
      {children}
    </p>
  );
}

/** "  elden   ring " → "elden ring", the same normalization the API applies. */
function collapseSpaces(text: string): string {
  return text.trim().split(/\s+/).filter(Boolean).join(" ");
}

function SearchIcon() {
  return (
    <svg
      className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-text-muted"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

/** The search results page: the store filtered by the query (other filters start fresh). */
function searchResultsHref(query: string): string {
  return `/store?${new URLSearchParams({ q: query })}`;
}

/** "See all 8 results for “gift”", or without the count while it isn't known for this exact query yet. */
function seeAllLabel(total: number | null, query: string): string {
  if (total === null) return `See all results for “${query}”`;
  if (total === 1) return `See 1 result for “${query}”`;
  return `See all ${total} results for “${query}”`;
}
