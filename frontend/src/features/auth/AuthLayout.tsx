import { Link, Outlet } from "react-router";

import { BRAND_NAME, DISCLAIMER } from "../../config";

/**
 * Shell for the sign-in and register pages, like Eneba's: no store header, just the logo,
 * a big greeting on the left and the form box on the right.
 */
export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-backdrop">
      <header className="px-6 py-5">
        <Link to="/" className="text-3xl font-extrabold tracking-tight lowercase">
          {BRAND_NAME}
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-page flex-1 items-center gap-10 px-6 py-8 lg:grid-cols-2">
        <p className="hidden text-7xl leading-[1.05] font-extrabold lg:block xl:text-8xl" aria-hidden="true">
          Hello!
          <br />
          Nice to
          <br />
          see you!
        </p>
        <div className="w-full max-w-sm justify-self-center lg:justify-self-end">
          <Outlet />
        </div>
      </main>

      <footer className="px-6 py-5 text-center text-sm text-text-muted">
        <p className="font-semibold text-text">{DISCLAIMER}</p>
        <p className="mt-1 text-text-subtle">
          © {new Date().getFullYear()} {BRAND_NAME}
        </p>
      </footer>
    </div>
  );
}
