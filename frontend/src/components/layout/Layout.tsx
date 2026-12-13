import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";

import { Header } from "./Header";
import { Footer } from "./Footer";

/** Page shell shared by every route: header, page content, footer. */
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
      <main className="mx-auto w-full max-w-page flex-1 px-4 py-6">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
