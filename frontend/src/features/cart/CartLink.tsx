import { Link } from "react-router";

import { useCartCount } from "./cart";
import { CartIcon } from "./icons";

/** The header cart icon with a badge counting the keys in the cart. */
export function CartLink() {
  const count = useCartCount();
  const label = count === 0 ? "Cart, empty" : `Cart, ${count} ${count === 1 ? "item" : "items"}`;

  return (
    <Link to="/cart" aria-label={label} className="relative block shrink-0 p-1 hover:text-accent">
      <CartIcon className="size-7" />
      {count > 0 && (
        <span
          className="absolute -top-0.5 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs font-bold text-text"
          aria-hidden="true"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
