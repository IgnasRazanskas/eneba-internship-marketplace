import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import {
  fetchBestSellers,
  fetchDeals,
  fetchNewReleases,
  type ProductRowResponse,
} from "../../../api/homepage";
import { BlockError, BlockSection, configLimit } from "../BlockSection";
import { ProductCarousel, ProductCarouselSkeleton } from "../ProductCarousel";
import type { BlockProps } from "../blockRegistry";

type FetchRow = (limit: number | undefined, signal: AbortSignal) => Promise<ProductRowResponse>;

/**
 * A titled row of product cards with a "View all" link, for every block type whose endpoint answers
 * {items, viewAllUrl}. Each block loads on its own: its own skeleton, its own error state and retry.
 */
function ProductRowBlock({ block, fetchRow }: BlockProps & { fetchRow: FetchRow }) {
  const limit = configLimit(block.config);
  const query = useQuery({
    queryKey: ["homepage", block.type, limit],
    queryFn: ({ signal }) => fetchRow(limit, signal),
  });

  // Nothing to show (e.g. no deals right now): leave the section out instead of an empty band.
  if (query.isSuccess && query.data.items.length === 0) return null;

  return (
    <BlockSection title={block.title} fallbackLabel="Products">
      {query.isPending ? (
        <ProductCarouselSkeleton count={Math.min(limit ?? 5, 5)} />
      ) : query.isError ? (
        <BlockError onRetry={() => query.refetch()} />
      ) : (
        <>
          <ProductCarousel products={query.data.items} />
          <div className="mt-8 flex justify-center">
            <Link
              to={query.data.viewAllUrl}
              className="min-w-48 rounded-button border border-text px-6 py-2 text-center text-sm font-bold hover:border-accent hover:bg-outline-hover transition-colors"
            >
              View all
              {block.title && <span className="sr-only"> {block.title}</span>}
            </Link>
          </div>
        </>
      )}
    </BlockSection>
  );
}

// One component per block type, each with its own endpoint (backend/internal/blocks/<type>).

export function BestSellersBlock({ block }: BlockProps) {
  return <ProductRowBlock block={block} fetchRow={fetchBestSellers} />;
}

export function DealsBlock({ block }: BlockProps) {
  return <ProductRowBlock block={block} fetchRow={fetchDeals} />;
}

export function NewReleasesBlock({ block }: BlockProps) {
  return <ProductRowBlock block={block} fetchRow={fetchNewReleases} />;
}
