// Types and calls for the homepage: the layout endpoint and one endpoint per block type.
// Shapes mirror backend/internal/homepage and backend/internal/blocks.
import { apiGet } from "./client";
import type { ProductSummary } from "./catalog";

export type HomepageBlock = {
  id: number;
  type: string; // e.g. "hero_banner"; types the frontend doesn't know are skipped
  title: string; // section heading, may be empty
  config: Record<string, unknown>; // per-type settings as stored, e.g. {"limit": 10}
};

export type HomepageResponse = {
  blocks: HomepageBlock[]; // enabled blocks, in display order
};

export type Banner = {
  id: number;
  title: string;
  subtitle: string;
  ctaLabel: string;
  linkUrl: string; // app path, e.g. /store?type=game
  imageUrl: string | null; // null = draw a gradient
};

export type HeroBannerResponse = {
  items: Banner[]; // display order; the first one is featured
};

export type ProductRowResponse = {
  items: ProductSummary[];
  viewAllUrl: string; // store page listing the same kind of products
};

/** GET /api/homepage — which blocks to show, in order. Block content comes from the block endpoints below. */
export function fetchHomepage(signal?: AbortSignal) {
  return apiGet<HomepageResponse>("/homepage", signal);
}

/** GET /api/blocks/hero-banner */
export function fetchHeroBanners(signal?: AbortSignal) {
  return apiGet<HeroBannerResponse>("/blocks/hero-banner", signal);
}

/** `limit` comes from the block's config; without it the backend picks its default. */
function rowPath(path: string, limit: number | undefined) {
  return limit === undefined ? path : `${path}?${new URLSearchParams({ limit: String(limit) })}`;
}

/** GET /api/blocks/best-sellers?limit= */
export function fetchBestSellers(limit: number | undefined, signal?: AbortSignal) {
  return apiGet<ProductRowResponse>(rowPath("/blocks/best-sellers", limit), signal);
}

/** GET /api/blocks/deals?limit= */
export function fetchDeals(limit: number | undefined, signal?: AbortSignal) {
  return apiGet<ProductRowResponse>(rowPath("/blocks/deals", limit), signal);
}

/** GET /api/blocks/new-releases?limit= */
export function fetchNewReleases(limit: number | undefined, signal?: AbortSignal) {
  return apiGet<ProductRowResponse>(rowPath("/blocks/new-releases", limit), signal);
}
