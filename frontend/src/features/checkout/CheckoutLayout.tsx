import { Link, Outlet, useLocation } from "react-router";

import { Footer } from "../../components/layout/Footer";
import { BRAND_NAME } from "../../config";
import { useScrollToTopOnNavigate } from "../../lib/useScrollToTopOnNavigate";
import { CheckoutSteps } from "./CheckoutSteps";

/** Which checkout step each page is. Stripe's own payment page is step 2; buyers come back from it to these. */
const stepByPath: Record<string, 1 | 2 | 3> = {
  "/cart": 1,
  "/checkout/cancel": 2,
  "/checkout/success": 3,
};

/**
 * Shell of the cart and the pages Stripe returns to, like Eneba's checkout: a darker header with only
 * the logo and the checkout steps (no search, categories or cart, so nothing pulls the buyer away),
 * a narrower content column, and the usual footer.
 */
export function CheckoutLayout() {
  useScrollToTopOnNavigate();
  const { pathname } = useLocation();
  const step = stepByPath[pathname] ?? 1;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-checkout-header">
        <div className="mx-auto flex h-20 max-w-5xl items-center gap-6 px-4 sm:gap-12">
          <Link to="/" className="text-3xl font-extrabold tracking-tight lowercase">
            {BRAND_NAME}
          </Link>
          <CheckoutSteps current={step} className="flex-1" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <Outlet />
      </main>

      <Footer />
    </div>
  );
}
