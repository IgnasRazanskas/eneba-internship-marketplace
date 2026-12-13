import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";

import { cancelOrder } from "../../api/orders";
import { Spinner } from "../../components/Spinner";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { CheckoutSteps } from "./CheckoutSteps";

/**
 * /checkout/cancel?order=… — where Stripe's "back" link leads. The server closes the payment page and
 * puts the reserved keys back on sale. The cart was never emptied, so the buyer can simply try again.
 */
export function CheckoutCancelPage() {
  useDocumentTitle("Payment cancelled");
  const [params] = useSearchParams();
  const orderId = Number(params.get("order"));
  const valid = Number.isInteger(orderId) && orderId > 0;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // A query for the same reason as on the success page: cancelling twice is harmless, and the query
  // makes sure it is sent once even though React runs effects twice in development.
  const cancel = useQuery({
    queryKey: ["account", "checkout-cancel", orderId],
    queryFn: ({ signal }) => cancelOrder(orderId, signal),
    enabled: valid,
    staleTime: Infinity,
    retry: 1,
  });

  const status = cancel.data?.status;
  useEffect(() => {
    if (!status) return;
    queryClient.invalidateQueries({ queryKey: ["account", "orders"] });
    queryClient.invalidateQueries({ queryKey: ["cart-quote"] }); // the released keys are in stock again
    if (status === "paid") {
      // The payment went through after all (e.g. paid in another tab): show the keys.
      navigate(`/orders/${orderId}`, { replace: true, state: { justPaid: true } });
    }
  }, [status, orderId, navigate, queryClient]);

  if (valid && cancel.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner label="Cancelling your payment" showLabel />
      </div>
    );
  }

  return (
    <div>
      <CheckoutSteps current={2} />
      <div className="mx-auto max-w-xl bg-card px-6 py-12 text-center">
        <h1 className="text-2xl font-extrabold">Payment cancelled</h1>
        <p className="mt-2 text-text-muted">
          {cancel.isError
            ? "We couldn't reach the payment provider. Nothing was charged, and the keys we held for you will be released automatically shortly."
            : "Nothing was charged and the keys we held for you are back on sale. Your cart is still here."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to="/cart"
            className="rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover"
          >
            Back to cart
          </Link>
          <Link to="/store" className="rounded-button border border-text px-5 py-2.5 font-bold hover:bg-text hover:text-card">
            Continue shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
