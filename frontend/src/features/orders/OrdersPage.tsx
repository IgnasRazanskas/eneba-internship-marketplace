import { Link } from "react-router";

import { useDocumentTitle } from "../../lib/useDocumentTitle";

/**
 * Order history, for signed-in users only (wrapped in RequireAuth).
 * Buying arrives with checkout; until then nobody can have an order, so this is the honest empty state.
 */
export function OrdersPage() {
  useDocumentTitle("My orders");

  return (
    <div>
      <h1 className="text-3xl font-extrabold">My orders</h1>
      <div className="mt-6 bg-card px-6 py-16 text-center">
        <p className="text-lg font-bold">No orders yet</p>
        <p className="mt-1 text-text-muted">Keys you buy will appear here.</p>
        <Link
          to="/store"
          className="mt-6 inline-block rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover"
        >
          Browse the store
        </Link>
      </div>
    </div>
  );
}
