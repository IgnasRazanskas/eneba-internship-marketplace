import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";

import { ApiError } from "../../api/client";
import { startCheckout, type CartItem } from "../../api/orders";
import { authPath } from "../auth/redirect";
import { useCurrentUser } from "../auth/useAuth";

/**
 * Starting checkout from the cart page or the cart popover: guests are sent to sign in (and back to the
 * cart); signed-in users get a pending order and leave for Stripe's payment page.
 */
export function useCheckout(items: CartItem[]) {
  const { data: user } = useCurrentUser();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => startCheckout(items),
    // Leave for Stripe's payment page. Show <CheckoutOverlay /> while the browser navigates.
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

  function start() {
    if (!user) {
      navigate(authPath("/login", "/cart"));
      return;
    }
    mutation.mutate();
  }

  return {
    signedIn: Boolean(user),
    start,
    /** True from the click until the browser has left for Stripe. */
    redirecting: mutation.isPending || mutation.isSuccess,
    isPending: mutation.isPending,
    error: mutation.error,
  };
}
