import { Link } from "react-router";

import type { ProductSummary } from "../../api/catalog";
import { ProductCover } from "../../components/ProductCover";
import { discountPercent, formatPrice } from "../../lib/money";

export function ProductCard({ product }: { product: ProductSummary }) {
  const href = `/product/${product.slug}`;

  return (
    <article className="flex w-full flex-col rounded-card border border-transparent bg-card transition-colors hover:border-border-strong">
      <Link to={href} className="relative block" tabIndex={-1} aria-hidden="true">
        <ProductCover product={product} />
        <span className="absolute inset-x-0 bottom-0 bg-card/80 py-1 text-center text-xs font-semibold">
          {product.platform.label}
        </span>
      </Link>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link to={href} className="line-clamp-2 min-h-10 text-sm font-bold hover:underline">
          {product.name}
        </Link>
        <span className="text-xs font-bold text-region uppercase">{product.region.label}</span>

        <PriceBlock product={product} />

        <Link
          to={href}
          className="mt-3 rounded-button border border-text py-2 text-center text-sm font-bold hover:bg-text hover:text-card"
        >
          View offers
        </Link>
      </div>
    </article>
  );
}

function PriceBlock({ product }: { product: ProductSummary }) {
  const price = product.minPriceCents;
  const oldPrice = product.minOldPriceCents;

  if (price === null) {
    return <p className="mt-2 text-sm font-semibold text-text-subtle">Out of stock</p>;
  }

  return (
    <div className="mt-2">
      <p className="flex items-center gap-2 text-xs text-text-muted">
        From
        {oldPrice !== null && (
          <>
            <span className="line-through">{formatPrice(oldPrice)}</span>
            <span className="font-bold text-discount">-{discountPercent(oldPrice, price)}%</span>
          </>
        )}
      </p>
      <p className="text-xl font-extrabold">{formatPrice(price)}</p>
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="animate-pulse rounded-card bg-card" aria-hidden="true">
      <div className="aspect-[3/4] w-full bg-card-hover" />
      <div className="flex flex-col gap-2 p-3">
        <div className="h-4 w-4/5 bg-card-hover" />
        <div className="h-3 w-1/3 bg-card-hover" />
        <div className="mt-2 h-6 w-1/2 bg-card-hover" />
        <div className="mt-3 h-9 w-full bg-card-hover" />
      </div>
    </div>
  );
}
