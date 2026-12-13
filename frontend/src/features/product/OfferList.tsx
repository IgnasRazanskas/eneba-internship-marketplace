import type { Offer, Seller } from "../../api/catalog";
import { hashToHue } from "../../lib/hashHue";
import { discountPercent, formatPrice } from "../../lib/money";
import { AddToCartButton } from "../cart/AddToCart";
import { StarIcon } from "./icons";

/** At or below this many keys an offer shows "Only N left" instead of the plain stock count. */
const LOW_STOCK = 5;

/**
 * All in-stock offers for a product, for comparing sellers. The API sends them cheapest first,
 * so the first one is pulled out as the best price and the rest show how much more they cost.
 */
export function OfferList({ offers }: { offers: Offer[] }) {
  if (offers.length === 0) {
    return (
      <section id="offers" className="scroll-mt-4">
        <h2 className="mb-4 text-xl font-extrabold">Offers</h2>
        <p className="bg-card p-6 text-text-muted">
          No seller has this product in stock right now. Check back later or browse similar products below.
        </p>
      </section>
    );
  }

  const [best, ...others] = offers;

  return (
    <section id="offers" className="scroll-mt-4" aria-label="Offers from sellers">
      <h2 className="mb-4 text-xl font-extrabold">Best price</h2>
      <OfferRow offer={best} isBest />

      {others.length > 0 && (
        <>
          <h2 className="mt-8 mb-4 text-xl font-extrabold">
            <span className="text-region">{others.length}</span> other {others.length === 1 ? "offer" : "offers"}
          </h2>
          <ul className="flex flex-col gap-2">
            {others.map((offer) => (
              <li key={offer.id}>
                <OfferRow offer={offer} priceAboveBest={offer.priceCents - best.priceCents} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

type OfferRowProps = {
  offer: Offer;
  isBest?: boolean;
  /** How many cents more than the best offer; shown so buyers don't have to do the math. */
  priceAboveBest?: number;
};

function OfferRow({ offer, isBest = false, priceAboveBest = 0 }: OfferRowProps) {
  return (
    <article
      className={`flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-5 ${
        isBest ? "border border-accent bg-card" : "bg-offer transition-colors hover:bg-offer-hover"
      }`}
    >
      <SellerInfo seller={offer.seller} />

      <Stock count={offer.stock} />

      <div className="ml-auto text-right">
        {offer.oldPriceCents !== null && (
          <p className="text-xs font-semibold">
            <span className="text-text-subtle line-through">{formatPrice(offer.oldPriceCents)}</span>{" "}
            <span className="text-discount">-{discountPercent(offer.oldPriceCents, offer.priceCents)}%</span>
          </p>
        )}
        <p className="text-xl font-extrabold">{formatPrice(offer.priceCents)}</p>
        {isBest ? (
          <p className="mt-1 inline-block rounded-full border border-discount px-2 text-xs font-bold text-discount">
            Lowest price
          </p>
        ) : (
          priceAboveBest > 0 && (
            <p className="text-xs text-text-subtle">+{formatPrice(priceAboveBest)} vs best price</p>
          )
        )}
      </div>

      <AddToCartButton offer={offer} variant={isBest ? "primary" : "outline"} className="w-full sm:w-auto" />
    </article>
  );
}

function SellerInfo({ seller }: { seller: Seller }) {
  return (
    <div className="flex min-w-48 flex-1 items-center gap-3">
      <SellerAvatar name={seller.name} />
      <div>
        <p className="font-semibold">{seller.name}</p>
        <p className="flex items-center gap-1 text-xs whitespace-nowrap text-text-muted">
          <StarIcon className="size-3.5 text-accent" />
          <strong className="text-text">{seller.rating.toFixed(1)}%</strong> positive feedback
        </p>
      </div>
    </div>
  );
}

/** Sellers have no logos, so each gets a colored circle with its initials, like the generated covers. */
function SellerAvatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  const hue = hashToHue(name);

  return (
    <span
      className="flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-text"
      style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 50%), hsl(${(hue + 50) % 360} 70% 32%))` }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

function Stock({ count }: { count: number }) {
  if (count <= LOW_STOCK) {
    return <p className="text-sm font-semibold text-accent">Only {count} left</p>;
  }
  return <p className="text-sm text-text-muted">{count} in stock</p>;
}
