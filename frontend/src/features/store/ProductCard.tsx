import { Link } from "react-router";
import { Frown } from "lucide-react";

import type { ProductSummary } from "../../api/catalog";
import { ProductCover } from "../../components/ProductCover";
import { discountPercent, formatPrice } from "../../lib/money";
import { AddToCartButton } from "../cart/AddToCart";

/**
 * A product in a grid or carousel. Like Eneba's, the buttons are hidden at first: on hover (or when
 * keyboard focus is inside the card) the info panel slides up over the cover and "Add to cart"
 * (one key of the cheapest offer) and "View offers" appear under it. On touch screens, which have no hover,
 * a tap on the card opens the product page, where the same buttons are.
 * A sold-out product is tinted, says "Sold out" instead of a price and has no buttons to reveal.
 */
export function ProductCard({ product }: { product: ProductSummary }) {
  const href = `/product/${product.slug}`;
  const offer = product.bestOffer;
  const price = product.minPriceCents;
  const soldOut = offer === null || price === null; // TypeScript narrows both through this const

  // How far the panel moves up = the height of the button area below it (h-9 buttons, gap-2, pb-3):
  // 36 + 8 + 36 + 12 = 92px = translate-y-23.
  const reveal = soldOut ? "" : "group-hover:-translate-y-23 group-focus-within:-translate-y-23";

  return (
    <article className="group relative flex w-full flex-col overflow-hidden rounded-card bg-card">
      <Link to={href} className="relative block" tabIndex={-1} aria-hidden="true">
        <ProductCover product={product} />
        <CoverHoverShade />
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

        {soldOut ? (
          <SoldOutLabel className="mt-3" />
        ) : (
          <>
            <PriceBlock price={price} oldPrice={product.minOldPriceCents} />

            {/* Just below the panel, so the card's overflow-hidden clips it until the panel slides up. */}
            <div className="absolute inset-x-0 top-full flex flex-col gap-2 bg-card px-3 pb-3">
              <AddToCartButton offer={offer} variant="primary" className="h-9 w-full py-0" />
              <Link
                to={href}
                className="flex h-9 items-center justify-center rounded-button border border-text text-sm font-bold hover:border-accent hover:bg-outline-hover transition-colors"
              >
                View offers
              </Link>
            </div>
          </>
        )}
      </div>

      {/* Sold out: the whole card is tinted with the page color. Clicks pass through to the links. */}
      {soldOut && <span className="pointer-events-none absolute inset-0 bg-page/45" aria-hidden="true" />}
    </article>
  );
}

function PriceBlock({ price, oldPrice }: { price: number; oldPrice: number | null }) {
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

/**
 * The phone version of a product card (store list below the sm breakpoint), like Eneba's: a full-width
 * row with the cover on the left, name, region and price on the right, and a "+ cart" button. Phones
 * have no hover, so nothing is hidden; a sold-out product is tinted the same way as the card.
 */
export function ProductRowCard({ product }: { product: ProductSummary }) {
  const href = `/product/${product.slug}`;
  const offer = product.bestOffer;
  const price = product.minPriceCents;
  const soldOut = offer === null || price === null; // TypeScript narrows both through this const

  return (
    <article className="group relative flex w-full gap-3 bg-card p-3">
      <Link to={href} className="relative w-24 shrink-0 self-start" tabIndex={-1} aria-hidden="true">
        <ProductCover product={product} showName={false} />
        <CoverHoverShade />
        <span className="absolute inset-x-0 bottom-0 bg-card/80 py-0.5 text-center text-xs font-semibold">
          {product.platform.label}
        </span>
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link to={href} className="line-clamp-2 text-sm font-bold hover:underline">
          {product.name}
        </Link>
        <span className="text-xs font-bold text-region uppercase">{product.region.label}</span>

        <div className="mt-auto flex items-end justify-between gap-2">
          {soldOut ? (
            <SoldOutLabel />
          ) : (
            <>
              <PriceBlock price={price} oldPrice={product.minOldPriceCents} />
              <AddToCartButton offer={offer} iconOnly />
            </>
          )}
        </div>
      </div>

      {soldOut && <span className="pointer-events-none absolute inset-0 bg-page/45" aria-hidden="true" />}
    </article>
  );
}

export function ProductRowCardSkeleton() {
  return (
    <div className="flex animate-pulse gap-3 bg-card p-3" aria-hidden="true">
      <div className="aspect-[3/4] w-24 shrink-0 bg-card-hover" />
      <div className="flex flex-1 flex-col gap-2">
        <div className="h-4 w-4/5 bg-card-hover" />
        <div className="h-3 w-1/3 bg-card-hover" />
        <div className="mt-auto h-6 w-1/2 bg-card-hover" />
      </div>
    </div>
  );
}

/** A sad face in a square and "Sold out", in place of a price. */
function SoldOutLabel({ className = "" }: { className?: string }) {
  return (
    <p className={`flex items-center gap-2 font-semibold ${className}`}>
      <span className="flex size-7 items-center justify-center rounded-md border-2 border-text">
        <Frown className="size-5" aria-hidden="true" />
      </span>
      Sold out
    </p>
  );
}

/** Darkens the cover a little while the card (a `group`) is hovered, fading in and out. */
export function CoverHoverShade() {
  return (
    <span
      className="pointer-events-none absolute inset-0 bg-cover-hover opacity-0 transition-opacity group-hover:opacity-100"
      aria-hidden="true"
    />
  );
}
