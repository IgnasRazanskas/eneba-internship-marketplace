import { Outlet } from "react-router";

import { Header } from "./Header";
import { Footer } from "./Footer";

/** Page shell shared by every route: header, page content, footer. */
export function Layout() {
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
