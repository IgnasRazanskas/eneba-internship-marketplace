// Types and calls for the cart, checkout and order endpoints. Shapes mirror backend/internal/orders/model.go.
import { apiGet, apiPost } from "./client";
import type { Option, Seller } from "./catalog";

/** A cart line as the browser stores it: which offer and how many. Prices always come from the server. */
export type CartItem = {
  offerId: number;
  quantity: number;
};

export type ProductRef = {
  slug: string;
  name: string;
  platform: Option;
  region: Option;
  coverUrl: string | null;
};

export type CartLine = {
  offerId: number;
  quantity: number;
  unitPriceCents: number;
  oldPriceCents: number | null;
  lineTotalCents: number;
  stock: number; // keys that can be bought right now
  product: ProductRef;
  seller: Seller;
};

/** The cart priced by the server: what checkout will charge. */
export type CartQuote = {
  lines: CartLine[]; // in cart order
  unavailableOfferIds: number[]; // offers that no longer exist
  itemCount: number;
  totalCents: number;
};

export type OrderStatus = "pending" | "paid" | "cancelled" | "failed";

export type OrderItem = {
  id: number;
  product: ProductRef;
  seller: Seller;
  unitPriceCents: number;
  quantity: number;
  keys: string[] | null; // null in the order list; on the order page [] until paid, then the codes
};

export type Order = {
  id: number;
  status: { value: OrderStatus; label: string };
  totalCents: number;
  createdAt: string; // ISO timestamp
  paidAt: string | null;
  checkoutUrl: string | null; // resumes the payment; only on the order page while pending
  items: OrderItem[];
};

export type OrderStatusResponse = {
  orderId: number;
  status: OrderStatus;
};

/** POST /api/cart/quote — current prices and stock for the cart. Works for guests. */
export function quoteCart(items: CartItem[], signal?: AbortSignal) {
  return apiPost<CartQuote>("/cart/quote", { items }, signal);
}

/** POST /api/checkout — reserves the keys and returns Stripe's payment page. 409 = out of stock. */
export function startCheckout(items: CartItem[]) {
  return apiPost<{ orderId: number; checkoutUrl: string }>("/checkout", { items });
}

/** POST /api/checkout/confirm — after Stripe sends the buyer back; the server checks the payment with Stripe. */
export function confirmCheckout(sessionId: string, signal?: AbortSignal) {
  return apiPost<OrderStatusResponse>("/checkout/confirm", { sessionId }, signal);
}

/** POST /api/orders/{id}/cancel — closes an unpaid payment page and releases the reserved keys. */
export function cancelOrder(orderId: number, signal?: AbortSignal) {
  return apiPost<OrderStatusResponse>(`/orders/${orderId}/cancel`, undefined, signal);
}

/** GET /api/orders — the signed-in user's orders, newest first. */
export function fetchOrders(signal?: AbortSignal) {
  return apiGet<{ items: Order[] }>("/orders", signal);
}

/** GET /api/orders/{id} — one order with its keys. 404 if it isn't the user's. */
export function fetchOrder(orderId: number, signal?: AbortSignal) {
  return apiGet<Order>(`/orders/${orderId}`, signal);
}
