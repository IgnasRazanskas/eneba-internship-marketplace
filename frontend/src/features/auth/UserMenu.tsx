import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";

import type { User } from "../../api/auth";
import { authPath } from "./redirect";
import { useCurrentUser, useLogout } from "./useAuth";
import { hashToHue } from "../../lib/hashHue";

/** The account corner of the header: "Sign in" for guests, an avatar with a dropdown for signed-in users. */
export function UserMenu() {
  const { data: user, isPending } = useCurrentUser();
  const location = useLocation();

  if (isPending) {
    // Same size as the avatar, so the header doesn't jump when the check finishes.
    return <div className="size-9 shrink-0 rounded-full bg-field" aria-hidden="true" />;
  }

  if (!user) {
    const here = location.pathname + location.search;
    return (
      <div className="flex shrink-0 items-center gap-4">
        <Link to={authPath("/login", here)} className="flex items-center gap-2 text-sm font-semibold hover:text-accent">
          <PersonIcon />
          {/* On narrow screens only the icon shows; screen readers always get the text. */}
          <span className="sr-only sm:not-sr-only">Sign in</span>
        </Link>
        {/* Hidden on phones, where the search box needs the room; the sign-in page links to registration. */}
        <Link
          to={authPath("/register", here)}
          className="hidden rounded-button bg-accent px-4 py-2 text-sm font-bold text-on-accent hover:bg-accent-hover sm:block"
        >
          Register
        </Link>
      </div>
    );
  }

  return <AccountDropdown user={user} />;
}

function AccountDropdown({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useLogout();

  // Close when a link inside took the user to another page.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  // Close on a click outside the menu or on Escape (which also returns focus to the avatar button).
  useEffect(() => {
    if (!open) return;

    function onPointerDown(e: PointerEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleSignOut() {
    logout.mutate(undefined, {
      // Leave the page: it may be one only signed-in users can see.
      onSuccess: () => navigate("/"),
    });
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Account menu"
        className="block rounded-full"
      >
        <Avatar email={user.email} />
      </button>

      {open && (
        <div id={menuId} className="absolute top-full right-0 z-50 mt-3 w-72 bg-popover shadow-2xl shadow-black/50">
          <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <Avatar email={user.email} />
            <p className="min-w-0 truncate text-sm font-semibold" title={user.email}>
              {user.email}
            </p>
          </div>

          <ul className="py-2 text-sm font-semibold">
            <li>
              <Link to="/orders" className="flex items-center gap-3 px-5 py-2.5 hover:bg-popover-hover">
                <BagIcon />
                My orders
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={logout.isPending}
                className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-popover-hover disabled:opacity-60"
              >
                <SignOutIcon />
                {logout.isPending ? "Signing out…" : "Sign out"}
              </button>
            </li>
          </ul>
          {logout.isError && (
            <p role="alert" className="px-5 pb-3 text-sm text-danger">
              Couldn't sign out. Try again.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** A colored circle with the email's first letter. The color is derived from the email, so it stays the same. */
function Avatar({ email }: { email: string }) {
  const hue = hashToHue(email);
  return (
    <span
      className="flex size-9 items-center justify-center rounded-full text-sm font-extrabold text-text uppercase"
      style={{ background: `hsl(${hue} 60% 42%)` }}
      aria-hidden="true"
    >
      {email.charAt(0)}
    </span>
  );
}

function PersonIcon() {
  return (
    <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20.5c1.2-3.8 4.3-5.5 8-5.5s6.8 1.7 8 5.5" strokeLinecap="round" />
    </svg>
  );
}

function BagIcon() {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M5 8h14l-1 12.5H6L5 8Z" strokeLinejoin="round" />
      <path d="M9 10V6.5a3 3 0 0 1 6 0V10" strokeLinecap="round" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M14 4H6v16h8" strokeLinejoin="round" />
      <path d="M10 12h10m-3.5-3.5L20 12l-3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
