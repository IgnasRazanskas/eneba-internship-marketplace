import type { Order, OrderStatus } from "../../api/orders";

const tone: Record<OrderStatus, string> = {
  paid: "border-success text-success",
  pending: "border-accent text-accent",
  cancelled: "border-border-strong text-text-muted",
  failed: "border-danger text-danger",
};

/** The order status as a pill. The label comes from the API; only the color is decided here. */
export function OrderStatusBadge({ status }: { status: Order["status"] }) {
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${tone[status.value]}`}>
      {status.label}
    </span>
  );
}
