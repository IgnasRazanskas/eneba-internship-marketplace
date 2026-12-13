// Types and calls for the catalog endpoints. Shapes mirror backend/internal/catalog/model.go.
import { apiGet } from "./client";

export type Option = {
  value: string;
  label: string;
};

export type FacetValue = Option & {
  count: number;
};

export type Facets = {
  platform: FacetValue[];
  region: FacetValue[];
  type: FacetValue[];
};

export type ProductSummary = {
  id: number;
  slug: string;
  name: string;
  platform: Option;
  region: Option;
  type: Option;
  genre: string | null;
  coverUrl: string | null;
  releaseDate: string | null; // YYYY-MM-DD
  minPriceCents: number | null; // null = out of stock
  minOldPriceCents: number | null;
  offerCount: number;
};

export type ProductListResponse = {
  items: ProductSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  sort: string;
  sortOptions: Option[];
  facets: Facets;
};

export type Seller = {
  id: number;
  name: string;
  rating: number; // % positive, 0-100
};

export type Offer = {
  id: number;
  priceCents: number;
  oldPriceCents: number | null;
  stock: number;
  seller: Seller;
};

export type ProductDetail = ProductSummary & {
  description: string;
  offers: Offer[];
};

export type SuggestResponse = {
  query: string; // the normalized query these results are for
  items: ProductSummary[]; // best matches first, at most 6
  total: number; // all matches, for "See all N results"
};

/** GET /api/products — `query` is a URLSearchParams string such as "q=elden&platform=steam&sort=price_asc". */
export function fetchProducts(query: string, signal?: AbortSignal) {
  return apiGet<ProductListResponse>(`/products${query ? `?${query}` : ""}`, signal);
}

/** GET /api/search/suggest?q= — the header search dropdown. */
export function fetchSuggestions(q: string, signal?: AbortSignal) {
  return apiGet<SuggestResponse>(`/search/suggest?${new URLSearchParams({ q })}`, signal);
}

/** GET /api/products/{slug} */
export function fetchProduct(slug: string, signal?: AbortSignal) {
  return apiGet<ProductDetail>(`/products/${encodeURIComponent(slug)}`, signal);
}
