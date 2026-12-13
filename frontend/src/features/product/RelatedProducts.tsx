import { useQuery } from "@tanstack/react-query";

import { fetchRelatedProducts } from "../../api/catalog";
import { ProductCard, ProductCardSkeleton } from "../store/ProductCard";

const gridClass = "grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4";

/**
 * "You might also like": similar products, loaded separately from the product itself so a slow or failed
 * request never holds up the rest of the page. On error the section quietly disappears; it's optional.
 */
export function RelatedProducts({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ["product", slug, "related"],
    queryFn: ({ signal }) => fetchRelatedProducts(slug, signal),
  });

  if (query.isError || query.data?.items.length === 0) return null;

  return (
    <section aria-labelledby="related-heading">
      <h2 id="related-heading" className="mb-4 text-xl font-extrabold">
        You might also like
      </h2>

      {query.isPending ? (
        <div className={gridClass}>
          {Array.from({ length: 4 }, (_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <ul className={gridClass}>
          {query.data.items.map((product) => (
            <li key={product.id} className="flex">
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
