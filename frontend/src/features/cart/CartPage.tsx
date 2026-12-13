import { Link } from "react-router";

import type { CartItem, CartLine, CartQuote } from "../../api/orders";
import { ProductCover } from "../../components/ProductCover";
import { discountPercent, formatPrice } from "../../lib/money";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { authPath } from "../auth/redirect";
import { useCurrentUser } from "../auth/useAuth";
import { removeFromCart } from "./cart";
import { CheckoutOverlay, QuantityStepper } from "./CartControls";
import { CartIcon, InfoIcon, TrashIcon } from "./icons";
import { orderedLines, stockProblem, summarize, useCartQuote } from "./quote";
import { useCheckout } from "./useCheckout";

/** /cart: the cart with current prices and stock, and the way into checkout. */
export function CartPage() {
  useDocumentTitle("Cart");
  const { items, quote } = useCartQuote();

  if (items.length === 0) {
    return <EmptyCart />;
  }

  return (
    <div>

      {quote.isPending ? (
        <CartSkeleton />
      ) : quote.isError ? (
        <div className="bg-checkout-panel p-8 text-center">
          <p className="font-semibold">Couldn't load your cart: {quote.error.message}</p>
          <button
            type="button"
            onClick={() => quote.refetch()}
            className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover transition-colors"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          <section className="bg-checkout-panel p-5" aria-labelledby="cart-heading">
            <h1 id="cart-heading" className="mb-4 text-xl font-extrabold">
              My cart
            </h1>
            <ul className={`flex flex-col gap-3 ${quote.isPlaceholderData ? "opacity-60" : ""}`}>
              {orderedLines(items, quote.data).map((line) => (
                <li key={line.offerId}>
                  <CartLineRow line={line} />
                </li>
              ))}
            </ul>
          </section>

          <div className="flex flex-col gap-6">
            <DeliveryBox />
            <SummaryBox items={items} quote={quote.data} updating={quote.isFetching} />
          </div>
        </div>
      )}
    </div>
  );
}

function CartLineRow({ line }: { line: CartLine }) {
  const problem = stockProblem(line);
  const productPath = `/product/${line.product.slug}`;

  return (
    <article className="flex gap-4 bg-checkout-line p-3">
      <Link to={productPath} className="w-20 shrink-0" tabIndex={-1} aria-hidden="true">
        <ProductCover product={line.product} showName={false} />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-text-muted">
              Sold by <strong className="text-text">{line.seller.name}</strong>
            </p>
            <Link to={productPath} className="font-bold hover:underline">
              {line.product.name}
            </Link>
            <p className="text-xs font-bold uppercase">
              {line.product.platform.label} <span className="text-region">{line.product.region.label}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => removeFromCart(line.offerId)}
            aria-label={`Remove ${line.product.name} from the cart`}
            className="p-1 text-text-muted hover:text-text"
          >
            <TrashIcon className="size-5" />
          </button>
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-text-muted">Digital key</p>
          <QuantityStepper line={line} />
          <div className="text-right">
            {line.oldPriceCents !== null && (
              <p className="text-xs font-semibold">
                <span className="text-text-subtle line-through">{formatPrice(line.oldPriceCents * line.quantity)}</span>{" "}
                <span className="text-discount">-{discountPercent(line.oldPriceCents, line.unitPriceCents)}%</span>
              </p>
            )}
            <p className="font-extrabold">{formatPrice(line.lineTotalCents)}</p>
          </div>
        </div>

        {problem && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {problem}
          </p>
        )}
      </div>
    </article>
  );
}

/** "Where should we deliver your order?": keys go to the account, so checkout needs one. */
function DeliveryBox() {
  const { data: user, isPending } = useCurrentUser();

  return (
    <section className="bg-checkout-panel p-5" aria-labelledby="delivery-heading">
      <h2 id="delivery-heading" className="text-lg font-extrabold">
        Where should we deliver your keys?
      </h2>
      {isPending ? (
        <div className="mt-3 h-12 animate-pulse bg-checkout-line" />
      ) : user ? (
        <p className="mt-2 text-sm text-text-muted">
          To your account <strong className="text-text">{user.email}</strong>. You'll find them under My orders
          right after paying.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-text-muted">
            Keys are delivered to your account. Sign in or create one to check out; your cart stays as it is.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Link
              to={authPath("/login", "/cart")}
              className="rounded-button border border-text py-2 text-center text-sm font-bold hover:border-accent hover:bg-outline-hover transition-colors"
            >
              Sign in
            </Link>
            <Link
              to={authPath("/register", "/cart")}
              className="rounded-button border border-text py-2 text-center text-sm font-bold hover:border-accent hover:bg-outline-hover transition-colors"
            >
              Register
            </Link>
          </div>
        </>
      )}
    </section>
  );
}

function SummaryBox({ items, quote, updating }: { items: CartItem[]; quote: CartQuote; updating: boolean }) {
  const checkout = useCheckout(items);
  const { itemCount, totalCents, blocked } = summarize(orderedLines(items, quote));

  return (
    <section className="bg-checkout-panel" aria-labelledby="summary-heading">
      <div className="p-5">
        <h2 id="summary-heading" className="text-lg font-extrabold">
          Summary
        </h2>
        <button
          type="button"
          onClick={checkout.start}
          disabled={blocked || updating || checkout.isPending}
          className="mt-4 w-full rounded-button bg-accent py-3 font-bold text-on-accent hover:bg-accent-hover transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        >
          {checkout.signedIn ? "Proceed to payment" : "Sign in to check out"}
        </button>
        {checkout.error && (
          <p role="alert" className="mt-3 rounded-field border border-danger/60 bg-danger/15 px-3 py-2 text-sm font-semibold">
            {checkout.error.message}
          </p>
        )}
        <dl className="mt-4 flex justify-between text-sm">
          <dt>
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </dt>
          <dd className="font-semibold">{formatPrice(totalCents)}</dd>
        </dl>
      </div>

      <div className="flex items-baseline justify-between border-t border-border p-5">
        <p className="font-bold">Total</p>
        <p className="text-3xl font-extrabold">{formatPrice(totalCents)}</p>
      </div>

      <p className="flex gap-2 border-t border-border p-5 text-xs text-text-muted">
        <InfoIcon className="size-4 shrink-0" />
        <span>
          You pay on Stripe's secure page. This shop runs in test mode: pay with card{" "}
          <strong className="whitespace-nowrap text-text">4242 4242 4242 4242</strong>, any future date and any CVC.
        </span>
      </p>

      {checkout.redirecting && <CheckoutOverlay />}
    </section>
  );
}

function EmptyCart() {
  return (
    <div className="mx-auto max-w-xl bg-checkout-panel px-6 py-16 text-center">
      <CartIcon className="mx-auto size-14 text-text-muted" />
      <h1 className="mt-4 text-2xl font-extrabold">Your cart is empty</h1>
      <p className="mt-1 text-text-muted">Looks like you haven't picked anything yet.</p>
      <Link
        to="/store"
        className="mt-6 inline-block rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover transition-colors"
      >
        Browse the store
      </Link>
    </div>
  );
}

function CartSkeleton() {
  return (
    <div className="grid animate-pulse gap-6 lg:grid-cols-[1fr_360px]" aria-busy="true" aria-label="Loading your cart">
      <div className="flex flex-col gap-3 bg-checkout-panel p-5">
        <div className="h-6 w-32 bg-checkout-line" />
        <div className="h-28 bg-checkout-line" />
        <div className="h-28 bg-checkout-line" />
      </div>
      <div className="flex flex-col gap-6">
        <div className="h-32 bg-checkout-panel" />
        <div className="h-64 bg-checkout-panel" />
      </div>
    </div>
  );
}
