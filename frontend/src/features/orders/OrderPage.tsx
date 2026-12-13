import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router";

import { ApiError } from "../../api/client";
import { cancelOrder, fetchOrder, type Order, type OrderItem } from "../../api/orders";
import { ProductCover } from "../../components/ProductCover";
import { formatDateTime } from "../../lib/date";
import { formatPrice } from "../../lib/money";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { NotFoundPage } from "../NotFoundPage";
import { CheckoutSteps } from "../checkout/CheckoutSteps";
import { KeyCode } from "./KeyCode";
import { OrderStatusBadge } from "./OrderStatusBadge";

/** /orders/:id — one order with its delivered keys. Only the buyer can open it; others get "not found". */
export function OrderPage() {
  const { id } = useParams();
  const orderId = Number(id);
  const valid = Number.isInteger(orderId) && orderId > 0;
  useDocumentTitle(valid ? `Order #${orderId}` : undefined);

  // Set by the success page right after paying: show the "keys are ready" banner once.
  const location = useLocation();
  const justPaid = (location.state as { justPaid?: boolean } | null)?.justPaid === true;

  const order = useQuery({
    queryKey: ["account", "orders", orderId],
    queryFn: ({ signal }) => fetchOrder(orderId, signal),
    enabled: valid,
  });

  if (!valid || (order.error instanceof ApiError && order.error.status === 404)) {
    return <NotFoundPage />;
  }
  if (order.isPending) {
    return (
      <div className="animate-pulse" aria-busy="true" aria-label="Loading order">
        <div className="h-8 w-64 bg-surface" />
        <div className="mt-6 h-40 bg-surface" />
        <div className="mt-3 h-40 bg-surface" />
      </div>
    );
  }
  if (order.isError) {
    return (
      <div className="bg-surface p-8 text-center">
        <p className="font-semibold">Couldn't load this order: {order.error.message}</p>
        <button
          type="button"
          onClick={() => order.refetch()}
          className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover transition-colors"
        >
          Try again
        </button>
      </div>
    );
  }

  const data = order.data;
  const paid = data.status.value === "paid";

  return (
    <div>
      {justPaid && paid && <CheckoutSteps current={3} done className="mb-8" />}

      <Link to="/orders" className="text-sm font-semibold text-text-muted hover:text-text">
        ← My orders
      </Link>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-3xl font-extrabold">
            Order #{data.id} <OrderStatusBadge status={data.status} />
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Placed {formatDateTime(data.createdAt)}
            {data.paidAt && <> · Paid {formatDateTime(data.paidAt)}</>}
          </p>
        </div>
        <p className="text-right">
          <span className="block text-sm text-text-muted">Total</span>
          <span className="text-3xl font-extrabold">{formatPrice(data.totalCents)}</span>
        </p>
      </div>

      <div className="mt-6">
        <StatusPanel order={data} justPaid={justPaid} />
      </div>

      <ul className="mt-6 flex flex-col gap-3">
        {data.items.map((item) => (
          <li key={item.id}>
            <OrderItemCard item={item} paid={paid} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What the buyer should know (and can do) for the order's status. */
function StatusPanel({ order, justPaid }: { order: Order; justPaid: boolean }) {
  switch (order.status.value) {
    case "paid":
      return justPaid ? (
        <Notice tone="success" title="Thank you! Your keys are ready.">
          Reveal a key to see it, or copy it straight away. They stay here under My orders.
        </Notice>
      ) : null;
    case "pending":
      return <PendingPanel order={order} />;
    case "cancelled":
      return (
        <Notice tone="muted" title="This order was cancelled">
          The payment wasn't completed, so nothing was charged.
        </Notice>
      );
    case "failed":
      return (
        <Notice tone="danger" title="This order couldn't be completed">
          No keys were delivered. If a payment went through, it has been refunded in full.
        </Notice>
      );
  }
}

/** A pending order waits on Stripe's payment page: offer to finish paying, or to cancel and free the keys. */
function PendingPanel({ order }: { order: Order }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => cancelOrder(order.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["account", "orders"] }),
  });

  return (
    <Notice tone="accent" title="Waiting for payment">
      <p>Your keys are reserved while you pay. Unpaid orders are cancelled automatically after a while.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {order.checkoutUrl && (
          <a
            href={order.checkoutUrl}
            className="rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover transition-colors"
          >
            Continue to payment
          </a>
        )}
        <button
          type="button"
          onClick={() => cancel.mutate()}
          disabled={cancel.isPending}
          className="rounded-button border border-text px-5 py-2 font-bold text-text hover:border-accent hover:bg-outline-hover transition-colors disabled:border-text disabled:bg-transparent disabled:opacity-60"
        >
          {cancel.isPending ? "Cancelling…" : "Cancel order"}
        </button>
      </div>
      {cancel.isError && (
        <p role="alert" className="mt-3 text-sm font-semibold text-danger">
          {cancel.error.message}
        </p>
      )}
    </Notice>
  );
}

const noticeTone = {
  success: "border-success",
  accent: "border-accent",
  muted: "border-border-strong",
  danger: "border-danger",
};

function Notice({
  tone,
  title,
  children,
}: {
  tone: keyof typeof noticeTone;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={`border-l-4 bg-surface p-5 ${noticeTone[tone]}`} role="status">
      <h2 className="font-extrabold">{title}</h2>
      <div className="mt-1 text-sm text-text-muted">{children}</div>
    </section>
  );
}

function OrderItemCard({ item, paid }: { item: OrderItem; paid: boolean }) {
  const productPath = `/product/${item.product.slug}`;
  const keys = item.keys ?? [];

  return (
    <article className="bg-surface p-4">
      <div className="flex gap-4">
        <Link to={productPath} className="w-16 shrink-0" tabIndex={-1} aria-hidden="true">
          <ProductCover product={item.product} showName={false} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={productPath} className="font-bold hover:underline">
            {item.product.name}
          </Link>
          <p className="text-xs font-bold uppercase">
            {item.product.platform.label} <span className="text-region">{item.product.region.label}</span>
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Sold by <strong className="text-text">{item.seller.name}</strong>
          </p>
        </div>
        <p className="text-right text-sm">
          <span className="text-text-muted">
            {item.quantity} × {formatPrice(item.unitPriceCents)}
          </span>
          <span className="block text-lg font-extrabold">{formatPrice(item.quantity * item.unitPriceCents)}</span>
        </p>
      </div>

      {paid && keys.length > 0 && (
        <div className="mt-4 flex flex-col gap-2">
          <h3 className="text-sm font-bold">
            Your {keys.length === 1 ? "key" : `${keys.length} keys`}
          </h3>
          {keys.map((code, i) => (
            <KeyCode key={code} code={code} label={`Key ${i + 1} for ${item.product.name}`} />
          ))}
          <p className="text-xs text-text-muted">
            How to activate it:{" "}
            <Link to={productPath} className="text-accent hover:underline">
              see the activation guide on the product page
            </Link>
            .
          </p>
        </div>
      )}
    </article>
  );
}
