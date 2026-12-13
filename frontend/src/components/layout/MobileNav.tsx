import { useId } from "react";
import { Link } from "react-router";

import { BRAND_NAME } from "../../config";
import { Drawer } from "../Drawer";
import { categoryLinks, useIsCurrentLink } from "./navLinks";

/** The side menu on phones and tablets: the category links that wide screens show under the header. */
export function MobileNav({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId();
  const isCurrent = useIsCurrentLink();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      titleId={titleId}
      title={
        <Link to="/" onClick={onClose} className="text-3xl font-extrabold tracking-tight lowercase">
          {BRAND_NAME}
          <span className="sr-only"> menu</span>
        </Link>
      }
    >
      <nav aria-label="Categories">
        <ul className="py-3 text-lg">
          {categoryLinks.map((link) => {
            const current = isCurrent(link.to);
            return (
              <li key={link.to}>
                <Link
                  to={link.to}
                  onClick={onClose}
                  aria-current={current ? "page" : undefined}
                  className={`block px-5 py-2.5 transition-colors hover:bg-card ${current ? "text-accent" : ""}`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </Drawer>
  );
}
