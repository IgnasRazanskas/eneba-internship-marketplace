import type { ProductDetail } from "../../api/catalog";
import { discountPercent, formatPrice } from "../../lib/money";
import { AddToCartButton, BuyNowButton } from "../cart/AddToCart";

/** The price summary beside the product details: the best offer, buy buttons, and a jump to the full comparison. */
export function PriceBox({ product }: { product: ProductDetail }) {
  const best = product.offers[0];

  if (!best) {
    return (
      <div className="bg-panel p-5">
        <p className="text-xs font-bold text-accent uppercase">Offers</p>
        <p className="mt-2 text-2xl font-extrabold">Out of stock</p>
        <p className="mt-1 text-sm text-text-muted">No seller has keys for this product right now.</p>
      </div>
    );
  }

  const others = product.offers.length - 1;

  return (
    <div className="bg-panel">
      <div className="p-5">
        <p className="text-xs font-bold text-accent uppercase">Best price</p>

        {best.oldPriceCents !== null && (
          <p className="mt-3 text-sm font-semibold">
            <span className="text-text-subtle line-through">{formatPrice(best.oldPriceCents)}</span>{" "}
            <span className="text-discount">-{discountPercent(best.oldPriceCents, best.priceCents)}%</span>
          </p>
        )}
        <p className={`text-4xl font-extrabold ${best.oldPriceCents === null ? "mt-3" : ""}`}>
          {formatPrice(best.priceCents)}
        </p>
        {best.oldPriceCents !== null && (
          <p className="mt-1 text-sm font-semibold text-discount">
            You save {formatPrice(best.oldPriceCents - best.priceCents)}
          </p>
        )}

        <p className="mt-4 text-sm text-text-muted">
          Sold by <strong className="text-text">{best.seller.name}</strong> · {best.seller.rating.toFixed(1)}% positive
        </p>

        <div className="mt-5 flex gap-2">
          <BuyNowButton offer={best} className="flex-1" />
          <AddToCartButton offer={best} />
        </div>
      </div>

      {others > 0 && (
        <a
          href="#offers"
          className="block border-t border-border px-5 py-3 text-center text-sm font-semibold text-accent hover:underline"
        >
          Compare {product.offers.length} offers
        </a>
      )}
    </div>
  );
}
