# Eneba-style Marketplace — project guide

Internship assignment (full text: `docs/ASSIGNMENT.md`). Received 2026-12-09, **due 2026-12-16**.
A digital-goods marketplace (game keys, gift cards, DLC, subscriptions) that looks and feels like eneba.com.
The full agent chat log is a public deliverable: **never print, paste or commit secrets**, and never ask the
user to paste secrets into the chat. Secrets (DB URL, JWT secret, Stripe keys) are entered only in the
Render/Vercel dashboards; the code reads them from env vars.

## Scope (build ONLY this)

- **Store**: browse all products; filter by platform, region, price, type; sort; search by name.
- **Homepage**: assembled from blocks (hero banner, best sellers, deals). Each block type gets its content
  from its own backend module/data source. The frontend hardcodes nothing and renders what the API returns.
- **Search**: from anywhere (header), tolerant of typos and partial names.
- **Product page**: details + offers from several sellers to compare.
- **Checkout flow**: homepage/search → product → cart → checkout (sign-in required) → payment (Stripe test
  mode only) → order with digital key(s).
- **Auth**: register / sign in with **email + password only** (email is the login, no username).
  Checkout and order history require sign-in.
- **Eneba look and feel** on every page.

**Explicitly out of scope**: wishlist, reviews/ratings UI, Enable/Plus subscription, wallet, language &
currency switchers, notifications / live feed, seller dashboard, social login (Google/Facebook/Steam/…).

### Design reference rules

- `design-ref/*.png` (gitignored) are a **style reference only**: colors, fonts, spacing, component look.
- Don't build a feature just because it appears in a screenshot. If a screenshot shows an out-of-scope
  feature, leave it out entirely.
- **No dead buttons or links.** If something isn't implemented yet, don't render it.
- Logo is simple text with a **neutral brand name** (`BRAND_NAME = "keyhub"` in `frontend/src/config.ts`),
  never Eneba's name or logo as our brand.
- README top and the site footer must state: "Homework assignment for the Eneba Software Engineer Internship.
  Not affiliated with Eneba." (`DISCLAIMER` in `frontend/src/config.ts`).

## Stack

| Part      | Choice |
|-----------|--------|
| Backend   | Go 1.22+ stdlib `net/http` (method+path routing), `pgx/v5`, plain SQL, no ORM |
| Database  | PostgreSQL 16 + `pg_trgm`; SQL migrations in `backend/migrations`, applied on startup |
| Frontend  | Vite + React + TypeScript, React Router, TanStack Query, Tailwind v4 (tokens as CSS variables) |
| Auth      | email + password (bcrypt), JWT in an httpOnly cookie |
| Payments  | Stripe test mode only |
| Local dev | `docker-compose.yml` runs Postgres 16 on host port **5433**; Vite dev server proxies `/api/*` to Go on :8080 |
| Deploy    | Vercel (frontend, rewrites `/api/*` → Render so cookies stay same-origin), Render Docker free tier (backend), Neon (Postgres) |

Config only via env vars (in development the backend also reads a gitignored `.env` in the repo root; real env
vars win). Commit `.env.example`, never `.env`. `APP_ENV=production` (set in the Dockerfile and
`render.yaml`) makes missing required config a startup error instead of falling back to local defaults.

## Repository layout

```
backend/
  cmd/api/main.go            entry point: config → db → migrate → routes → serve
  internal/config/           env var loading
  internal/database/         pgx pool + migration runner
  internal/httpx/            JSON response helpers, middleware
  internal/<feature>/        one package per feature: model.go, handler.go, repo.go (SQL lives here)
  migrations/                NNNN_name.sql, embedded into the binary
frontend/
  src/api/                   fetch client + typed endpoint functions
  src/components/            shared UI (layout, buttons, cards)
  src/features/<feature>/    pages + components for one feature
  src/styles/index.css       design tokens (@theme) — the single source of colors/fonts/spacing
docs/                        ASSIGNMENT.md, GO_NOTES.md (Go ↔ C# idioms), chat-log/ (generated, don't edit by hand)
scripts/export-chat-log.mjs  regenerates docs/chat-log/ from ~/.claude/projects transcripts
```

## Data model

`users`, `products` (slug, name, description, platform, region, type, genre, cover_url, release_date),
`sellers` (name, rating), `offers` (product_id, seller_id, price_cents, old_price_cents?),
`product_keys` (offer_id, code, status available|reserved|sold, order_item_id, reserved_until), `orders` (user_id,
status pending|paid|cancelled|failed, total_cents, stripe_session_id, checkout_url), `order_items` (order_id,
offer_id, unit_price_cents, quantity), `homepage_blocks` (position, type, title, config jsonb, enabled), `banners`.
View `sellable_keys` = available keys + reservations past `reserved_until` (the one definition of "in stock").
View `product_listing` = product + cheapest in-stock offer price + offer count + units sold + that cheapest
offer's id and stock (`bestOffer` on every product summary, for the product cards' "Add to cart").
Migration 0007 seeds a public **test account** `test@example.com` / `keyhub-test` (shown on the sign-in page via
`TEST_ACCOUNT` in `frontend/src/config.ts`); it is deliberately public, not a secret.

## Key rules

- **Money is integer cents** everywhere (DB, Go `int64`, JSON). Format only in the UI.
- **Server never trusts client prices**: checkout receives offer IDs + quantities; the server computes the total.
- **Cart lives in localStorage** (works for guests; `features/cart/cart.ts`, `useSyncExternalStore`), offer ids and
  quantities only. The cart page and the header cart popover (`CartPopover.tsx`) price it with
  `POST /api/cart/quote` through the shared `useCartQuote()` (`quote.ts`) and start checkout with `useCheckout()`.
  Checkout requires sign-in. Header popovers use `lib/usePopover.ts` (outside click, Escape, close on navigation);
  open search and cart darken the page with `components/PageOverlay.tsx`. `/cart` and `/checkout/*` use
  `features/checkout/CheckoutLayout.tsx` (logo + checkout steps header, `checkout-*` color tokens), not the store layout.
- **Order lifecycle** (`backend/internal/orders/lifecycle.go`, one transaction each): `CreatePendingOrder` prices
  from the DB, creates a pending order and reserves keys from `sellable_keys` with `FOR UPDATE SKIP LOCKED`
  (out of stock → `*OutOfStockError`, everything rolled back, 409 before any payment); `FinalizeOrder` (lock order
  row → reserved keys sold → order paid; idempotent; re-reserves keys lost to expiry, else `failed` + refund);
  `ReleaseOrder` (pending only → keys available, order cancelled/failed). Reservations last 40 min, the Stripe
  session 31 min. Lazy expiry: no cron, `sellable_keys` treats expired reservations as available.
- **Payments** (`orders/payment.go`): every path that learns about a payment (webhook, success page confirm, cancel,
  opening a pending order) ends in `applySession`, which is the only place that maps a Stripe session state to
  Finalize/Release. Stripe is called through `internal/stripe`, a small hand-written REST client (create, get and
  expire session, refund, webhook HMAC check). Test mode only: config refuses non-`sk_test_`/`rk_test_` keys. A new
  checkout cancels the buyer's earlier unpaid one. Stripe keys come from `.env` locally (loaded in development only,
  `config/dotenv.go`) and from the Render dashboard in production.
- **DB tests** use `internal/testdb` (a throwaway database on the docker-compose server, migrated, dropped
  afterwards; skipped if unreachable). Payment flow tests run the real handlers against a fake Stripe `httptest` server.
- **Search** (`backend/internal/catalog/search.go`): accent-folded lowercase names (`search_normalize()`,
  migration 0003); match = name contains the query OR `word_similarity >= 0.5` (typos; skipped for queries under
  3 chars); ranked exact > prefix > word-start > contains > fuzzy, then closeness and popularity.
  `word_similarity()` is a plain function call, not the index-backed `<%` operator, because the operator's
  threshold is a session setting (default 0.6 is too strict) that a connection pooler can lose; at this catalog
  size Postgres scans anyway. `GET /api/search/suggest?q=` returns the top 6 for the header dropdown;
  `GET /api/products` accepts `q` and then defaults to `sort=relevance`. The search results page is `/store?q=`.
  The header search opens on focus over a darkened page; recent searches live in localStorage
  (`features/search/searchHistory.ts`) and are marked with a clock icon (icons from `lucide-react`).
- **Auth** (`backend/internal/auth`): protected endpoints are registered as
  `mux.HandleFunc("GET /api/orders", sessions.RequireUser(h.list))` and read the user with `auth.UserID(r.Context())`;
  pass the `*auth.Sessions` built in `main.go` into the feature's handler. `GET /api/auth/me` answers
  `{"user": null}` for guests (not 401). Frontend: `useCurrentUser()` is the only source of "who is signed in";
  protected pages go inside the `<RequireAuth />` route in `App.tsx` (orders, checkout return pages); per-user query keys start with `"account"`
  (e.g. `["account", "orders"]`) so `useLogout` clears them; links to sign in use `authPath("/login", here)`.
- **Homepage**: `GET /api/homepage` returns the ordered, enabled blocks from `homepage_blocks` (`{id, type, title,
  config}`, config passed through as raw JSON). Each block type has its own backend package under
  `internal/blocks/<type>` + endpoint (`/api/blocks/hero-banner`, `/best-sellers`, `/deals`, `/new-releases`);
  product rows answer `blocks.ProductRow` `{items, viewAllUrl}`, take `?limit=` from the block config, and select
  `catalog.SummaryColumns` read with `catalog.CollectSummaries`. The frontend has a registry type → component
  (`features/home/blockRegistry.ts`), fetches each block independently with its own skeleton, error state and
  `ErrorBoundary`, skips unknown types, and hides blocks with no items.

## Conventions

- **Readability over cleverness**: small files, one clear structure per feature (handler → repo/SQL),
  no generics or reflection tricks, no extra layers unless needed.
- JSON is camelCase. Errors are `{"error": "message"}` with a proper status code.
- SQL uses `$n` placeholders only, never string-concatenated user input. Dynamic `ORDER BY` comes from a fixed map.
- Filter/enum labels (e.g. `steam` → "Steam") live in the backend; the frontend renders what it receives.
- Frontend: URL search params are the source of truth for store filters, sort and page.
- Styling: use design tokens (Tailwind theme classes like `bg-card`, `text-accent`), never raw hex in components.
- Phones and tablets = below Tailwind's `lg` (1024px): minimal header (menu drawer `MobileNav`, full-screen
  `<SearchBox fullscreen>`, cart icon links to `/cart`), store filters in a "Sort and filter" drawer, filter pills
  (`ActiveFilters.tsx`) open a bottom sheet instead of a dropdown. Drawers and sheets use `components/Drawer.tsx`
  (native modal `<dialog>`, `side="left" | "bottom"`). Phones (below `sm`) list store products as
  `ProductRowCard` rows; `useMediaQuery` picks the component when the markup differs, Tailwind classes otherwise.
- Keep `docs/GO_NOTES.md` updated whenever a new Go idiom is introduced.
- Git: commit after each working step with a clear conventional message (`feat:`, `fix:`, `chore:`, `docs:`).
- Work in phases; stop after each phase and summarize what was built, how to run it, and decisions made.

## Phases

1. **Scaffold** ✅ (done 2026-12-13): repo layout, docker-compose Postgres, migrations + seed, Go API (`/api/health`,
   `/api/products` with filters/sort/pagination, `/api/products/{slug}` with offers + sellers), Vite app with layout
   shell and basic store page, README.
2. **Deploy** ✅ (done 2026-12-13; live at https://eneba-internship-marketplace.vercel.app, backend
   https://marketplace-api-en6w.onrender.com; pushing to `main` auto-deploys both) (moved early so every later phase ships to a live URL): `backend/Dockerfile`, `render.yaml`
   (Render Blueprint, Docker, free tier), Neon Postgres, `frontend/vercel.json` (`/api/*` rewrite to Render +
   SPA fallback). The user does account/dashboard setup; secrets are entered only in dashboards.
3. **Search** ✅ (done 2026-12-13): `q` on product list with ranking, `/api/search/suggest`, header search dropdown
   (ARIA combobox, debounced), search results page = store page with `?q=` and a removable search chip.
4. **Product page** ✅ (done 2026-12-13): details, region note + per-platform activation guide (copy in
   `catalog/guides.go`), seller offer comparison (best price + others with the difference), sticky price box,
   description / activation tabs, `GET /api/products/{slug}/related` ("You might also like"). Buy buttons come in phase 6.
5. **Auth** ✅ (done 2026-12-13): `internal/auth` (register/login/logout/me, bcrypt, HS256 JWT in an httpOnly
   `session` cookie, `JWT_SECRET` generated by Render), `/login` + `/register` on an Eneba-style auth layout,
   header account menu, `RequireAuth` route guard with `?next=` return, `/orders` as a protected empty state.
6. **Cart + checkout + Stripe** ✅ (done 2026-12-13): localStorage cart + header badge, `/cart` page (server-priced
   quote, stock warnings, sign-in box), `POST /api/checkout` (pending order + key reservation), Stripe Checkout
   (EUR, card, test mode), confirmation via success page and signed webhook → idempotent `FinalizeOrder`, cancel
   and expiry release keys, `/orders` history + `/orders/:id` with reveal/copy keys, migration `0004_checkout.sql`.
   Production needs `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` in the Render dashboard and the Stripe webhook
   endpoint `https://marketplace-api-en6w.onrender.com/api/webhooks/stripe`.
7. **Homepage blocks** ✅ (done 2026-12-13): `/` is the homepage. `GET /api/homepage` (`internal/homepage`) returns
   the enabled `homepage_blocks` by position; block packages under `internal/blocks/` (herobanner, bestsellers,
   deals, newreleases; migration `0005` adds new releases) each own an endpoint + SQL; store sort `discount` backs
   the deals "View all". Frontend `features/home`: `blockRegistry.ts`, per-block query/skeleton/error/ErrorBoundary,
   full-width alternating bands, product carousels. Non-home pages render inside the `PageContainer` layout route.
8. **Styling pass**: match Eneba look across all pages, loading/empty/error states.
9. **Wrap-up** ✅ (done 2026-12-14): `scripts/export-chat-log.mjs` turns this folder's Claude Code transcripts into
   `docs/chat-log/` (one Markdown file per session + index; prompts and replies in full, tool calls shortened,
   private emails and credential-like strings redacted, sessions of other folders never included). **Re-run it as the
   last step before submitting** so the newest session is complete. README: "For reviewers" table and
   "Scope and decisions" (built / left out / shortcuts / how AI was used).

## Running locally

See `README.md`. Short version: `docker compose up -d` → `cd backend && go run ./cmd/api` → `cd frontend && npm run dev`.
