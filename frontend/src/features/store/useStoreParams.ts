import { useSearchParams } from "react-router";

// URL search params are the source of truth for the store: filters, sort and page survive
// a refresh, can be shared as a link, and work with the browser's back button.
// The param names are the same as the API's, so the URL can be forwarded to /api/products as-is.
const API_PARAMS = ["q", "platform", "region", "type", "minPrice", "maxPrice", "sort", "page"];
// The filters "Clear all" removes. The search text isn't one of them: it has its own chip to remove it.
const FILTER_PARAMS = ["platform", "region", "type", "minPrice", "maxPrice"];

export type ListParam = "platform" | "region" | "type";
/** A filter group as the sidebar and the filter pills show it: one list, or the price range. */
export type FilterGroup = ListParam | "price";

export function useStoreParams() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Only forward params the API knows about.
  const apiParams = new URLSearchParams();
  for (const key of API_PARAMS) {
    const value = searchParams.get(key);
    if (value) apiParams.set(key, value);
  }

  /**
   * Applies changes to the URL. null or "" removes a param.
   * Any filter or sort change jumps back to page 1, otherwise you could land on an empty page.
   */
  function update(changes: Record<string, string | null>) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      if (!("page" in changes)) next.delete("page");
      return next;
    });
  }

  /** Multi-value filters are stored comma-separated: ?platform=steam,xbox */
  function selected(key: ListParam): string[] {
    return searchParams.get(key)?.split(",").filter(Boolean) ?? [];
  }

  function toggle(key: ListParam, value: string) {
    const current = selected(key);
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    update({ [key]: next.join(",") });
  }

  /** Removes one group's filters, e.g. every ticked platform, or both price bounds. */
  function clearGroup(group: FilterGroup) {
    update(group === "price" ? { minPrice: null, maxPrice: null } : { [group]: null });
  }

  function clearFilters() {
    update(Object.fromEntries(FILTER_PARAMS.map((key) => [key, null])));
  }

  const minPrice = searchParams.get("minPrice");
  const maxPrice = searchParams.get("maxPrice");

  return {
    apiQuery: apiParams.toString(),
    /** The search text from the header, "" when not searching. */
    searchQuery: searchParams.get("q") ?? "",
    clearSearch: () => update({ q: null }),
    hasFilters: FILTER_PARAMS.some((key) => searchParams.has(key)),
    minPriceCents: minPrice ? Number(minPrice) : null,
    maxPriceCents: maxPrice ? Number(maxPrice) : null,
    selected,
    toggle,
    clearFilters,
    clearGroup,
    setSort: (sort: string) => update({ sort }),
    setPage: (page: number) => update({ page: page > 1 ? String(page) : null }),
    setPriceRange: (min: number | null, max: number | null) =>
      update({ minPrice: min === null ? null : String(min), maxPrice: max === null ? null : String(max) }),
  };
}

export type StoreParams = ReturnType<typeof useStoreParams>;
