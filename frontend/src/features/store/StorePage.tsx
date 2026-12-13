import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { fetchProducts, type ProductListResponse } from "../../api/catalog";
import { FilterSidebar } from "./FilterSidebar";
import { Pagination } from "./Pagination";
import { ProductCard, ProductCardSkeleton } from "./ProductCard";
import { useStoreParams, type StoreParams } from "./useStoreParams";

export function StorePage() {
  const params = useStoreParams();

  const query = useQuery({
    queryKey: ["products", params.apiQuery],
    queryFn: ({ signal }) => fetchProducts(params.apiQuery, signal),
    // Keep showing the previous results while the next filter/page loads, instead of flashing skeletons.
    placeholderData: keepPreviousData,
  });

  if (query.isPending) {
    return <StoreSkeleton />;
  }

  if (query.isError) {
    return (
      <div className="rounded-card bg-card p-8 text-center">
        <p className="font-semibold">Couldn't load products: {query.error.message}</p>
        <button
          className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover"
          onClick={() => query.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }

  const data = query.data;

  return (
    <div>
      <h1 className="mb-6 text-3xl font-extrabold">{pageTitle(data, params)}</h1>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <FilterSidebar facets={data.facets} params={params} />

        <section aria-label="Products" className={query.isPlaceholderData ? "opacity-60 transition-opacity" : ""}>
          <Toolbar data={data} params={params} />

          {data.items.length === 0 ? (
            <EmptyState params={params} />
          ) : (
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
              {data.items.map((product) => (
                <li key={product.id} className="flex">
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          )}

          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            onChange={(page) => {
              params.setPage(page);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        </section>
      </div>
    </div>
  );
}

/** `Results for "elden"` when searching, "Gift cards" when exactly one type is selected, otherwise "All products". */
function pageTitle(data: ProductListResponse, params: StoreParams): string {
  if (params.searchQuery) return `Results for “${params.searchQuery}”`;

  const types = params.selected("type");
  if (types.length === 1) {
    const match = data.facets.type.find((t) => t.value === types[0]);
    if (match) return match.label;
  }
  return "All products";
}

function Toolbar({ data, params }: { data: ProductListResponse; params: StoreParams }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {params.searchQuery && <SearchChip query={params.searchQuery} onRemove={params.clearSearch} />}
        <span className="text-text-muted">
          {params.searchQuery ? "Search results" : "Results"}: <strong className="text-text">{data.total}</strong>
        </span>
        {params.hasFilters && (
          <button className="font-semibold text-accent hover:underline" onClick={params.clearFilters}>
            Clear all
          </button>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <span className="text-text-muted">Sort by</span>
        <select
          className="h-9 rounded-field border border-border bg-card px-2 font-semibold focus:border-text focus:outline-none"
          value={data.sort}
          onChange={(e) => params.setSort(e.target.value)}
        >
          {data.sortOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** The active search, removable on its own while keeping the other filters. */
function SearchChip({ query, onRemove }: { query: string; onRemove: () => void }) {
  return (
    <span className="flex items-center gap-2 rounded-button bg-card py-1 pr-1 pl-3">
      <span className="text-text-muted">
        Search: <strong className="text-text">{query}</strong>
      </span>
      <button
        className="flex size-6 items-center justify-center text-text-muted hover:text-text"
        aria-label={`Remove search “${query}”`}
        onClick={onRemove}
      >
        <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </span>
  );
}

function EmptyState({ params }: { params: StoreParams }) {
  return (
    <div className="rounded-card bg-card p-10 text-center">
      {params.searchQuery ? (
        <>
          <p className="text-lg font-bold">No results for “{params.searchQuery}”</p>
          <p className="mt-2 text-sm text-text-muted">Check the spelling, try a shorter name or remove some filters.</p>
        </>
      ) : (
        <p className="text-lg font-bold">No products match these filters</p>
      )}
      {params.hasFilters && (
        <button className="mt-4 font-semibold text-accent hover:underline" onClick={params.clearFilters}>
          Clear all
        </button>
      )}
    </div>
  );
}

function StoreSkeleton() {
  return (
    <div>
      <div className="mb-6 h-9 w-56 animate-pulse bg-card" />
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <div className="hidden h-96 animate-pulse bg-card lg:block" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}
