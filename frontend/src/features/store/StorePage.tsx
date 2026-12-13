import { useId, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";

import { fetchProducts, type ProductListResponse } from "../../api/catalog";
import { Drawer } from "../../components/Drawer";
import { ActiveFilters } from "./ActiveFilters";
import { activeFilterCount, FilterSidebar, SortRadios } from "./FilterSidebar";
import { Pagination } from "./Pagination";
import { ProductCard, ProductCardSkeleton, ProductRowCard, ProductRowCardSkeleton } from "./ProductCard";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { SortMenu } from "./SortMenu";
import { useStoreParams, type StoreParams } from "./useStoreParams";

/** Phones: one column of horizontal rows; wider screens: a grid of cards. */
const PHONE_QUERY = "(max-width: 639px)"; // below Tailwind's sm
const productGridClass = "grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 xl:grid-cols-4";

export function StorePage() {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const params = useStoreParams();
  const [filtersOpen, setFiltersOpen] = useState(false); // phones and tablets: the "Sort and filter" drawer

  const query = useQuery({
    queryKey: ["products", params.apiQuery],
    queryFn: ({ signal }) => fetchProducts(params.apiQuery, signal),
    // Keep showing the previous results while the next filter/page loads, instead of flashing skeletons.
    placeholderData: keepPreviousData,
  });

  if (query.isPending) {
    return <StoreSkeleton isPhone={isPhone} />;
  }

  if (query.isError) {
    return (
      <div className="rounded-card bg-card p-8 text-center">
        <p className="font-semibold">Couldn't load products: {query.error.message}</p>
        <button
          className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover transition-colors"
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
        {/* Phones and tablets get the filters in the "Sort and filter" drawer instead. */}
        <FilterSidebar facets={data.facets} params={params} className="hidden lg:flex" />

        <section aria-label="Products" className={query.isPlaceholderData ? "opacity-60 transition-opacity" : ""}>
          <ActiveFilters facets={data.facets} params={params} />
          <Toolbar data={data} params={params} onOpenFilters={() => setFiltersOpen(true)} />

          {data.items.length === 0 ? (
            <EmptyState params={params} />
          ) : (
            <ul className={productGridClass}>
              {data.items.map((product) => (
                <li key={product.id} className="flex">
                  {isPhone ? <ProductRowCard product={product} /> : <ProductCard product={product} />}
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

      <FiltersDrawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        data={data}
        params={params}
        updating={query.isFetching}
      />
    </div>
  );
}

type FiltersDrawerProps = {
  open: boolean;
  onClose: () => void;
  data: ProductListResponse;
  params: StoreParams;
  updating: boolean;
};

/**
 * "Sort and filter" on phones and tablets, like Eneba's: a drawer from the left with the sort orders and
 * the same filter groups as the sidebar. Every change applies at once (it's in the URL), so "Show results"
 * just closes the drawer onto the updated list.
 */
function FiltersDrawer({ open, onClose, data, params, updating }: FiltersDrawerProps) {
  const titleId = useId();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      titleId={titleId}
      title={<h2 className="text-xl font-extrabold">Sort and filter</h2>}
      className="bg-surface"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="h-11 w-full rounded-button bg-accent font-bold text-on-accent transition-colors hover:bg-accent-hover"
        >
          {updating ? "Show results" : `Show results (${data.total})`}
        </button>
      }
    >
      <SortRadios value={data.sort} options={data.sortOptions} onChange={params.setSort} />
      <FilterSidebar facets={data.facets} params={params} variant="drawer" />
    </Drawer>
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

type ToolbarProps = { data: ProductListResponse; params: StoreParams; onOpenFilters: () => void };

function Toolbar({ data, params, onOpenFilters }: ToolbarProps) {
  const filterCount = activeFilterCount(params);
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {params.searchQuery && <SearchChip query={params.searchQuery} onRemove={params.clearSearch} />}
        <span className="text-text-muted">
          {params.searchQuery ? "Search results" : "Results"}: <strong className="text-text">{data.total}</strong>
        </span>
      </div>

      <div className="flex items-center gap-4">
        {/* Phones and tablets: the filters (and sort) open in a drawer from the left. */}
        <button
          type="button"
          onClick={onOpenFilters}
          aria-haspopup="dialog"
          className="flex items-center gap-2 font-bold hover:text-accent lg:hidden"
        >
          <SlidersHorizontal className="size-5" aria-hidden="true" />
          Filters
          {filterCount > 0 && (
            <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-on-accent">
              {filterCount}
              <span className="sr-only"> active</span>
            </span>
          )}
        </button>
        <span className="h-5 w-px bg-border-strong lg:hidden" aria-hidden="true" />
        <SortMenu value={data.sort} options={data.sortOptions} onChange={params.setSort} />
      </div>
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

function StoreSkeleton({ isPhone }: { isPhone: boolean }) {
  return (
    <div>
      <div className="mb-6 h-9 w-56 animate-pulse bg-card" />
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <div className="hidden h-96 animate-pulse bg-card lg:block" />
        <div className={productGridClass}>
          {Array.from({ length: 8 }, (_, i) => (
            isPhone ? <ProductRowCardSkeleton key={i} /> : <ProductCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}
