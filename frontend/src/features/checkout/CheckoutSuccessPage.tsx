import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";

import { confirmCheckout } from "../../api/orders";
import { Spinner } from "../../components/Spinner";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { clearCart } from "../cart/cart";
import { CheckoutSteps } from "./CheckoutSteps";

/** How often to ask again while the payment isn't confirmed yet, and for how long at most. */
const POLL_INTERVAL_MS = 2_000;
const MAX_WAIT_MS = 30_000;

/**
 * /checkout/success?session_id=… — where Stripe sends the buyer after paying.
 * The URL alone proves nothing, so the server is asked to check the payment with Stripe and deliver
 * the keys. Then the cart is emptied and the buyer lands on the order page with the keys.
 */
export function CheckoutSuccessPage() {
  useDocumentTitle("Confirming payment");
  const [params] = useSearchParams();
  const sessionId = params.get("session_id") ?? "";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [startedAt] = useState(() => Date.now());

  // A query rather than a mutation: confirming is safe to repeat (the server side is idempotent), and a
  // query is deduplicated, retried and can poll by itself while the payment is still pending.
  const confirm = useQuery({
    queryKey: ["account", "checkout-confirm", sessionId],
    queryFn: ({ signal }) => confirmCheckout(sessionId, signal),
    enabled: sessionId !== "",
    staleTime: Infinity,
    refetchInterval: (query) =>
      query.state.data?.status === "pending" && Date.now() - startedAt < MAX_WAIT_MS ? POLL_INTERVAL_MS : false,
  });

  const result = confirm.data;
  const stoppedWaiting = confirm.dataUpdatedAt - startedAt >= MAX_WAIT_MS;
  useEffect(() => {
    if (result?.status !== "paid") return;
    clearCart();
    queryClient.invalidateQueries({ queryKey: ["account", "orders"] });
    queryClient.invalidateQueries({ queryKey: ["products"] }); // stock changed
    navigate(`/orders/${result.orderId}`, { replace: true, state: { justPaid: true } });
  }, [result, navigate, queryClient]);

  if (!sessionId) {
    return (
      <Message title="Nothing to confirm here">
        This page is opened by the payment provider after a payment. Your orders are under{" "}
        <Link to="/orders" className="text-accent hover:underline">
          My orders
        </Link>
        .
      </Message>
    );
  }

  if (confirm.isError) {
    return (
      <Message title="We couldn't confirm your payment yet">
        <p>{confirm.error.message}</p>
        <button
          type="button"
          onClick={() => confirm.refetch()}
          className="mt-6 rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover"
        >
          Try again
        </button>
      </Message>
    );
  }

  if (result && result.status !== "paid" && (result.status !== "pending" || stoppedWaiting)) {
    const text =
      result.status === "pending"
        ? "Your payment hasn't been confirmed yet. Your keys will appear on the order page as soon as it is."
        : result.status === "cancelled"
          ? "This payment was cancelled, so nothing was charged."
          : "This order couldn't be completed. If you were charged, the payment has been refunded in full.";
    return (
      <Message title="Payment not completed">
        <p>{text}</p>
        <Link
          to={`/orders/${result.orderId}`}
          className="mt-6 inline-block rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover"
        >
          View order
        </Link>
      </Message>
    );
  }

  return (
    <div>
      <CheckoutSteps current={3} />
      <div className="flex flex-col items-center bg-card py-20 text-center">
        <Spinner label="Confirming your payment" className="size-16" />
        <p className="mt-6 text-xl font-extrabold">Confirming your payment…</p>
        <p className="mt-1 text-text-muted">This can take a few seconds. Your keys are on the way.</p>
      </div>
    </div>
  );
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <CheckoutSteps current={3} />
      <div className="mx-auto max-w-xl bg-card px-6 py-12 text-center">
        <h1 className="text-2xl font-extrabold">{title}</h1>
        <div className="mt-2 text-text-muted">{children}</div>
      </div>
    </div>
  );
}
