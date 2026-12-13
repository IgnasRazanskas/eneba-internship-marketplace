import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Plus } from "lucide-react";

import type { Offer } from "../../api/catalog";
import { addToCart, useCartCount } from "./cart";
import { CartAddedIcon, CartIcon } from "./icons";

type AddToCartButtonProps = {
  offer: Pick<Offer, "id" | "stock">;
  /** "primary" = yellow button, "outline" = bordered (for the less prominent offers). */
  variant?: "primary" | "outline";
  /** Just a "+ cart" icon (phone product rows); the label is still there for screen readers. */
  iconOnly?: boolean;
  className?: string;
};

/** Adds one key of an offer to the cart, then shows the "Added to cart" dialog. */
export function AddToCartButton({ offer, variant = "outline", iconOnly = false, className = "" }: AddToCartButtonProps) {
  const [result, setResult] = useState<"added" | "at-limit" | null>(null);

  const style =
    variant === "primary"
      ? "bg-accent text-on-accent hover:bg-accent-hover transition-colors"
      : "border border-text text-text hover:border-accent hover:bg-outline-hover transition-colors";

  return (
    <>
      <button
        type="button"
        onClick={() => setResult(addToCart(offer.id, offer.stock) ? "added" : "at-limit")}
        aria-label={iconOnly ? "Add to cart" : undefined}
        className={`flex items-center justify-center rounded-button text-sm font-bold ${iconOnly ? "gap-0.5 px-2.5 py-1.5" : "gap-2 px-4 py-2"} ${style} ${className}`}
      >
        {iconOnly && <Plus className="size-4" strokeWidth={3} aria-hidden="true" />}
        <CartIcon className="size-5" />
        {!iconOnly && "Add to cart"}
      </button>
      {result && <AddedToCartDialog atLimit={result === "at-limit"} onClose={() => setResult(null)} />}
    </>
  );
}

/** "Buy now": adds the offer to the cart and goes straight to the cart page. */
export function BuyNowButton({ offer, className = "" }: { offer: Pick<Offer, "id" | "stock">; className?: string }) {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        addToCart(offer.id, offer.stock); // already at the limit? Then the cart simply shows it as it is.
        navigate("/cart");
      }}
      className={`rounded-button bg-accent px-4 py-3 font-bold text-on-accent hover:bg-accent-hover transition-colors ${className}`}
    >
      Buy now
    </button>
  );
}

/**
 * The confirmation after adding to the cart, like Eneba's. A native <dialog> opened with showModal():
 * the browser keeps focus inside it, closes it on Escape and makes the page behind it inert.
 */
function AddedToCartDialog({ atLimit, onClose }: { atLimit: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const count = useCartCount();

  useEffect(() => {
    // The check matters in development, where StrictMode runs effects twice.
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> element itself, not on its content.
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby="added-to-cart-title"
      // m-auto: Tailwind's reset removes the margin browsers use to center a modal dialog.
      className="m-auto w-[min(32rem,calc(100%-2rem))] bg-popover p-0 text-text shadow-2xl shadow-black/50 backdrop:bg-black/60"
    >
      <div className="flex flex-col items-center px-8 py-8 text-center">
        <CartAddedIcon className="size-20 text-text" />
        <h2 id="added-to-cart-title" className="mt-4 text-xl font-extrabold">
          {atLimit ? "Already in your cart" : "Added to cart"}
        </h2>
        <p className="mt-1 text-sm text-text-muted">
          {atLimit ? (
            "You have as many keys of this offer in your cart as you can buy at once."
          ) : (
            <>
              Your cart has <strong className="text-text">{count}</strong> {count === 1 ? "item" : "items"}
            </>
          )}
        </p>

        <div className="mt-6 grid w-full gap-3 sm:grid-cols-2">
          <button
            type="button"
            autoFocus
            onClick={() => ref.current?.close()}
            className="rounded-button bg-accent px-4 py-2.5 font-bold text-on-accent hover:bg-accent-hover transition-colors"
          >
            Continue shopping
          </button>
          <Link
            to="/cart"
            className="rounded-button border border-text px-4 py-2.5 font-bold hover:border-accent hover:bg-outline-hover transition-colors"
          >
            View cart
          </Link>
        </div>
      </div>
    </dialog>
  );
}
