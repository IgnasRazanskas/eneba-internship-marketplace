import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";

import { fetchProduct } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { ProductCover } from "../../components/ProductCover";
import { discountPercent, formatPrice } from "../../lib/money";
import { NotFoundPage } from "../NotFoundPage";

/**
 * Basic product page: details + seller offers. The full design and the buying flow come
 * in later phases; for now it exists so store cards don't link to a dead page.
 */
export function ProductPage() {
  const { slug = "" } = useParams();
  const query = useQuery({
    queryKey: ["product", slug],
    queryFn: ({ signal }) => fetchProduct(slug, signal),
  });

  if (query.isPending) {
    return <div className="h-96 animate-pulse rounded-card bg-card" />;
  }
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundPage />;
    return <p className="rounded-card bg-card p-8 text-center">Couldn't load product: {query.error.message}</p>;
  }

  const product = query.data;

  return (
    <div>
      <Link to="/store" className="text-sm font-semibold text-text-muted hover:text-text">
        ← Back to store
      </Link>

      <div className="mt-4 grid gap-8 md:grid-cols-[280px_1fr]">
        <ProductCover product={product} className="rounded-card" />

        <div>
          <h1 className="text-3xl font-extrabold">{product.name}</h1>
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Fact label="Platform" value={product.platform.label} />
            <Fact label="Region" value={product.region.label} />
            <Fact label="Type" value={product.type.label} />
            {product.genre && <Fact label="Genre" value={product.genre} />}
            {product.releaseDate && <Fact label="Released" value={product.releaseDate} />}
          </dl>
          <p className="mt-4 max-w-2xl text-text-muted">{product.description}</p>
        </div>
      </div>

      <section className="mt-10">
        <h2 className="mb-4 text-2xl font-extrabold">
          Offers <span className="text-text-subtle">({product.offers.length})</span>
        </h2>

        {product.offers.length === 0 ? (
          <p className="rounded-card bg-card p-6 text-text-muted">This product is currently out of stock.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {product.offers.map((offer) => (
              <li key={offer.id} className="flex flex-wrap items-center gap-4 rounded-card bg-card p-4">
                <div className="min-w-40 flex-1">
                  <p className="font-bold">{offer.seller.name}</p>
                  <p className="text-xs text-text-muted">{offer.seller.rating}% positive feedback</p>
                </div>
                <p className="text-sm text-text-muted">{offer.stock} in stock</p>
                <div className="text-right">
                  {offer.oldPriceCents !== null && (
                    <p className="text-xs text-text-muted">
                      <span className="line-through">{formatPrice(offer.oldPriceCents)}</span>{" "}
                      <span className="font-bold text-discount">
                        -{discountPercent(offer.oldPriceCents, offer.priceCents)}%
                      </span>
                    </p>
                  )}
                  <p className="text-xl font-extrabold">{formatPrice(offer.priceCents)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-text-subtle">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
