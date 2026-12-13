import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, Clock, Search, X } from "lucide-react";

import { fetchSuggestions, type ProductSummary } from "../../api/catalog";
import { PageOverlay } from "../../components/PageOverlay";
import { formatPrice } from "../../lib/money";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { addToHistory, clearHistory, foldForMatch, removeFromHistory, useSearchHistory } from "./searchHistory";

const MIN_LENGTH = 2; // the API returns nothing for shorter queries
const MAX_LENGTH = 100; // the API rejects longer ones
const DEBOUNCE_MS = 200;
const RECENT_WHEN_EMPTY = 6; // recent searches listed when the box opens empty
const RECENT_WHEN_TYPING = 3; // matching recent searches listed above the suggestions

/**
 * One row of the dropdown that keyboard navigation can land on:
 * a recent search, a product suggestion, or "See all results".
 * `term` is what gets saved to the search history when the row is picked.
 */
type Choice =
  | { kind: "recent"; id: string; href: string; term: string }
  | { kind: "product"; id: string; href: string; term: string; product: ProductSummary; searchedBefore: boolean }
  | { kind: "all"; id: string; href: string; term: string };

/**
 * The header search. It opens as soon as it is focused and darkens the rest of the page. Empty, it lists
 * the user's recent searches; while typing, it shows matching recent searches (clock icon) and product
 * suggestions (magnifying glass, or the clock if the user searched that name before). Typos and partial
 * names are fine, the API handles them. Enter or "See all results" opens the store filtered by the query.
 * Built as an ARIA combobox: the input keeps focus and arrow keys move a highlight through the options.
 *
 * `fullscreen` is the phone and tablet version, opened from the header's search icon: it covers the whole
 * screen (back arrow, input and close button on top, the same list below) and `onClose` leaves it.
 */
export function SearchBox({ fullscreen = false, onClose }: { fullscreen?: boolean; onClose?: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const history = useSearchHistory();

  // On the results page the box shows the current search; on other pages it starts empty.
  const urlQuery = location.pathname === "/store" ? (searchParams.get("q") ?? "") : "";
  const [text, setText] = useState(urlQuery);
  const [open, setOpen] = useState(fullscreen); // the full-screen search is open for as long as it is shown
  const [activeIndex, setActiveIndex] = useState(-1); // -1 = nothing highlighted

  useEffect(() => {
    setText(urlQuery);
  }, [urlQuery]);

  // The full-screen search covers the page: stop the page behind it from scrolling.
  useEffect(() => {
    if (!fullscreen) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [fullscreen]);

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

  const typing = query.length > 0;
  const fetching = query.length >= MIN_LENGTH; // short queries list only recent searches
  const data = fetching ? suggestions.data : undefined;
  // True while the results on screen belong to an older query (typing, debounce or request in flight).
  const isStale = !data || data.query !== query;
  const noResults = fetching && !isStale && data.total === 0;

  const choices = buildChoices({ listboxId, query, history, products: data?.items ?? [], noResults });
  const recentCount = choices.filter((c) => c.kind === "recent").length;

  // The list can shrink while a row is highlighted (new results arrived); then nothing is highlighted.
  const highlighted = activeIndex < choices.length ? activeIndex : -1;

  function close() {
    setActiveIndex(-1);
    if (fullscreen) {
      onClose?.(); // leaving the full-screen search unmounts it
    } else {
      setOpen(false);
    }
  }

  function pick(choice: Choice) {
    addToHistory(choice.term);
    close();
    inputRef.current?.blur();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!query) return;
    addToHistory(query);
    close();
    inputRef.current?.blur();
    navigate(searchResultsHref(query));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      close();
      return;
    }
    if (!open) {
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
      const choice = choices[highlighted];
      pick(choice);
      navigate(choice.href);
    } else if (e.key === "Delete" && e.shiftKey && highlighted >= 0 && choices[highlighted].kind === "recent") {
      e.preventDefault(); // Shift+Delete forgets a highlighted recent search, as in browsers' address bars
      removeFromHistory(choices[highlighted].term);
    }
  }

  return (
    // Inline: z-50 lifts the box and its dropdown above the overlay; the rest of the header stays under it.
    <form
      role="search"
      className={
        fullscreen ? "fixed inset-0 z-50 flex flex-col bg-page" : `relative w-full max-w-xl ${open ? "z-50" : ""}`
      }
      onSubmit={handleSubmit}
    >
      {open && !fullscreen && (
        // Darkens the page around the open search. A click on it blurs the input, which closes the search.
        <PageOverlay />
      )}

      <div
        className={fullscreen ? "flex h-header shrink-0 items-center gap-2 border-b border-divider px-3" : "relative"}
      >
        {fullscreen ? (
          <button type="button" onClick={onClose} aria-label="Close search" className="p-2 hover:text-accent">
            <ArrowLeft className="size-6" aria-hidden="true" />
          </button>
        ) : (
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
        )}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Search products"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={open && highlighted >= 0 ? choices[highlighted].id : undefined}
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
          // Inline, leaving the input closes the list. Full screen, it stays (the phone keyboard closing blurs it).
          onBlur={fullscreen ? undefined : close}
          onKeyDown={handleKeyDown}
          autoFocus={fullscreen}
          className={
            fullscreen
              ? "h-10 min-w-0 flex-1 bg-transparent text-base font-semibold placeholder:text-text-subtle focus:outline-none"
              : "h-10 w-full rounded-field border border-border-strong bg-transparent pr-10 pl-10 text-sm font-semibold placeholder:text-text-subtle focus:border-text focus:bg-card focus:outline-none"
          }
        />

        {fullscreen && (
          // Clears the text; with nothing typed it closes the search, like Eneba's X.
          <button
            type="button"
            aria-label={text ? "Clear search" : "Close search"}
            onClick={() => {
              if (!text) {
                close();
                return;
              }
              setText("");
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
            className="p-2 hover:text-accent"
          >
            <X className="size-6" aria-hidden="true" />
          </button>
        )}

        {text && !fullscreen && (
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
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div
          className={
            fullscreen
              ? "flex-1 overflow-y-auto"
              : "absolute inset-x-0 top-full z-50 mt-1 max-h-[70vh] overflow-y-auto bg-popover shadow-2xl shadow-black/50"
          }
        >
          {!typing &&
            (recentCount > 0 ? (
              <div className="flex items-center justify-between px-4 pt-3 pb-1">
                <p className="text-xs font-bold tracking-wide text-text-muted uppercase">Recent searches</p>
                <button
                  type="button"
                  tabIndex={-1} // mouse only: Tab would leave the input and close the dropdown first
                  onMouseDown={(e) => e.preventDefault()} // keep focus in the input
                  onClick={() => {
                    clearHistory();
                    setActiveIndex(-1);
                  }}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Clear
                </button>
              </div>
            ) : (
              <StatusRow>Search by name. Partial names and typos are fine.</StatusRow>
            ))}

          <ul
            id={listboxId}
            role="listbox"
            aria-label={typing ? "Search suggestions" : "Recent searches"}
            className={fetching && isStale && data ? "opacity-60 transition-opacity" : ""}
          >
            {choices.map((choice, index) => (
              <li
                key={choice.id}
                id={choice.id}
                role="option"
                aria-selected={index === highlighted}
                className={`flex items-center border-b border-divider last:border-b-0 ${index === highlighted ? "bg-popover-hover" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <Link
                  to={choice.href}
                  tabIndex={-1} // keyboard users move through options with the arrow keys
                  // Stop the input losing focus on mousedown, which would close the dropdown before the click lands.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(choice)}
                  className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5"
                >
                  <ChoiceRow choice={choice} query={query} total={isStale ? null : (data?.total ?? null)} />
                </Link>
                {choice.kind === "recent" && (
                  <button
                    type="button"
                    tabIndex={-1} // keyboard: Shift+Delete on the highlighted row
                    aria-label={`Remove “${choice.term}” from recent searches`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => removeFromHistory(choice.term)}
                    className="mr-2 flex size-7 shrink-0 items-center justify-center text-text-subtle hover:text-text"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>

          {fetching &&
            (data === undefined ? (
              <StatusRow>{suggestions.isError ? "Couldn't load suggestions." : "Searching…"}</StatusRow>
            ) : noResults ? (
              <StatusRow>
                No products match <strong className="text-text">“{query}”</strong>. Check the spelling or try a
                shorter name.
              </StatusRow>
            ) : null)}
        </div>
      )}
    </form>
  );
}

type BuildArgs = {
  listboxId: string;
  query: string;
  history: string[];
  products: ProductSummary[];
  noResults: boolean;
};

/** The dropdown rows, top to bottom: recent searches, product suggestions, "See all results". */
function buildChoices({ listboxId, query, history, products, noResults }: BuildArgs): Choice[] {
  const recent = (term: string, i: number): Choice => ({
    kind: "recent",
    id: `${listboxId}-recent-${i}`,
    href: searchResultsHref(term),
    term,
  });

  if (!query) {
    return history.slice(0, RECENT_WHEN_EMPTY).map(recent);
  }

  const folded = foldForMatch(query);
  const searched = new Set(history.map(foldForMatch));
  const productNames = new Set(products.map((p) => foldForMatch(p.name)));

  // Recent searches containing the query. One that is exactly a suggested product's name is left out here:
  // that product row gets the clock icon instead, so the same thing isn't listed twice.
  const matchingRecent = history
    .filter((term) => foldForMatch(term).includes(folded) && !productNames.has(foldForMatch(term)))
    .slice(0, RECENT_WHEN_TYPING)
    .map(recent);

  const productChoices: Choice[] = products.map((product) => ({
    kind: "product",
    id: `${listboxId}-product-${product.id}`,
    href: `/product/${product.slug}`,
    term: product.name, // picking it records the product name, so it shows the clock next time
    product,
    searchedBefore: searched.has(foldForMatch(product.name)),
  }));

  const all: Choice[] = noResults ? [] : [{ kind: "all", id: `${listboxId}-all`, href: searchResultsHref(query), term: query }];

  return [...matchingRecent, ...productChoices, ...all];
}

function ChoiceRow({ choice, query, total }: { choice: Choice; query: string; total: number | null }) {
  switch (choice.kind) {
    case "recent":
      return (
        <>
          <Clock className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
          <span className="sr-only">Recent search:</span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{choice.term}</span>
        </>
      );
    case "product":
      return <ProductSuggestion product={choice.product} searchedBefore={choice.searchedBefore} />;
    case "all":
      return <span className="text-sm font-bold text-accent">{seeAllLabel(total, query)}</span>;
  }
}

function ProductSuggestion({ product, searchedBefore }: { product: ProductSummary; searchedBefore: boolean }) {
  const Icon = searchedBefore ? Clock : Search;
  return (
    <>
      <Icon className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
      {searchedBefore && <span className="sr-only">Searched before:</span>}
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
