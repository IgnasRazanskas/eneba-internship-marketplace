import { Link, NavLink, useLocation } from "react-router";

import { BRAND_NAME } from "../../config";

// Shortcuts into the store. They only use filters the store supports.
const categoryLinks = [
  { label: "All products", to: "/store" },
  { label: "Games", to: "/store?type=game" },
  { label: "Gift cards", to: "/store?type=gift_card" },
  { label: "DLC", to: "/store?type=dlc" },
  { label: "Subscriptions", to: "/store?type=subscription" },
];

export function Header() {
  return (
    <header className="bg-header">
      <div className="mx-auto flex h-header max-w-page items-center gap-6 px-4">
        <Link to="/" className="text-3xl font-extrabold tracking-tight lowercase">
          {BRAND_NAME}
        </Link>

        {/* Placeholder: typo-tolerant search with suggestions is wired up in the Search phase. */}
        <div className="relative w-full max-w-xl">
          <SearchIcon />
          <input
            type="search"
            placeholder="Search for games, gift cards and more"
            aria-label="Search products"
            className="h-10 w-full rounded-field border border-border-strong bg-field pr-3 pl-10 text-sm font-semibold placeholder:text-text-subtle focus:border-text focus:outline-none"
          />
        </div>
      </div>

      <nav className="border-t border-divider">
        <ul className="mx-auto flex h-11 max-w-page items-center gap-6 overflow-x-auto px-4 text-sm font-semibold">
          {categoryLinks.map((link) => (
            <li key={link.to} className="shrink-0">
              <CategoryLink to={link.to}>{link.label}</CategoryLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

/** A nav link that is "active" when the current URL matches its path AND its query string. */
function CategoryLink({ to, children }: { to: string; children: string }) {
  const location = useLocation();
  const isActive = location.pathname + location.search === to;

  return (
    <NavLink
      to={to}
      className={isActive ? "text-accent" : "text-text hover:text-accent"}
      aria-current={isActive ? "page" : undefined}
    >
      {children}
    </NavLink>
  );
}

function SearchIcon() {
  return (
    <svg
      className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-text-muted"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
