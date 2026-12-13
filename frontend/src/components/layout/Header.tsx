import { useState } from "react";
import { Link } from "react-router";
import { Menu, Search } from "lucide-react";

import { BRAND_NAME } from "../../config";
import { SearchBox } from "../../features/search/SearchBox";
import { UserMenu } from "../../features/auth/UserMenu";
import { CartPopover } from "../../features/cart/CartPopover";
import { MobileNav } from "./MobileNav";
import { categoryLinks, useIsCurrentLink } from "./navLinks";

/**
 * The store header. Wide screens (lg+): logo, search box, cart and account, with the category bar below.
 * Phones and tablets get Eneba's minimal header: a menu button (the categories open in a side drawer),
 * the logo, and icons on the right (search opens full screen, the cart icon links to the cart page).
 */
export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false); // phones and tablets: the full-screen search

  return (
    <header className="relative z-40 border-b border-divider bg-header lg:border-0">
      <div className="mx-auto flex h-header max-w-page items-center gap-3 px-4 lg:gap-6">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          aria-haspopup="dialog"
          className="-ml-1 p-1 hover:text-accent lg:hidden"
        >
          <Menu className="size-7" aria-hidden="true" />
        </button>

        <Link to="/" className="text-2xl font-extrabold tracking-tight lowercase lg:text-3xl">
          {BRAND_NAME}
        </Link>

        <div className="hidden w-full max-w-xl lg:block">
          <SearchBox />
        </div>

        <div className="ml-auto flex items-center gap-4 lg:gap-5">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="p-1 hover:text-accent lg:hidden"
          >
            <Search className="size-7" aria-hidden="true" />
          </button>
          <CartPopover />
          <UserMenu />
        </div>
      </div>

      <nav className="hidden bg-nav lg:block">
        {/* px-1 + each link's px-3 lines the first label up with the logo above (16px from the edge). */}
        <ul className="mx-auto flex h-12 max-w-page items-stretch gap-3 overflow-x-auto px-1 text-base font-normal">
          {categoryLinks.map((link) => (
            <li key={link.to} className="flex shrink-0">
              <CategoryLink to={link.to}>{link.label}</CategoryLink>
            </li>
          ))}
        </ul>
      </nav>

      <MobileNav open={menuOpen} onClose={() => setMenuOpen(false)} />
      {searchOpen && <SearchBox fullscreen onClose={() => setSearchOpen(false)} />}
    </header>
  );
}

/** A category bar entry: a box that turns dark on hover; the current page's label is yellow. */
function CategoryLink({ to, children }: { to: string; children: string }) {
  const isCurrent = useIsCurrentLink()(to);

  return (
    <Link
      to={to}
      className={`flex items-center px-3 transition-colors hover:bg-card ${isCurrent ? "text-accent" : "text-text"}`}
      aria-current={isCurrent ? "page" : undefined}
    >
      {children}
    </Link>
  );
}
