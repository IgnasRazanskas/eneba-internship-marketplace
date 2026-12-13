import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <div className="py-20 text-center">
      <h1 className="text-3xl font-extrabold">Page not found</h1>
      <p className="mt-2 text-text-muted">The page you are looking for doesn't exist.</p>
      <Link to="/store" className="mt-6 inline-block font-semibold text-accent hover:underline">
        Browse the store
      </Link>
    </div>
  );
}
