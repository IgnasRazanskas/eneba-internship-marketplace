import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { fetchRelatedProducts, type ProductSummary } from "../../api/catalog";
import { ProductCover } from "../../components/ProductCover";
import { formatPrice } from "../../lib/money";
import { ProductCard, ProductCardSkeleton } from "../store/ProductCard";

const gridClass = "grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4";

/** Similar products, in stock, most similar first. One request, shared by the components below. */
function useRelatedProducts(slug: string) {
  return useQuery({
    queryKey: ["product", slug, "related"],
    queryFn: ({ signal }) => fetchRelatedProducts(slug, signal),
  });
}

type Props = {
  slug: string;
  /** Leave out the first products (they are already listed beside a sold-out product's box). */
  skip?: number;
  /** At most this many cards. */
  limit?: number;
};

/**
 * "You might also like": similar products, loaded separately from the product itself so a slow or failed
 * request never holds up the rest of the page. On error the section quietly disappears; it's optional.
 */
export function RelatedProducts({ slug, skip = 0, limit }: Props) {
  const query = useRelatedProducts(slug);
  const items = query.data?.items.slice(skip, limit === undefined ? undefined : skip + limit);

  if (query.isError || items?.length === 0) return null;

  return (
    <section aria-labelledby="related-heading">
      <h2 id="related-heading" className="mb-4 text-xl font-extrabold">
        {skip > 0 ? "More like this" : "You might also like"}
      </h2>

      {items === undefined ? (
        <div className={gridClass}>
          {Array.from({ length: 4 }, (_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <ul className={gridClass}>
          {items.map((product) => (
            <li key={product.id} className="flex">
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The first few similar products as compact rows, for the side column next to a sold-out product. */
export function RelatedList({ slug, count }: { slug: string; count: number }) {
  const query = useRelatedProducts(slug);
  const items = query.data?.items.slice(0, count);

  if (query.isError || items?.length === 0) return null;

  return (
    <section className="mt-6" aria-labelledby="related-list-heading">
      <h2 id="related-list-heading" className="text-lg font-extrabold">
        You might also like these products:
      </h2>
      <p className="mt-1 text-sm text-text-muted">Similar products that are in stock right now</p>

      {items === undefined ? (
        <div className="mt-4 flex animate-pulse flex-col gap-2" aria-busy="true" aria-label="Loading similar products">
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="h-32 bg-card" />
          ))}
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {items.map((product) => (
            <li key={product.id}>
              <RelatedRow product={product} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RelatedRow({ product }: { product: ProductSummary }) {
  return (
    <Link
      to={`/product/${product.slug}`}
      className="flex gap-3 border border-transparent bg-card p-2 transition-colors hover:border-border-strong"
    >
      <span className="w-20 shrink-0">
        <ProductCover product={product} showName={false} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="line-clamp-2 text-sm font-bold">{product.name}</span>
        <span className="mt-1 text-xs font-bold text-region uppercase">{product.region.label}</span>
        {product.minPriceCents !== null && (
          <span className="mt-auto">
            <span className="block text-xs text-text-muted">From</span>
            <span className="text-lg font-extrabold">{formatPrice(product.minPriceCents)}</span>
          </span>
        )}
      </span>
    </Link>
  );
}
