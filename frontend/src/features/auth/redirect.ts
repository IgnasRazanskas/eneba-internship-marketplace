/**
 * Where to go after signing in. Sign-in links carry the page the user came from as ?next=/path.
 *
 * Only paths inside this site are allowed. Otherwise a link like /login?next=https://evil.example
 * would send people to another site right after they typed their password (an "open redirect").
 * "//evil.example" and "/\evil.example" are also treated by browsers as other sites, so they're refused too.
 */
export function safeNextPath(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/";
  }
  return next;
}

/** A link to an auth page (/login, /register) that comes back to `from` afterwards. */
export function authPath(page: "/login" | "/register", from: string): string {
  if (from === "/" || from.startsWith("/login") || from.startsWith("/register")) {
    return page;
  }
  return `${page}?next=${encodeURIComponent(from)}`;
}
