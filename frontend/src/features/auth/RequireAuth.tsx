import { Navigate, Outlet, useLocation } from "react-router";

import { authPath } from "./redirect";
import { useCurrentUser } from "./useAuth";
import { Spinner } from "../../components/Spinner";

/**
 * Route guard: pages nested inside it are for signed-in users only. Guests are sent to the sign-in page,
 * which brings them back here afterwards. The API checks the session again on every protected request;
 * this guard only spares the user a page that can't load.
 */
export function RequireAuth() {
  const location = useLocation();
  const { data: user, isPending, isError, refetch } = useCurrentUser();

  if (isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner label="Checking your session" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="py-20 text-center">
        <p className="text-text-muted">We couldn't check whether you are signed in.</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-4 rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover transition-colors"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!user) {
    const here = location.pathname + location.search;
    return <Navigate to={authPath("/login", here)} replace />;
  }

  return <Outlet />;
}
