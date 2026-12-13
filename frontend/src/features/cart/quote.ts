// The cart priced by the server, shared by the cart page and the header cart popover (same query key, so
// both show the same numbers and share the cache).
import { useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { quoteCart, type CartItem, type CartLine, type CartQuote } from "../../api/orders";
import { removeFromCart, useCart } from "./cart";

/** The cart's items and their quote. `enabled: false` skips the request (e.g. while the popover is closed). */
export function useCartQuote(enabled = true) {
  const items = useCart();

  const quote = useQuery({
    queryKey: ["cart-quote", items],
    queryFn: ({ signal }) => quoteCart(items, signal),
    enabled: enabled && items.length > 0,
    // Keep the lines on screen while a quantity change is being re-priced.
    placeholderData: keepPreviousData,
    staleTime: 10_000, // stock can change; re-check soon
  });

  // Offers that no longer exist can't be bought: take them out of the cart.
  const unavailable = quote.data?.unavailableOfferIds;
  useEffect(() => {
    if (unavailable && unavailable.length > 0) removeFromCart(...unavailable);
  }, [unavailable]);

  return { items, quote };
}

/** The quoted lines in cart order, with the cart's current quantities (the quote may lag a moment behind). */
export function orderedLines(items: CartItem[], quote: CartQuote): CartLine[] {
  const byOffer = new Map(quote.lines.map((line) => [line.offerId, line]));
  return items.flatMap((item) => {
    const line = byOffer.get(item.offerId);
    return line ? [{ ...line, quantity: item.quantity, lineTotalCents: line.unitPriceCents * item.quantity }] : [];
  });
}

/** What stops a line from being bought, if anything. */
export function stockProblem(line: CartLine): string | null {
  if (line.stock === 0) return "Out of stock. Remove it to continue.";
  if (line.quantity > line.stock) return `Only ${line.stock} left. Lower the quantity to continue.`;
  return null;
}

/** Item count, total and whether any line blocks checkout. */
export function summarize(lines: CartLine[]) {
  return {
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
    blocked: lines.some((line) => stockProblem(line) !== null),
  };
}
