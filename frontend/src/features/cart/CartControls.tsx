// Pieces shared by the cart page and the header cart popover.
import type { CartLine } from "../../api/orders";
import { Spinner } from "../../components/Spinner";
import { MAX_QUANTITY, setCartQuantity } from "./cart";

/** "− 2 +": one key more or less, between 1 and what the seller has (at most MAX_QUANTITY). */
export function QuantityStepper({ line }: { line: CartLine }) {
  const max = Math.max(1, Math.min(line.stock, MAX_QUANTITY));
  return (
    <div className="flex items-center gap-1" role="group" aria-label={`Quantity of ${line.product.name}`}>
      <button
        type="button"
        onClick={() => setCartQuantity(line.offerId, line.quantity - 1)}
        disabled={line.quantity <= 1}
        aria-label="One less"
        className="size-8 text-lg font-bold hover:text-accent disabled:text-text-subtle"
      >
        −
      </button>
      <span className="w-6 text-center font-bold" aria-live="polite">
        {line.quantity}
      </span>
      <button
        type="button"
        onClick={() => setCartQuantity(line.offerId, line.quantity + 1)}
        disabled={line.quantity >= max}
        aria-label="One more"
        className="size-8 text-lg font-bold hover:text-accent disabled:text-text-subtle"
      >
        +
      </button>
    </div>
  );
}

/** Full-screen "please wait" while the order is created and the browser moves to Stripe (Eneba shows the same). */
export function CheckoutOverlay() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-page/95">
      <Spinner label="Taking you to the secure payment page…" showLabel className="size-16" />
    </div>
  );
}
