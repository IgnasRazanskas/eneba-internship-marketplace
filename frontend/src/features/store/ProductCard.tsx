import { Link } from "react-router";

import type { ProductSummary } from "../../api/catalog";
import { ProductCover } from "../../components/ProductCover";
import { discountPercent, formatPrice } from "../../lib/money";
import { AddToCartButton } from "../cart/AddToCart";

/**
 * A product in a grid or carousel. Like Eneba's, the buttons are hidden at first: on hover (or when
 * keyboard focus is inside the card) the info panel slides up over the cover and "View offers" and
 * "Add to cart" (one key of the cheapest offer) appear under it. On touch screens, which have no hover,
 * a tap on the card opens the product page, where the same buttons are.
 */
export function ProductCard({ product }: { product: ProductSummary }) {
  const href = `/product/${product.slug}`;
  const offer = product.bestOffer;

  // How far the panel moves up = the height of the button area below it (h-9 buttons, gap-2, pb-3):
  // two buttons 36 + 8 + 36 + 12 = 92px = translate-y-23; just "View offers" 36 + 12 = 48px = translate-y-12.
  const reveal = offer
    ? "group-hover:-translate-y-23 group-focus-within:-translate-y-23"
    : "group-hover:-translate-y-12 group-focus-within:-translate-y-12";

  return (
    <article className="group flex w-full flex-col overflow-hidden rounded-card border border-transparent bg-card transition-colors hover:border-border-strong">
      <Link to={href} className="block" tabIndex={-1} aria-hidden="true">
        <ProductCover product={product} />
      </Link>

      <div className={`relative flex flex-1 flex-col gap-1 bg-card p-3 transition-transform duration-200 ${reveal}`}>
        {/* The platform strip sits on top of the panel, over the cover's bottom edge, so it moves up with it. */}
        <span className="absolute inset-x-0 bottom-full bg-card/80 py-1 text-center text-xs font-semibold">
          {product.platform.label}
        </span>
        <Link to={href} className="line-clamp-2 min-h-10 text-sm font-bold hover:underline">
          {product.name}
        </Link>
        <span className="text-xs font-bold text-region uppercase">{product.region.label}</span>

        <PriceBlock product={product} />

        {/* Just below the panel, so the card's overflow-hidden clips it until the panel slides up. */}
        <div className="absolute inset-x-0 top-full flex flex-col gap-2 bg-card px-3 pb-3">
          <Link
            to={href}
            className="flex h-9 items-center justify-center rounded-button border border-text text-sm font-bold hover:border-accent hover:bg-outline-hover transition-colors"
          >
            View offers
          </Link>
          {offer && <AddToCartButton offer={offer} variant="primary" className="h-9 w-full py-0" />}
        </div>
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
      </div>
    </div>
  );
}
