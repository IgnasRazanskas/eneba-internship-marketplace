import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";

import { Header } from "./Header";
import { Footer } from "./Footer";

/**
 * Page shell shared by every route: header, page content, footer. The content area is full width, so the
 * homepage can draw edge-to-edge section bands; every other page sits inside <PageContainer />.
 */
export function Layout() {
  // Opening another page (e.g. a related product at the bottom of a product page) starts at the top.
  // Only the path counts: changing store filters or the page number in the query string keeps the scroll.
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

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
