# keyhub

> **Homework assignment for the Eneba Software Engineer Internship. Not affiliated with Eneba.**

A digital-goods marketplace (game keys, gift cards, DLC, subscriptions) in the style of eneba.com,
built for an internship assignment ([docs/ASSIGNMENT.md](docs/ASSIGNMENT.md)).

## For reviewers

| Deliverable | Where |
|-------------|-------|
| Live app | **https://eneba-internship-marketplace.vercel.app** (the free backend sleeps when idle: the first request can take up to a minute) |
| Source | https://github.com/IgnasRazanskas/eneba-internship-marketplace |
| Agent chat log (full) | [docs/chat-log/](docs/chat-log/README.md): every prompt and reply, one file per session |
| Scope and decisions | [Scope and decisions](#scope-and-decisions) below |

**Test account** (shared, public on purpose; also shown on the sign-in page): `test@example.com` / `keyhub-test`.
Pay with the Stripe test card `4242 4242 4242 4242`, any future expiry date, any CVC. No real money is involved.

A full purchase: search "elden" in the header → product page → *Add to cart* or *Buy now* → cart →
*Sign in to check out* → *Proceed to payment* → pay on Stripe's test page → the order page shows the key
(*Reveal* / *Copy*). Past orders are under the account menu → *My orders*.

- **Backend**: Go (stdlib `net/http`, `pgx`), plain SQL, migrations applied on startup
- **Database**: PostgreSQL 16 with `pg_trgm`
- **Frontend**: Vite + React + TypeScript, React Router, TanStack Query, Tailwind CSS v4

The project plan, scope and conventions are in [CLAUDE.md](CLAUDE.md). Go idioms used here are explained
for C# developers in [docs/GO_NOTES.md](docs/GO_NOTES.md).

## Scope and decisions

The assignment leaves scope open ("a few features done extensively beat many fitting minimal requirements"). My
rule: build every part the assignment names, end to end and on the live URL, and nothing else. The depth went
where a real marketplace loses money or users: **checkout** (never sell one key twice, never charge without
delivering) and **search** (people type game names wrong).

### What is built, per part of the assignment

| Part | What it does | Where it goes further than the minimum |
|------|--------------|----------------------------------------|
| Store | Every product, filters for platform, region, type and price, 6 sort orders, paging | Facet counts per filter option; filters, sort and page live in the URL (shareable, Back works); a filter drawer and bottom sheets on phones |
| Homepage | Hero banner, best sellers, deals, new releases | The layout is a database table (reorder or hide a block with an `UPDATE`); each block type has its own backend package, endpoint and SQL; each block loads and fails on its own |
| Search | Header search on every page with live suggestions; the results page is the store with `?q=` | Typos (`hollw knigt`), partial names and accents (`pokemon` → Pokémon) via `pg_trgm`; ranked exact → prefix → word → contains → fuzzy; recent searches |
| Product page | Details and the offers of several sellers, cheapest first, with the difference to the best price | Region note, per-platform activation guide, "You might also like" |
| Checkout | localStorage cart → server-priced checkout → Stripe Checkout (test mode) → order with keys | Keys reserved in one transaction (`FOR UPDATE SKIP LOCKED`, 409 *before* paying when out of stock); payment confirmed by webhook **and** success page, idempotently; cancelled or expired payments release the keys; a late payment whose keys are gone is refunded |
| Auth | Register and sign in with email + password; checkout and orders require it | bcrypt, JWT in an `HttpOnly` `SameSite=Lax` cookie, `?next=` return after sign-in (same-site paths only), a failed sign-in doesn't reveal whether the email has an account (same message and timing) |
| Eneba styling | Colors, typography, spacing and components follow the eneba.com screenshots, on every page | Design tokens as CSS variables (one source of truth); phone and tablet layouts; loading, empty and error states |

The backend has 42 Go tests (11 files), including the database ones: two buyers racing for the last key,
double and concurrent payment confirmation, rollback of a partly out-of-stock cart, and the whole payment flow
against a fake Stripe server.

### Deliberately left out

- **Features visible on eneba.com but not in the assignment**: wishlist, reviews, the Plus subscription, wallet,
  language and currency switchers, notifications, seller dashboard, social login. They would add surface without
  showing anything the assignment asks for. The rule in the UI is *no dead buttons*: anything not built is not
  shown.
- **An admin UI or seller onboarding.** The catalog is seed data: 62 products, 8 sellers, 211 offers and 3,140
  fake keys, deterministic so every fresh database looks the same. Banners and homepage blocks are edited in SQL.
- **Product artwork.** A cover is a gradient generated from the product's slug with its name on it, instead of
  copyrighted game art.
- **Account extras**: password reset, email verification, server-side session revocation (sign-out deletes the
  cookie; a JWT stays valid until it expires).

### Shortcuts I chose, and why

- **One currency (EUR), money as integer cents** everywhere: no rounding errors, no currency switcher to fake.
- **No background jobs.** An abandoned reservation simply counts as available again once it expires (the
  `sellable_keys` view), so no cron is needed on a free host that sleeps.
- **A hand-written Stripe client** (four REST calls plus webhook signature checking) instead of the SDK, so every
  line of the payment path can be read and explained.
- **Stateless JWT sessions** instead of a session table: nothing to store or clean up; the trade-off is no
  server-side revocation (above).
- **Search without a dedicated engine.** `pg_trgm` in Postgres is enough for this catalog; Elasticsearch or
  similar would be the next step at real catalog sizes.
- **Plain stdlib Go** (`net/http` routing, `pgx`, SQL in repo files, no ORM or framework), because Go was new to
  me and I have to be able to explain every line. [docs/GO_NOTES.md](docs/GO_NOTES.md) maps each Go idiom used to
  its C# equivalent.

### How AI was used

The code was written by Claude Code (an AI coding agent) in VS Code, one session per phase. I set the scope,
the stack and the rules in [CLAUDE.md](CLAUDE.md) (read by the agent at the start of every session), gave each
phase's requirements, reviewed the result in the browser, asked for changes, and did all account and secret setup
(Neon, Render, Vercel, Stripe) in the dashboards myself, so no secret ever appeared in the chat. The full
conversation is in [docs/chat-log/](docs/chat-log/README.md).

## Run locally

Prerequisites: Docker, Go 1.22+, Node 20+.

```bash
# 1. Database (Postgres 16 on host port 5433)
docker compose up -d

# 2. API on http://localhost:8080 — applies migrations + seed data on first start
cd backend
go run ./cmd/api

# 3. Frontend on http://localhost:5173 (in another terminal) — proxies /api to the Go server
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

No environment variables are needed to browse locally: the backend falls back to the docker-compose database.
See [.env.example](.env.example) for the variables production uses.

**To try checkout locally**, copy `.env.example` to `.env` (repository root, gitignored) and set
`STRIPE_SECRET_KEY` to your Stripe **test-mode** secret key (`sk_test_...`). The backend reads `.env` in
development only. Pay with card `4242 4242 4242 4242`, any future expiry date, any CVC. No webhook is needed locally:
the success page confirms the payment with Stripe itself.

### Tests

```bash
cd backend
go test ./...
```

The database tests (orders, checkout, payments) create a throwaway database on the docker-compose server, apply
all migrations and drop it afterwards, so `docker compose up -d` must be running. Without it they are skipped.
`TEST_DATABASE_URL` points them at another server.

### Reset the database

All data comes from the seed migration, so a reset is safe:

```bash
docker compose down -v   # deletes the database volume
docker compose up -d     # the next API start re-applies migrations + seed
```

## API

| Method | Path                    | Description |
|--------|-------------------------|-------------|
| GET    | `/api/health`           | `{"status":"ok"}` when the API can reach the database |
| GET    | `/api/products`         | Paged product list with filters, sort and facet counts |
| GET    | `/api/products/{slug}`  | One product with its in-stock seller offers (cheapest first), region note and activation guide |
| GET    | `/api/products/{slug}/related` | Up to 8 similar in-stock products: `{"items"}`. Score = matching type + genre + platform, plus name similarity |
| GET    | `/api/search/suggest?q=`| Top 6 matches for the header search dropdown: `{"query", "items", "total"}`. Fewer than 2 characters → no items |

`GET /api/products` query parameters (all optional):

| Param      | Example            | Notes |
|------------|--------------------|-------|
| `q`        | `eldn ring`        | search by name, up to 100 characters; tolerant of typos, partial names and accents |
| `platform` | `steam,xbox`       | comma-separated: `steam`, `xbox`, `playstation`, `nintendo`, `ea_app`, `ubisoft_connect` |
| `region`   | `europe`           | `global`, `europe`, `north_america` |
| `type`     | `game,dlc`         | `game`, `gift_card`, `dlc`, `subscription` |
| `minPrice` | `500`              | cents, compared with the cheapest in-stock offer |
| `maxPrice` | `3000`             | cents |
| `sort`     | `price_asc`        | `popular` (default), `price_asc`, `price_desc`, `newest`, `discount`, `name`; with `q` also `relevance` (then the default) |
| `page`     | `2`                | 1-based |
| `pageSize` | `24`               | 1–60, default 24 |

### How search works

Names and queries are compared accent-folded and lowercased (`search_normalize()`, migration `0003`), so
`pokemon` finds "Pokémon". A product matches when its name **contains** the query, or when pg_trgm's
`word_similarity` is at least **0.5**, which catches typos (`hollw knigt` → Hollow Knight). Results are ranked
exact name → name starts with the query → a word starts with it → contains it → typo-only match, then by
closeness and popularity. The same code serves the store's `q` filter and the suggest endpoint
(`backend/internal/catalog/search.go`). The search results page is the store page with `?q=`, so filters,
facet counts, sorting and paging all work on search results too.

### Homepage

| Method | Path | Response |
|--------|------|----------|
| GET | `/api/homepage` | `{"blocks": [{"id", "type", "title", "config"}]}`: the **enabled** rows of `homepage_blocks`, ordered by `position` (ties by `id`) |
| GET | `/api/blocks/hero-banner` | `{"items": [{"id", "title", "subtitle", "ctaLabel", "linkUrl", "imageUrl"}]}`: active rows of `banners`, in order |
| GET | `/api/blocks/best-sellers?limit=` | `{"items": [product], "viewAllUrl"}`: in-stock products with the most units sold |
| GET | `/api/blocks/deals?limit=` | same shape: products whose cheapest in-stock offer is discounted, biggest discount (%) first |
| GET | `/api/blocks/new-releases?limit=` | same shape: released products (date ≤ today), newest first |

`limit` is 1–24 (default 10); the homepage passes it from the block's `config`.

How it works:

- **The layout is data.** `homepage_blocks` lists the blocks (`type`, `title`, `position`, `enabled`, per-type
  `config` JSON). Reordering or hiding a block is an `UPDATE`, no deploy. `GET /api/homepage` returns only the
  layout, no content (`backend/internal/homepage`).
- **One package per block type**, each with its own endpoint and SQL over its own data source
  (`backend/internal/blocks/<type>`). Product rows share `blocks.ProductRow` / `blocks.ParseLimit` and the
  catalog's card columns, so every product card in the API has the same shape. Each "View all" link is a store
  URL with the same ordering (`sort=popular`, `sort=discount`, `sort=newest`).
- **Frontend** (`frontend/src/features/home`): `blockRegistry.ts` maps a type to a component; types it doesn't
  know are skipped. Each block fetches its own endpoint with its own skeleton and error state ("Try again"), and
  sits in its own error boundary, so a block that fails to load or to render never takes the page down with it.
  A block with nothing to show (e.g. no deals) leaves its section out.
- **Adding a block type**: a backend package + endpoint registered in `main.go`, a component, one registry
  line, and a `homepage_blocks` row (migration).

### Auth

| Method | Path                  | Body | Response |
|--------|-----------------------|------|----------|
| POST   | `/api/auth/register`  | `{"email", "password"}` | `201 {"user": {"id", "email"}}` + session cookie. 400 invalid email / password under 8 characters, 409 email taken |
| POST   | `/api/auth/login`     | `{"email", "password"}` | `200 {"user"}` + session cookie. 401 `Incorrect email or password` (same message for an unknown email) |
| POST   | `/api/auth/logout`    | — | `204`, cookie removed |
| GET    | `/api/auth/me`        | — | `200 {"user": {...}}` when signed in, `{"user": null}` for a guest |

How it works (`backend/internal/auth`):

- **Email is the login.** It is trimmed and lowercased; a unique index on `lower(email)` guarantees one account
  per address, even for two simultaneous registrations.
- **Passwords** are hashed with bcrypt (cost 10). 8 to 72 bytes (bcrypt ignores anything past 72). Sign-in with
  an unknown email still runs a bcrypt comparison, so response time doesn't reveal which emails exist.
- **Session** = a JWT (HS256, user id + 7-day expiry) signed with `JWT_SECRET`, stored in a cookie that is
  `HttpOnly` (JavaScript can't read it), `SameSite=Lax` (not sent with cross-site POSTs, which blocks CSRF) and
  `Secure` in production. Nothing is stored server-side; signing out deletes the cookie.
- **Test account**: migration `0007_test_account.sql` creates `test@example.com` (password `keyhub-test`, stored
  as a bcrypt hash) so reviewers can check out without registering; `TEST_ACCOUNT` in `frontend/src/config.ts`
  shows it on the sign-in page.
- **Protected endpoints** wrap their handler in `sessions.RequireUser(...)`, which answers 401 without a valid
  session and otherwise exposes the user id via `auth.UserID(ctx)`.
- **Frontend**: the current user is one TanStack Query entry (`useCurrentUser`). `RequireAuth` guards routes
  (`/orders`, `/orders/:id`, `/checkout/*`) and sends guests to `/login?next=<page>`; after signing in they return there. `next` only
  accepts same-site paths, so the login page can't be abused as an open redirect.

### Cart, checkout and orders

| Method | Path | Auth | Body → Response |
|--------|------|------|-----------------|
| POST | `/api/cart/quote` | — | `{"items": [{"offerId", "quantity"}]}` → `{"lines", "unavailableOfferIds", "itemCount", "totalCents"}`: current prices and stock |
| POST | `/api/checkout` | user | `{"items": [...]}` → `201 {"orderId", "checkoutUrl"}`. 409 when out of stock (nothing reserved, nothing charged) |
| POST | `/api/checkout/confirm` | user | `{"sessionId"}` → `{"orderId", "status"}`: checks the payment with Stripe and delivers the keys |
| POST | `/api/orders/{id}/cancel` | owner | → `{"orderId", "status"}`: closes the payment page, releases the keys |
| GET | `/api/orders` | user | → `{"items": [Order]}`, newest first, without keys |
| GET | `/api/orders/{id}` | owner | → `Order` with the delivered keys |
| POST | `/api/webhooks/stripe` | Stripe signature | Stripe events `checkout.session.completed` / `checkout.session.expired` |

"owner": another user's order answers **404**, exactly like an order that doesn't exist, so order ids can't be probed.

Errors are returned as `{"error": "message"}` with a matching status code (400 for bad params, 401, 404, 409, 500, 502
when Stripe can't be reached, 503 when payments aren't configured).

## Checkout and payments

The cart lives in `localStorage` (it works for guests) and holds only offer ids and quantities. Prices always come
from the server: the cart page asks `/api/cart/quote`, and checkout prices everything again.

**Keys** move through `available → reserved → sold`. A reservation belongs to one order item and has an expiry
(`reserved_until`, 40 minutes). **Orders** move from `pending` to `paid`, `cancelled` (payment page left or expired)
or `failed` (the payment couldn't start, or a late payment was refunded).

Step by step:

1. **Checkout** (`POST /api/checkout`, sign-in required). One database transaction loads the offers' current prices,
   creates a `pending` order with its items, and reserves the keys:
   `SELECT ... FROM sellable_keys ... FOR UPDATE SKIP LOCKED`, then marks them `reserved`. If any line can't get
   enough keys, the whole transaction is rolled back and the buyer gets a 409 *before* any payment.
2. **Payment page**. The server creates a Stripe Checkout Session in EUR from the order's own amounts and sends the
   browser there. The session closes after 31 minutes, and the reservation lasts 40, so a payment made at the last
   second still finds its keys while the confirmation is on its way.
3. **Confirmation**, from two directions, both ending in the same `FinalizeOrder`:
   - the buyer returns to `/checkout/success?session_id=...` and the frontend calls `/api/checkout/confirm`. The
     server doesn't trust the URL: it asks the Stripe API whether that session is paid;
   - Stripe calls `POST /api/webhooks/stripe`, signed with HMAC-SHA256; the signature and its timestamp are checked.

   `FinalizeOrder` locks the order row, so concurrent calls run one after another, and a second call sees `paid` and
   does nothing. It turns the reserved keys into `sold` and the order into `paid` in one transaction.
4. **Keys**: the order page shows them masked, with *Reveal* and *Copy*. Only `sold` keys are ever returned.

**Cancelling**: Stripe's back link opens `/checkout/cancel`, which calls `/api/orders/{id}/cancel`. The server first
tells Stripe to expire the session, so it can't be paid any more, then releases the keys. If Stripe says the session
was already paid, the order is delivered instead. An expired payment page (webhook `checkout.session.expired`) is
handled the same way. Starting a new checkout cancels the buyer's earlier unpaid one, so pressing Back on the payment
page doesn't leave the buyer's own keys blocked.

**Lazy expiry, no cron**: the `sellable_keys` view (migration `0004`) counts a reservation past its expiry as
available. Stock counts and new reservations read that view, so an abandoned checkout's keys are simply taken by the
next buyer. Pending orders are also refreshed from Stripe when their owner opens them.

**Late payment edge case**: if the confirmation arrives after the reservation expired *and* another buyer took the
keys, `FinalizeOrder` reserves replacements from the same offer. If the offer sold out, the order becomes `failed` and
the payment is refunded through the Stripe API (idempotent per payment).

Stripe is called with a small hand-written client (`backend/internal/stripe`, four REST calls plus webhook signature
checking) rather than the SDK, so every line of the payment path can be read and explained. The server refuses to
start with a live key: test mode only.

Tests (`backend/internal/orders/*_test.go`) cover two buyers racing for the last key, `FinalizeOrder` called twice and
concurrently, out of stock (including rollback of a multi-line cart), expired reservations being resold, release
never undoing a payment, order privacy over HTTP, and the whole payment flow end to end against a fake Stripe server
(success page, webhook with forged and repeated deliveries, cancel, expiry, refund).

## Deployment

- **Live app: https://eneba-internship-marketplace.vercel.app**
- Backend: https://marketplace-api-en6w.onrender.com/api/health

| Part     | Host | Config |
|----------|------|--------|
| Frontend | Vercel (root directory `frontend`) | [frontend/vercel.json](frontend/vercel.json): `/api/*` is rewritten to the Render backend, everything else falls back to `index.html` |
| Backend  | Render, Docker, free tier | [render.yaml](render.yaml) + [backend/Dockerfile](backend/Dockerfile); health check `/api/health` |
| Database | Neon Postgres, free tier | `DATABASE_URL` set in the Render dashboard |
| Secrets  | Render dashboard | `JWT_SECRET` is generated by Render (`generateValue` in render.yaml), never copied anywhere. `STRIPE_SECRET_KEY` (test mode) and `STRIPE_WEBHOOK_SECRET` are entered in the dashboard |
| Payments | Stripe, test mode | Webhook endpoint `https://marketplace-api-en6w.onrender.com/api/webhooks/stripe` with events `checkout.session.completed` and `checkout.session.expired` |

The browser only ever talks to the Vercel domain. Vercel forwards `/api/*` to Render, so cookies are
same-origin and no CORS setup is needed. Migrations and seed data run automatically when the backend starts.

Note: Render's free tier sleeps after ~15 minutes without traffic, so the first request after a pause can
take up to a minute.

## Project layout

```
backend/    Go API — cmd/api (entry point), internal/<feature> (handler → repo/SQL), migrations/
frontend/   React app — src/api, src/components, src/features/<feature>, src/styles (design tokens)
docs/       assignment text, Go notes, chat-log/ (the agent conversation)
scripts/    export-chat-log.mjs: turns Claude Code's session transcripts into docs/chat-log/
```

### Updating the chat log

```bash
node scripts/export-chat-log.mjs
```

It reads this folder's Claude Code transcripts (`~/.claude/projects/<repo path>/*.jsonl`) and rewrites
`docs/chat-log/`. Private email addresses and anything that looks like a credential are redacted, and the export
stops if a secret-like string survives.
