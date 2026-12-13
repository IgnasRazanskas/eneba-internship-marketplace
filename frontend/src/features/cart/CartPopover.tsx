import { useId } from "react";
import { Link } from "react-router";
import { X } from "lucide-react";

import type { CartItem, CartLine, CartQuote } from "../../api/orders";
import { PageOverlay } from "../../components/PageOverlay";
import { ProductCover } from "../../components/ProductCover";
import { formatPrice } from "../../lib/money";
import { usePopover } from "../../lib/usePopover";
import { removeFromCart, useCartCount } from "./cart";
import { CheckoutOverlay, QuantityStepper } from "./CartControls";
import { CartIcon, TrashIcon } from "./icons";
import { orderedLines, stockProblem, summarize, useCartQuote } from "./quote";
import { useCheckout } from "./useCheckout";

/**
 * The header cart icon with a badge counting the keys. On wide screens a click opens the cart in a panel
 * under the icon (like Eneba's), where quantities can be changed, without leaving the page. On phones and
 * tablets the icon simply links to the cart page.
 */
export function CartPopover() {
  const { open, setOpen, containerRef, buttonRef } = usePopover();
  const panelId = useId();
  const count = useCartCount();
  const label = count === 0 ? "Cart, empty" : `Cart, ${count} ${count === 1 ? "item" : "items"}`;

  return (
    // z-50 while open: the icon and the panel stay above the overlay that darkens the rest of the page.
    <div ref={containerRef} className={`relative shrink-0 ${open ? "z-50" : ""}`}>
      {open && <PageOverlay onClose={() => setOpen(false)} />}

      <Link to="/cart" aria-label={label} className="relative block p-1 hover:text-accent lg:hidden">
        <CartIconWithCount count={count} />
      </Link>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        className={`relative hidden p-1 hover:text-accent lg:block ${open ? "text-accent" : ""}`}
      >
        <CartIconWithCount count={count} />
      </button>

      {open && <CartPanel id={panelId} onClose={() => setOpen(false)} />}
    </div>
  );
}

function CartIconWithCount({ count }: { count: number }) {
  return (
    <>
      <CartIcon className="size-7" />
      {count > 0 && (
        <span
          className="absolute -top-0.5 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1 text-xs font-bold text-text"
          aria-hidden="true"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </>
  );
}

function CartPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const headingId = useId();
  const { items, quote } = useCartQuote();

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="absolute top-full right-0 z-50 mt-3 w-[min(24rem,calc(100vw-1.5rem))] bg-surface shadow-2xl shadow-black/50"
    >
      <div className="flex items-center justify-between px-5 pt-4 pb-3">
        <h2 id={headingId} className="text-xl font-extrabold">
          My cart
        </h2>
        <button type="button" onClick={onClose} aria-label="Close cart" className="p-1 hover:text-accent">
          <X className="size-6" aria-hidden="true" />
        </button>
      </div>

      {items.length === 0 ? (
        <div className="px-5 pt-4 pb-8 text-center">
          <CartIcon className="mx-auto size-12 text-text-muted" />
          <p className="mt-3 font-bold">Your cart is empty</p>
          <Link
            to="/store"
            onClick={onClose}
            className="mt-4 inline-block rounded-button bg-accent px-5 py-2 text-sm font-bold text-on-accent hover:bg-accent-hover transition-colors"
          >
            Browse the store
          </Link>
        </div>
      ) : quote.isPending ? (
        <div className="flex animate-pulse flex-col gap-3 px-5 pb-5" aria-busy="true" aria-label="Loading your cart">
          <div className="h-24 bg-field" />
          <div className="h-12 bg-field" />
        </div>
      ) : quote.isError ? (
        <div className="px-5 pb-5 text-sm">
          <p className="font-semibold">Couldn't load your cart: {quote.error.message}</p>
          <button type="button" onClick={() => quote.refetch()} className="mt-2 font-bold text-accent hover:underline">
            Try again
          </button>
        </div>
      ) : (
        <CartPanelContent items={items} quote={quote.data} updating={quote.isFetching} onClose={onClose} />
      )}
    </section>
  );
}

type ContentProps = { items: CartItem[]; quote: CartQuote; updating: boolean; onClose: () => void };

function CartPanelContent({ items, quote, updating, onClose }: ContentProps) {
  const checkout = useCheckout(items);
  const lines = orderedLines(items, quote);
  const { totalCents, blocked } = summarize(lines);

  return (
    <>
      <ul className={`max-h-[50vh] overflow-y-auto border-t border-border ${updating ? "opacity-60" : ""}`}>
        {lines.map((line) => (
          <li key={line.offerId} className="border-b border-border">
            <PanelLine line={line} onNavigate={onClose} />
          </li>
        ))}
      </ul>

      <div className="px-5 py-4">
        <div className="flex items-baseline justify-between">
          <p className="font-bold">Total</p>
          <p className="text-3xl font-extrabold">{formatPrice(totalCents)}</p>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <Link
            to="/cart"
            onClick={onClose}
            className="rounded-button bg-accent py-2.5 text-center font-bold text-on-accent hover:bg-accent-hover transition-colors"
          >
            View cart
          </Link>
          <button
            type="button"
            onClick={checkout.start}
            disabled={blocked || updating || checkout.isPending}
            className="rounded-button border border-text py-2.5 font-bold hover:border-accent hover:bg-outline-hover transition-colors disabled:cursor-not-allowed disabled:border-text disabled:bg-transparent disabled:opacity-60"
          >
            {checkout.signedIn ? "Check out now" : "Sign in to check out"}
          </button>
        </div>

        {checkout.error && (
          <p role="alert" className="mt-3 rounded-field border border-danger/60 bg-danger/15 px-3 py-2 text-sm font-semibold">
            {checkout.error.message}
          </p>
        )}
      </div>

      {checkout.redirecting && <CheckoutOverlay />}
    </>
  );
}

function PanelLine({ line, onNavigate }: { line: CartLine; onNavigate: () => void }) {
  const problem = stockProblem(line);
  const productPath = `/product/${line.product.slug}`;

  return (
    <article className="flex gap-3 px-5 py-3">
      <Link to={productPath} onClick={onNavigate} className="w-14 shrink-0" tabIndex={-1} aria-hidden="true">
        <ProductCover product={line.product} showName={false} />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-text-muted">
              Sold by <strong className="text-text">{line.seller.name}</strong>
            </p>
            <Link to={productPath} onClick={onNavigate} className="line-clamp-2 text-sm font-bold hover:underline">
              {line.product.name}
            </Link>
            <p className="text-xs text-text-muted">Digital key</p>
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

        <div className="flex items-center justify-between gap-2">
          <QuantityStepper line={line} />
          <p className="font-extrabold">{formatPrice(line.lineTotalCents)}</p>
        </div>

        {problem && (
          <p role="alert" className="text-xs font-semibold text-danger">
            {problem}
          </p>
        )}
      </div>
    </article>
  );
}
