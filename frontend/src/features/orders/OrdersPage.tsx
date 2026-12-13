import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { fetchOrders, type Order } from "../../api/orders";
import { ProductCover } from "../../components/ProductCover";
import { formatDateTime } from "../../lib/date";
import { formatPrice } from "../../lib/money";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { OrderStatusBadge } from "./OrderStatusBadge";

/** /orders: the signed-in user's order history, newest first (wrapped in RequireAuth). */
export function OrdersPage() {
  useDocumentTitle("My orders");
  const orders = useQuery({
    queryKey: ["account", "orders"], // "account" prefix: cleared on sign-out
    queryFn: ({ signal }) => fetchOrders(signal),
  });

  return (
    <div>
      <h1 className="text-3xl font-extrabold">My orders</h1>

      {orders.isPending ? (
        <div className="mt-6 flex animate-pulse flex-col gap-3" aria-busy="true" aria-label="Loading your orders">
          <div className="h-28 bg-surface" />
          <div className="h-28 bg-surface" />
          <div className="h-28 bg-surface" />
        </div>
      ) : orders.isError ? (
        <div className="mt-6 bg-surface p-8 text-center">
          <p className="font-semibold">Couldn't load your orders: {orders.error.message}</p>
          <button
            type="button"
            onClick={() => orders.refetch()}
            className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover transition-colors"
          >
            Try again
          </button>
        </div>
      ) : orders.data.items.length === 0 ? (
        <div className="mt-6 bg-surface px-6 py-16 text-center">
          <p className="text-lg font-bold">No orders yet</p>
          <p className="mt-1 text-text-muted">Keys you buy will appear here.</p>
          <Link
            to="/store"
            className="mt-6 inline-block rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover transition-colors"
          >
            Browse the store
          </Link>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {orders.data.items.map((order) => (
            <li key={order.id}>
              <OrderRow order={order} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Covers of the first few products show at a glance what an order was. */
const PREVIEW_COVERS = 3;

function OrderRow({ order }: { order: Order }) {
  const [first, ...rest] = order.items;
  const keyCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Link
      to={`/orders/${order.id}`}
      className="flex flex-wrap items-center gap-x-6 gap-y-3 border border-transparent bg-surface p-4 hover:border-border-strong"
    >
      <div className="flex shrink-0 gap-1.5" aria-hidden="true">
        {order.items.slice(0, PREVIEW_COVERS).map((item) => (
          <div key={item.id} className="w-12">
            <ProductCover product={item.product} showName={false} />
          </div>
        ))}
      </div>

      <div className="min-w-48 flex-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-extrabold">Order #{order.id}</span>
          <OrderStatusBadge status={order.status} />
        </p>
        <p className="mt-1 text-sm">
          {first?.product.name}
          {rest.length > 0 && <span className="text-text-muted"> and {rest.length} more</span>}
        </p>
        <p className="mt-0.5 text-xs text-text-muted">
          {formatDateTime(order.createdAt)} · {keyCount} {keyCount === 1 ? "key" : "keys"}
        </p>
      </div>

      <p className="text-xl font-extrabold">{formatPrice(order.totalCents)}</p>
    </Link>
  );
}
