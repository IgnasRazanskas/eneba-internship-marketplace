// The shopping cart, kept in localStorage so it works for guests and survives reloads.
// It stores only offer ids and quantities: names, prices and stock are always fetched fresh from the
// API (POST /api/cart/quote), and checkout prices everything again on the server.
//
// Components read it with useCart(); useSyncExternalStore re-renders them whenever the cart changes,
// in this tab or in another one (the browser's "storage" event).
import { useSyncExternalStore } from "react";

import type { CartItem } from "../../api/orders";

/** Most keys of one offer per order. The API enforces the same limit (maxQuantity in orders/model.go). */
export const MAX_QUANTITY = 10;

const STORAGE_KEY = "keyhub.cart";

let items: CartItem[] = load();
const listeners = new Set<() => void>();

function load(): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isCartItem) : [];
  } catch {
    return []; // unreadable or edited by hand: start with an empty cart rather than crash
  }
}

function isCartItem(value: unknown): value is CartItem {
  const item = value as CartItem;
  return (
    typeof item === "object" &&
    item !== null &&
    Number.isInteger(item.offerId) &&
    item.offerId > 0 &&
    Number.isInteger(item.quantity) &&
    item.quantity >= 1 &&
    item.quantity <= MAX_QUANTITY
  );
}

function save(next: CartItem[]) {
  items = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled (some private modes): the cart still works until the tab closes.
  }
  listeners.forEach((notify) => notify());
}

// Another tab changed the cart: take over its version.
window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEY) {
    items = load();
    listeners.forEach((notify) => notify());
  }
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The cart lines, in the order they were added. */
export function useCart(): CartItem[] {
  return useSyncExternalStore(subscribe, () => items);
}

/** How many keys are in the cart (the header badge). */
export function useCartCount(): number {
  return useCart().reduce((sum, item) => sum + item.quantity, 0);
}

/**
 * Adds one key of an offer, up to `limit` (the offer's stock, capped at MAX_QUANTITY).
 * Returns false when the cart already holds that many, so the caller can say so.
 */
export function addToCart(offerId: number, limit: number): boolean {
  const max = Math.min(limit, MAX_QUANTITY);
  const existing = items.find((item) => item.offerId === offerId);
  if (existing) {
    if (existing.quantity >= max) return false;
    save(items.map((item) => (item.offerId === offerId ? { ...item, quantity: item.quantity + 1 } : item)));
    return true;
  }
  if (max < 1) return false;
  save([...items, { offerId, quantity: 1 }]);
  return true;
}

export function setCartQuantity(offerId: number, quantity: number) {
  const clamped = Math.max(1, Math.min(quantity, MAX_QUANTITY));
  save(items.map((item) => (item.offerId === offerId ? { ...item, quantity: clamped } : item)));
}

export function removeFromCart(...offerIds: number[]) {
  save(items.filter((item) => !offerIds.includes(item.offerId)));
}

export function clearCart() {
  save([]);
}
