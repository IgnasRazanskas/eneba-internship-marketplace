import { Outlet } from "react-router";

import { useScrollToTopOnNavigate } from "../../lib/useScrollToTopOnNavigate";
import { Header } from "./Header";
import { Footer } from "./Footer";

/**
 * Page shell of the store pages: header, page content, footer. The content area is full width, so the
 * homepage can draw edge-to-edge section bands; every other page sits inside <PageContainer />.
 * The cart and checkout pages use <CheckoutLayout /> instead, sign-in pages <AuthLayout />.
 */
export function Layout() {
  useScrollToTopOnNavigate();

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex w-full flex-1 flex-col">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

/** The centered, max-width content column of ordinary pages (store, product, cart, orders, ...). */
export function PageContainer() {
  return (
    <div className="mx-auto w-full max-w-page flex-1 px-4 py-6">
      <Outlet />
    </div>
  );
}
