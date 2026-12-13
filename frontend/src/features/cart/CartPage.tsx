import { useEffect } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";

import { ApiError } from "../../api/client";
import { quoteCart, startCheckout, type CartItem, type CartLine, type CartQuote } from "../../api/orders";
import { ProductCover } from "../../components/ProductCover";
import { Spinner } from "../../components/Spinner";
import { discountPercent, formatPrice } from "../../lib/money";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { authPath } from "../auth/redirect";
import { useCurrentUser } from "../auth/useAuth";
import { CheckoutSteps } from "../checkout/CheckoutSteps";
import { MAX_QUANTITY, removeFromCart, setCartQuantity, useCart } from "./cart";
import { CartIcon, InfoIcon, TrashIcon } from "./icons";

/** /cart: the cart with current prices and stock, and the way into checkout. */
export function CartPage() {
  useDocumentTitle("Cart");
  const items = useCart();

  const quote = useQuery({
    queryKey: ["cart-quote", items],
    queryFn: ({ signal }) => quoteCart(items, signal),
    enabled: items.length > 0,
    // Keep the lines on screen while a quantity change is being re-priced.
    placeholderData: keepPreviousData,
    staleTime: 10_000, // stock can change; re-check soon
  });

  // Offers that no longer exist can't be bought: take them out of the cart.
  const unavailable = quote.data?.unavailableOfferIds;
  useEffect(() => {
    if (unavailable && unavailable.length > 0) removeFromCart(...unavailable);
  }, [unavailable]);

  if (items.length === 0) {
    return <EmptyCart />;
  }

  return (
    <div>
      <CheckoutSteps current={1} />

      {quote.isPending ? (
        <CartSkeleton />
      ) : quote.isError ? (
        <div className="bg-card p-8 text-center">
          <p className="font-semibold">Couldn't load your cart: {quote.error.message}</p>
          <button
            type="button"
            onClick={() => quote.refetch()}
            className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          <section className="bg-card p-5" aria-labelledby="cart-heading">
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

/** The quoted lines in cart order, with the cart's current quantities (the quote may lag a moment behind). */
function orderedLines(items: CartItem[], quote: CartQuote): CartLine[] {
  const byOffer = new Map(quote.lines.map((line) => [line.offerId, line]));
  return items.flatMap((item) => {
    const line = byOffer.get(item.offerId);
    return line ? [{ ...line, quantity: item.quantity, lineTotalCents: line.unitPriceCents * item.quantity }] : [];
  });
}

/** What stops a line from being bought, if anything. */
function stockProblem(line: CartLine): string | null {
  if (line.stock === 0) return "Out of stock. Remove it to continue.";
  if (line.quantity > line.stock) return `Only ${line.stock} left. Lower the quantity to continue.`;
  return null;
}

function CartLineRow({ line }: { line: CartLine }) {
  const problem = stockProblem(line);
  const maxQuantity = Math.max(1, Math.min(line.stock, MAX_QUANTITY));
  const productPath = `/product/${line.product.slug}`;

  return (
    <article className="flex gap-4 bg-card-hover p-3">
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
          <QuantityStepper line={line} max={maxQuantity} />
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

function QuantityStepper({ line, max }: { line: CartLine; max: number }) {
  const name = line.product.name;
  return (
    <div className="flex items-center gap-1" role="group" aria-label={`Quantity of ${name}`}>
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

/** "Where should we deliver your order?": keys go to the account, so checkout needs one. */
function DeliveryBox() {
  const { data: user, isPending } = useCurrentUser();

  return (
    <section className="bg-card p-5" aria-labelledby="delivery-heading">
      <h2 id="delivery-heading" className="text-lg font-extrabold">
        Where should we deliver your keys?
      </h2>
      {isPending ? (
        <div className="mt-3 h-12 animate-pulse bg-card-hover" />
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
              className="rounded-button border border-text py-2 text-center text-sm font-bold hover:bg-text hover:text-card"
            >
              Sign in
            </Link>
            <Link
              to={authPath("/register", "/cart")}
              className="rounded-button border border-text py-2 text-center text-sm font-bold hover:bg-text hover:text-card"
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
  const { data: user } = useCurrentUser();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const checkout = useMutation({
    mutationFn: () => startCheckout(items),
    // Leave for Stripe's payment page. The overlay below stays up while the browser navigates.
    onSuccess: ({ checkoutUrl }) => window.location.assign(checkoutUrl),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        queryClient.invalidateQueries({ queryKey: ["cart-quote"] }); // show the new stock
      }
      if (error instanceof ApiError && error.status === 401) {
        queryClient.invalidateQueries({ queryKey: ["auth", "me"] }); // the session ended meanwhile
      }
    },
  });

  const lines = orderedLines(items, quote);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const totalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const blocked = lines.some((line) => stockProblem(line) !== null);

  function handleCheckout() {
    if (!user) {
      navigate(authPath("/login", "/cart"));
      return;
    }
    checkout.mutate();
  }

  return (
    <section className="bg-card" aria-labelledby="summary-heading">
      <div className="p-5">
        <h2 id="summary-heading" className="text-lg font-extrabold">
          Summary
        </h2>
        <button
          type="button"
          onClick={handleCheckout}
          disabled={blocked || updating || checkout.isPending}
          className="mt-4 w-full rounded-button bg-accent py-3 font-bold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {user ? "Proceed to payment" : "Sign in to check out"}
        </button>
        {checkout.isError && (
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

      {(checkout.isPending || checkout.isSuccess) && <RedirectingOverlay />}
    </section>
  );
}

/** Full-screen "please wait" while the order is created and the browser moves to Stripe (Eneba shows the same). */
function RedirectingOverlay() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-page/95">
      <Spinner label="Taking you to the secure payment page…" showLabel className="size-16" />
    </div>
  );
}

function EmptyCart() {
  return (
    <div className="mx-auto max-w-xl bg-card px-6 py-16 text-center">
      <CartIcon className="mx-auto size-14 text-text-muted" />
      <h1 className="mt-4 text-2xl font-extrabold">Your cart is empty</h1>
      <p className="mt-1 text-text-muted">Looks like you haven't picked anything yet.</p>
      <Link
        to="/store"
        className="mt-6 inline-block rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover"
      >
        Browse the store
      </Link>
    </div>
  );
}

function CartSkeleton() {
  return (
    <div className="grid animate-pulse gap-6 lg:grid-cols-[1fr_360px]" aria-busy="true" aria-label="Loading your cart">
      <div className="flex flex-col gap-3 bg-card p-5">
        <div className="h-6 w-32 bg-card-hover" />
        <div className="h-28 bg-card-hover" />
        <div className="h-28 bg-card-hover" />
      </div>
      <div className="flex flex-col gap-6">
        <div className="h-32 bg-card" />
        <div className="h-64 bg-card" />
      </div>
    </div>
  );
}
