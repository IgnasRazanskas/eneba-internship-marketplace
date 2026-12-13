import { Link, NavLink, useLocation } from "react-router";

import { BRAND_NAME } from "../../config";
import { SearchBox } from "../../features/search/SearchBox";
import { UserMenu } from "../../features/auth/UserMenu";
import { CartPopover } from "../../features/cart/CartPopover";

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
    <header className="relative z-40 bg-header">
      <div className="mx-auto flex h-header max-w-page items-center gap-6 px-4">
        <Link to="/" className="text-3xl font-extrabold tracking-tight lowercase">
          {BRAND_NAME}
        </Link>

        <SearchBox />

        <div className="ml-auto flex items-center gap-5">
          <CartPopover />
          <UserMenu />
        </div>
      </div>

      <nav className="bg-nav">
        {/* px-1 + each link's px-3 lines the first label up with the logo above (16px from the edge). */}
        <ul className="mx-auto flex h-12 max-w-page items-stretch gap-3 overflow-x-auto px-1 text-base font-normal">
          {categoryLinks.map((link) => (
            <li key={link.to} className="flex shrink-0">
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
      // The whole entry is a box that turns dark on hover; the current page's label is yellow.
      className={`flex items-center px-3 hover:bg-card ${isActive ? "text-accent" : "text-text"}`}
      aria-current={isActive ? "page" : undefined}
    >
      {children}
    </NavLink>
  );
}
