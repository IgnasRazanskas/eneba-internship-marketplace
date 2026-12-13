import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { fetchHomepage } from "../../api/homepage";
import { ErrorBoundary } from "../../components/ErrorBoundary";
import { BRAND_NAME } from "../../config";
import { blockComponentFor } from "./blockRegistry";
import { HeroSkeleton } from "./blocks/HeroBannerBlock";
import { ProductCarouselSkeleton } from "./ProductCarousel";

/**
 * The homepage is assembled from blocks. GET /api/homepage says which blocks to show and in which order;
 * each block then fetches its own content. Nothing about the layout or the content lives in this file.
 */
export function HomePage() {
  const query = useQuery({
    queryKey: ["homepage"],
    queryFn: ({ signal }) => fetchHomepage(signal),
  });

  return (
    <>
      <h1 className="sr-only">{BRAND_NAME}</h1>
      {query.isPending ? (
        <HomeSkeleton />
      ) : query.isError ? (
        <HomeMessage text="The homepage couldn't be loaded.">
          <button
            type="button"
            onClick={() => query.refetch()}
            className="rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover transition-colors"
          >
            Try again
          </button>
        </HomeMessage>
      ) : query.data.blocks.length === 0 ? (
        <HomeMessage text="Nothing to show here yet.">
          <Link to="/store" className="font-semibold text-accent hover:underline">
            Browse the store
          </Link>
        </HomeMessage>
      ) : (
        // The blocks are direct children of this div, which is what their alternating `even:` bands count.
        <div>
          {query.data.blocks.map((block) => {
            const Block = blockComponentFor(block.type);
            if (!Block) return null; // a type this frontend doesn't know yet
            return (
              // A block that crashes while rendering disappears on its own; the others stay.
              <ErrorBoundary key={block.id}>
                <Block block={block} />
              </ErrorBoundary>
            );
          })}
        </div>
      )}
    </>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true">
      <div className="mx-auto max-w-page px-4 py-10">
        <HeroSkeleton />
      </div>
      <div className="bg-page-alt">
        <div className="mx-auto max-w-page px-4 py-10">
          <div className="mb-6 h-8 w-56 animate-pulse bg-card" />
          <ProductCarouselSkeleton count={5} />
        </div>
      </div>
    </div>
  );
}

function HomeMessage({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-page flex-col items-center gap-4 px-4 py-20 text-center">
      <p className="text-lg font-semibold">{text}</p>
      {children}
    </div>
  );
}
