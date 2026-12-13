# Session 5: Phase 6 checkout and Stripe payments

2026-12-13 18:20 – 18:47 (UTC+2) · Claude Code session `5910d799-bfa0-4281-bb5a-506d888adddf` · 1 prompts, 46 replies, 125 tool calls

[← all sessions](README.md)

---

### 🧑 User · 18:20

> read claude.md and do phase 6  
>   
> be aware:  
> - cart in localstorage, header cart icon with count, cart page, checkout requries sign in  
> - POST /api/checkout: server recomputes prices from offer id, creates a pending order, and reserves keys in one transaction. if not enough stock, fail cleanly before any payment. expired reservations count as available again (lazy expiry, no cron)  
> - create a stripe checkout session (eur, test mode) and redirect user to it.  
> - payment confirmation: one idempotent finalizeOrder function (reserved -&gt; sold, order -&gt; paid) called form both the stripe webhook (signature verified) and the sucecss page return (verify the session via stripe api) calling it twice must be safe  
> - order page shows the delivered keys with reveal + copy button. order history page lists the users orders.  
> - authorization: a user can only see hteir own orders (404 for others)  
> - cancelled/failed payment releases the reservation  
> - stripe keys only in .env  
> - go tests for: reservation under concurrency (two buyers, one key left), finalize idempotency, out of stock.  
> - in the summary explain the full payment flow step by step in plain words.  

### 🤖 Claude · 18:21

I'll start by getting oriented in the codebase: the backend structure, the auth package, migrations, and the frontend.

<details><summary>🔧 Bash: List tracked files and read the assignment</summary>

```bash
git ls-files | grep -v '^design-ref' && echo --- && cat docs/ASSIGNMENT.md | head -80
```

**Output**

```
.env.example
.gitattributes
.gitignore
CLAUDE.md
README.md
backend/.dockerignore
backend/Dockerfile
backend/cmd/api/main.go
backend/go.mod
backend/go.sum
backend/internal/auth/auth_test.go
backend/internal/auth/handler.go
backend/internal/auth/model.go
backend/internal/auth/password.go
backend/internal/auth/repo.go
backend/internal/auth/session.go
backend/internal/auth/validate.go
backend/internal/catalog/filters.go
backend/internal/catalog/guides.go
backend/internal/catalog/guides_test.go
backend/internal/catalog/handler.go
backend/internal/catalog/labels.go
backend/internal/catalog/model.go
backend/internal/catalog/params.go
backend/internal/catalog/params_test.go
backend/internal/catalog/repo.go
backend/internal/catalog/search.go
backend/internal/config/config.go
backend/internal/database/database.go
backend/internal/database/migrate.go
backend/internal/httpx/json.go
backend/internal/httpx/middleware.go
backend/migrations/0001_schema.sql
backend/migrations/0002_seed.sql
backend/migrations/0003_search.sql
backend/migrations/embed.go
docker-compose.yml
docs/ASSIGNMENT.md
docs/GO_NOTES.md
frontend/index.html
… (120 more lines)
```

</details>

<details><summary>🔧 Bash: Read backend entry point, config and database code</summary>

```bash
cat backend/cmd/api/main.go backend/internal/config/config.go backend/internal/database/database.go backend/internal/database/migrate.go backend/go.mod
```

**Output**

```
// Command api is the marketplace HTTP server.
// Startup order: config → database → migrations → routes → listen.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/auth"
	"marketplace/internal/catalog"
	"marketplace/internal/config"
	"marketplace/internal/database"
	"marketplace/internal/httpx"
	"marketplace/migrations"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	slog.Info("starting", "env", cfg.Env)

	// ctx is cancelled on Ctrl+C or SIGTERM (what Render sends on deploy), which triggers a graceful shutdown.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
… (246 more lines)
```

</details>

<details><summary>🔧 Bash: Read schema, search migration and part of the seed</summary>

```bash
cat backend/migrations/0001_schema.sql backend/migrations/0003_search.sql && head -c 6000 backend/migrations/0002_seed.sql && echo && grep -n -i "product_keys\|insert into offers\|insert into sellers" backend/migrations/0002_seed.sql | head -30
```

**Output**

```
-- 0001: core schema.
-- Conventions: bigserial ids, money as integer cents, enum-like columns as text + CHECK
-- (easy to read and to extend with a later migration).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE users (
    id            bigserial PRIMARY KEY,
    email         text        NOT NULL,          -- stored lowercased; it is the login
    password_hash text        NOT NULL,          -- bcrypt
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE products (
    id           bigserial PRIMARY KEY,
    slug         text        NOT NULL UNIQUE,
    name         text        NOT NULL,
    description  text        NOT NULL DEFAULT '',
    platform     text        NOT NULL CHECK (platform IN ('steam', 'xbox', 'playstation', 'nintendo', 'ea_app', 'ubisoft_connect')),
    region       text        NOT NULL CHECK (region IN ('global', 'europe', 'north_america')),
    type         text        NOT NULL CHECK (type IN ('game', 'gift_card', 'dlc', 'subscription')),
    genre        text,                           -- NULL for gift cards / subscriptions
    cover_url    text,                           -- NULL = frontend renders a generated cover
    release_date date,
    created_at   timestamptz NOT NULL DEFAULT now()
);
-- Trigram index: powers ILIKE '%partial%' and similarity() typo-tolerant search on names.
CREATE INDEX products_name_trgm_idx ON products USING gin (name gin_trgm_ops);
CREATE INDEX products_platform_idx ON products (platform);
CREATE INDEX products_region_idx ON products (region);
CREATE INDEX products_type_idx ON products (type);

CREATE TABLE sellers (
    id         bigserial PRIMARY KEY,
    name       text         NOT NULL UNIQUE,
    rating     numeric(4,1) NOT NULL CHECK (rating BETWEEN 0 AND 100), -- % positive feedback, like Eneba shows
    created_at timestamptz  NOT NULL DEFAULT now()
);

… (184 more lines)
```

</details>

<details><summary>🔧 Bash: Read auth session, handler, tests and httpx helpers</summary>

```bash
cat backend/internal/auth/session.go backend/internal/auth/handler.go backend/internal/auth/auth_test.go backend/internal/httpx/json.go backend/internal/httpx/middleware.go
```

**Output**

```
package auth

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"marketplace/internal/httpx"
)

const (
	cookieName = "session"
	sessionTTL = 7 * 24 * time.Hour // signed-in users stay signed in for a week
)

// Sessions issues and checks session cookies. A session is a JWT signed with HMAC-SHA256: the payload
// says which user it is for and until when, and the signature proves the server made it. Nothing is
// stored server-side, so checking a session needs no database query.
type Sessions struct {
	secret []byte
	secure bool // Secure cookie flag: only send over HTTPS. Off locally, where the dev server is plain HTTP.
}

func NewSessions(secret string, secure bool) *Sessions {
	return &Sessions{secret: []byte(secret), secure: secure}
}

// start signs a token for userID and sets it as the session cookie.
func (s *Sessions) start(w http.ResponseWriter, userID int64) error {
	now := time.Now()
	claims := jwt.RegisteredClaims{
		Subject:   strconv.FormatInt(userID, 10), // "sub" is a string in the JWT standard
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(sessionTTL)),
	}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(s.secret)
… (468 more lines)
```

</details>

<details><summary>🔧 Bash: Read the seed's sellers, offers and keys section</summary>

```bash
sed -n 100,260p backend/migrations/0002_seed.sql
```

**Output**

```
        WHEN 'game' THEN format(
            '%s is a game in the %s genre. You get a digital key for %s, delivered instantly after payment. Activation region: %s.',
            sp.name, sp.genre, pl.label, rg.label)
        WHEN 'dlc' THEN format(
            '%s is downloadable content. It requires the base game on %s. You get a digital key, delivered instantly after payment. Activation region: %s.',
            sp.name, pl.label, rg.label)
        WHEN 'gift_card' THEN format(
            '%s adds funds to your %s account wallet. The code is delivered instantly after payment. Redeemable in: %s.',
            sp.name, pl.label, rg.label)
        ELSE format(
            '%s on %s. The code is delivered instantly after payment and can be stacked with an existing membership. Activation region: %s.',
            sp.name, pl.label, rg.label)
    END,
    sp.platform, sp.region, sp.type, sp.genre, sp.release_date
FROM seed_products sp
JOIN (VALUES ('steam', 'Steam'), ('xbox', 'Xbox'), ('playstation', 'PlayStation'), ('nintendo', 'Nintendo'),
             ('ea_app', 'EA app'), ('ubisoft_connect', 'Ubisoft Connect')) AS pl (value, label) ON pl.value = sp.platform
JOIN (VALUES ('global', 'Global'), ('europe', 'Europe'), ('north_america', 'North America')) AS rg (value, label)
     ON rg.value = sp.region
ORDER BY sp.name;

-- ---------------------------------------------------------------------------------------------
-- Sellers
-- ---------------------------------------------------------------------------------------------
INSERT INTO sellers (name, rating) VALUES
('NordKeys',         99.6),
('KeyForge Store',   99.2),
('Arcadia Digital',  99.0),
('PixelVault',       98.7),
('CodeCrate',        98.1),
('GameHub Express',  97.9),
('LootLane',         96.4),
('StarSeller Games', 95.8);

-- ---------------------------------------------------------------------------------------------
-- Offers: 2-5 random distinct sellers per product, priced around base_cents.
-- Gift cards stay close to face value; other products vary more. ~30% of offers are "deals"
-- (have an old_price_cents). Prices end in 9 cents, like a real store.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE seed_products ADD COLUMN offer_count int;
… (89 more lines)
```

</details>

<details><summary>🔧 Bash: Read catalog and auth repos, models and handlers</summary>

```bash
cat backend/internal/catalog/repo.go backend/internal/catalog/model.go backend/internal/catalog/handler.go backend/internal/auth/repo.go backend/internal/auth/model.go
```

**Output**

```
package catalog

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrNotFound is returned when a product doesn't exist.
var ErrNotFound = errors.New("not found")

// Repo runs the catalog's SQL queries.
type Repo struct {
	db *pgxpool.Pool
}

func NewRepo(db *pgxpool.Pool) *Repo {
	return &Repo{db: db}
}

// summaryColumns are selected from the product_listing view in the order scanSummary expects.
const summaryColumns = `
	id, slug, name, platform, region, type, genre, cover_url,
	to_char(release_date, 'YYYY-MM-DD'), min_price_cents, min_old_price_cents, offer_count`

// scanSummary reads one row selected with summaryColumns.
// pgx.Row is an interface satisfied by both a single QueryRow result and a row of Query.
func scanSummary(row pgx.Row) (ProductSummary, error) {
	var s ProductSummary
	var platform, region, productType string
	err := row.Scan(
		&s.ID, &s.Slug, &s.Name, &platform, &region, &productType, &s.Genre, &s.CoverURL,
		&s.ReleaseDate, &s.MinPriceCents, &s.MinOldPriceCents, &s.OfferCount,
	)
	if err != nil {
		return s, err
	}
… (532 more lines)
```

</details>

<details><summary>🔧 Bash: Read frontend app shell, api client and auth hooks</summary>

```bash
cat frontend/src/App.tsx frontend/src/api/client.ts frontend/src/api/auth.ts frontend/src/config.ts frontend/src/lib/money.ts frontend/src/features/auth/useAuth.ts frontend/src/features/auth/RequireAuth.tsx frontend/src/features/auth/redirect.ts
```

**Output**

```
import { Navigate, Route, Routes } from "react-router";

import { Layout } from "./components/layout/Layout";
import { StorePage } from "./features/store/StorePage";
import { ProductPage } from "./features/product/ProductPage";
import { AuthLayout } from "./features/auth/AuthLayout";
import { LoginPage, RegisterPage } from "./features/auth/AuthForm";
import { RequireAuth } from "./features/auth/RequireAuth";
import { OrdersPage } from "./features/orders/OrdersPage";
import { NotFoundPage } from "./features/NotFoundPage";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/* The block-based homepage arrives in a later phase; until then "/" opens the store. */}
        <Route index element={<Navigate to="/store" replace />} />
        <Route path="store" element={<StorePage />} />
        <Route path="product/:slug" element={<ProductPage />} />

        {/* Signed-in users only: guests are sent to /login?next=<this page>. */}
        <Route element={<RequireAuth />}>
          <Route path="orders" element={<OrdersPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Sign-in pages have their own minimal layout, like Eneba's. */}
      <Route element={<AuthLayout />}>
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
      </Route>
    </Routes>
  );
}
// Thin fetch wrapper. All requests go to the same origin under /api
// (Vite proxy in dev, Vercel rewrites in production), so the session cookie is sent automatically.

export class ApiError extends Error {
… (217 more lines)
```

</details>

<details><summary>🔧 Bash: Read header, user menu, orders page and product price/offer components</summary>

```bash
cat frontend/src/components/layout/Header.tsx frontend/src/features/auth/UserMenu.tsx frontend/src/features/orders/OrdersPage.tsx frontend/src/features/product/PriceBox.tsx frontend/src/features/product/OfferList.tsx
```

**Output**

```
import { Link, NavLink, useLocation } from "react-router";

import { BRAND_NAME } from "../../config";
import { SearchBox } from "../../features/search/SearchBox";
import { UserMenu } from "../../features/auth/UserMenu";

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

        <div className="ml-auto">
          <UserMenu />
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
… (405 more lines)
```

</details>

<details><summary>🔧 Bash: Read design tokens, catalog api, product page and vite config</summary>

```bash
cat frontend/src/styles/index.css frontend/src/api/catalog.ts frontend/src/features/product/ProductPage.tsx frontend/vite.config.ts frontend/package.json
```

**Output**

```
@import "tailwindcss";

/*
 * Design tokens — the single source of truth for colors, fonts, radii and sizes.
 *
 * Tailwind v4 turns every variable in @theme into both a CSS variable and utility classes:
 *   --color-card        → bg-card, text-card, border-card, var(--color-card)
 *   --radius-button     → rounded-button
 *   --container-page    → max-w-page
 * Components must use these classes/variables, never raw hex values.
 */
@theme {
  /* Typography */
  --font-sans: "Metropolis", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;

  /* Surfaces */
  --color-page: #4618ac;            /* page background */
  --color-page-alt: #351084;        /* alternating darker section band */
  --color-header: #4618ac;          /* header background */
  --color-divider: rgb(0 0 0 / 0.25); /* line between header rows (categories bar) */
  --color-card: #1f0a4d;            /* product cards, panels */
  --color-card-hover: #2a1166;
  --color-panel: #5a2bd3;           /* raised panel on the page, e.g. the product page price box */
  --color-popover: #4c1cb8;         /* dropdown panels (search suggestions) */
  --color-popover-hover: #3b1294;   /* highlighted dropdown row */
  --color-field: rgb(255 255 255 / 0.08); /* input backgrounds on purple */
  --color-backdrop: #200b4e;        /* full-screen pages without the store header: sign in, register */
  --color-form-panel: #4a1bb0;      /* the form box on those pages */
  --color-form-field: #3b1294;      /* inputs inside the form box */
  --color-border: rgb(255 255 255 / 0.2);
  --color-border-strong: rgb(255 255 255 / 0.6);

  /* Brand / actions */
  --color-accent: #fad318;          /* primary yellow button */
  --color-accent-hover: #ffe14d;
  --color-on-accent: #1f0a4d;       /* text on yellow */

  /* Text */
  --color-text: #ffffff;
  --color-text-muted: rgb(255 255 255 / 0.72);
… (351 more lines)
```

</details>

<details><summary>🔧 Bash: Read env example, deploy config and README</summary>

```bash
cat .env.example render.yaml backend/Dockerfile docker-compose.yml .gitignore frontend/vercel.json && echo ---- && cat README.md
```

**Output**

```
# Environment variables the backend reads. Never commit real values (.env is gitignored).
#
# Locally you don't need to set anything: when DATABASE_URL is unset, the backend falls back to the
# docker-compose database below. In production every value must be set explicitly (in the Render dashboard).

# "development" (default) or "production". In production a missing DATABASE_URL is a startup error.
APP_ENV=development

# Postgres connection string (local docker-compose database on host port 5433).
# Production: the Neon connection string, with ?sslmode=require
DATABASE_URL=postgres://marketplace:marketplace@localhost:5433/marketplace?sslmode=disable

# Port the Go API listens on (Render sets this automatically)
PORT=8080

# Signs session tokens (the httpOnly "session" cookie). At least 32 characters.
# Locally a built-in development secret is used when unset; in production it is required.
# Production: generated by Render (render.yaml → generateValue), never copied anywhere.
JWT_SECRET=
# Render Blueprint: describes the backend service so it can be created from the dashboard
# (New → Blueprint → pick this repo). Secrets are NOT stored here: values marked `sync: false`
# are entered once in the Render dashboard.
services:
  - type: web
    name: marketplace-api
    runtime: docker
    plan: free
    region: frankfurt                 # keep close to the Neon database (AWS eu-central-1)
    dockerfilePath: ./backend/Dockerfile
    dockerContext: ./backend
    healthCheckPath: /api/health
    autoDeploy: true                  # redeploy on every push to the main branch
    envVars:
      - key: APP_ENV
        value: production
      - key: DATABASE_URL
        sync: false                   # set in the dashboard (Neon connection string)
      - key: JWT_SECRET
        generateValue: true           # Render creates a random secret once; it never appears in the repo
# Multi-stage build: compile in a full Go image, run in a tiny image that contains only the binary.
… (220 more lines)
```

</details>

<details><summary>🔧 Bash: Read the Go idioms notes</summary>

```bash
cat docs/GO_NOTES.md
```

**Output**

```
# Go notes for a C# developer

Every Go idiom used in this codebase, mapped to what you'd write in C#. Each entry points to a real
file. This file grows as new idioms appear.

## Project structure

| Go | C# equivalent | Where |
|----|---------------|-------|
| **Module** (`go.mod`, `module marketplace`) | A solution plus its NuGet references. Imports are paths inside the module: `marketplace/internal/catalog`. | `backend/go.mod` |
| **Package** = a folder; every file in it shares one namespace | A namespace + assembly in one. No `using` per file for same-package code. | `internal/catalog/*.go` |
| **`internal/`** folder | `internal` access modifier at assembly level: code outside `backend/` can't import it. | `backend/internal/` |
| **Capitalized = public, lowercase = private** (to the package) | `public` vs `internal`/`private`. `NewRepo` is exported, `scanSummary` is not. | everywhere |
| **`cmd/api/main.go`** with `package main` + `func main()` | `Program.cs` with `static void Main`. | `cmd/api/main.go` |
| **`//go:embed *.sql`** | Embedded resources (`<EmbeddedResource>`), read via `embed.FS`. | `migrations/embed.go` |

## Types

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`struct`** | A `class`/`record` with fields only. Methods are declared outside it. | `catalog/model.go` |
| **Method with receiver** `func (r *Repo) ListProducts(...)` | An instance method; `r` is `this`. `*Repo` = method can mutate / avoids copying. | `catalog/repo.go` |
| **Value receiver** `func (c Config) IsProduction() bool` | A method on a small immutable value (like a `readonly struct` method): `c` is a copy, so it can't change the original. | `internal/config/config.go` |
| **Constructor function** `NewRepo(db) *Repo` | A constructor. Go has none built in, so `NewX` is the convention. | `catalog/repo.go` |
| **Dependency passing** `catalog.NewHandler(catalog.NewRepo(pool))` | Constructor injection, wired by hand in `main` instead of a DI container. | `cmd/api/main.go` |
| **Struct tags** `` `json:"minPriceCents"` `` | `[JsonPropertyName("minPriceCents")]`. | `catalog/model.go` |
| **Pointer as nullable** `*int64`, `*string` | `long?`, `string?`. `nil` → JSON `null`, SQL `NULL` scans into `nil`. | `ProductSummary.MinPriceCents` |
| **Zero values**: `0`, `""`, `false`, `nil` | `default(T)`. Variables are never "unassigned". | `var total int` in `repo.go` |
| **Embedding** `type ProductDetail struct { ProductSummary; ... }` | Like inheriting fields from a base class. The JSON flattens the embedded fields into the same object. | `catalog/model.go` |
| **Slices** `[]Offer` | `List<Offer>`. `append(s, x)` returns the (maybe re-allocated) slice, so you always reassign. | `repo.go` |
| **nil slice vs empty slice** | `nil` slice → JSON `null`; `[]Offer{}` → `[]`. We initialise to empty so the frontend always gets arrays. | `repo.go` |
| **Maps** `map[string]int{}` | `Dictionary<string,int>`. Missing key returns the zero value (`counts["x"]` → 0), no exception. | `repo.go` `facet()` |
| **"comma ok" lookup** `guide, ok := activationGuides[platform]` | `TryGetValue`: `ok` says whether the key was there, so a missing key and a zero value can be told apart. | `catalog/guides.go` |
| **Elided types in literals** `map[string]Activation{"steam": {Summary: ...}}` | Like target-typed `new()` in C#: inside a map or slice literal the element type is known, so `{...}` is enough. | `catalog/guides.go` |
| **`any`** | `object`. | `httpx.WriteJSON(v any)`, `sqlFilter.args []any` |
| **Type assertion** `id, ok := v.(int64)` | `if (v is long id)`: converts an `any` back to a concrete type; `ok` is false (and `id` is 0) instead of throwing when it isn't one. | `auth.UserID` |
| **Package-level `var` with an initializer** `var dummyHash, _ = hashPassword(...)` | A `static readonly` field: computed once when the program starts. | `auth/password.go` |
| **Empty struct as a unique key** `type contextKey struct{}` | A `private static readonly object Key = new()`: a key no other package can create, so nobody can collide with it. | `auth/session.go` |
| **Interfaces are implicit** | No `: IFoo`. A type satisfies an interface just by having the methods. `pgx.Row` (has `Scan`) is satisfied by both `QueryRow`'s result and `Rows`. | `scanSummary(row pgx.Row)` |
| **`const` block** | `const` fields. | `catalog/filters.go`, `params.go` |
… (84 more lines)
```

</details>

<details><summary>🔧 Bash: Read main entry, layout, cover, spinner and small helpers</summary>

```bash
cat frontend/src/main.tsx frontend/src/components/layout/Layout.tsx frontend/src/components/ProductCover.tsx frontend/src/components/Spinner.tsx frontend/src/lib/date.ts frontend/src/lib/useDocumentTitle.ts frontend/src/features/NotFoundPage.tsx
```

**Output**

```
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import "@fontsource/metropolis/400.css";
import "@fontsource/metropolis/500.css";
import "@fontsource/metropolis/600.css";
import "@fontsource/metropolis/700.css";
import "@fontsource/metropolis/800.css";
import "./styles/index.css";

import { App } from "./App";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // catalog data changes rarely; avoid refetching on every focus
      retry: 1,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";

import { Header } from "./Header";
import { Footer } from "./Footer";

/** Page shell shared by every route: header, page content, footer. */
export function Layout() {
… (119 more lines)
```

</details>

<details><summary>🔧 Bash: Read auth form, product card and list design references</summary>

```bash
cat frontend/src/features/auth/AuthForm.tsx frontend/src/features/store/ProductCard.tsx && ls design-ref/ 2>/dev/null
```

**Output**

```
import { useId, useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router";

import { authPath, safeNextPath } from "./redirect";
import { useCurrentUser, useLogin, useRegister } from "./useAuth";
import { Spinner } from "../../components/Spinner";
import { useDocumentTitle } from "../../lib/useDocumentTitle";

const MIN_PASSWORD_LENGTH = 8; // the API's rule; checked here too so the browser can say so before submitting

/** Everything that differs between the two pages. */
const copy = {
  login: {
    title: "Sign in",
    switchPrompt: "New here?",
    switchLabel: "Create an account",
    switchTo: "/register",
    submit: "Sign in",
    pending: "Signing in…",
  },
  register: {
    title: "Create an account",
    switchPrompt: "Already have an account?",
    switchLabel: "Sign in",
    switchTo: "/login",
    submit: "Create account",
    pending: "Creating your account…",
  },
} as const;

type Mode = keyof typeof copy;

export function LoginPage() {
  return <AuthForm mode="login" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" />;
}

… (222 more lines)
```

</details>

<details><summary>💭 Thinking</summary>

I've finished reading the backend and the frontend shell, and next I'm checking the cart and checkout screenshots before writing the migration, the orders package, and the cart UI.

</details>

<details><summary>📄 Read design-ref\cart-page.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read design-ref\added-to-cart-modal.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read design-ref\header-cart-dropbox-loggedin.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read design-ref\checking-out-loading-screen.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read design-ref\empty-cart-dropbox.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read design-ref\product-page.png</summary>

**Output**

```
[image]
```

</details>

Status: I've read the code and the cart/checkout screenshots. Now checking the toolchain (Go, Docker, Stripe CLI) and whether a `.env` exists. I'll only list variable names, never values.

<details><summary>🔧 Bash: Check toolchain, Docker, git sync state and .env variable names</summary>

```bash
go version; node --version; docker ps --format '{{.Names}} {{.Status}}' 2>&1 | head; which stripe psql 2>&1; git status -sb | head -3; for f in .env backend/.env frontend/.env; do if [ -f "$f" ]; then echo "$f exists, variable names:"; grep -v '^\s*#' "$f" | grep '=' | cut -d= -f1; fi; done
```

**Output**

```
go version go1.27.4 windows/amd64
v24.19.0
eneba-internship-marketplace-db-1 Up About an hour (healthy)
which: no stripe in (/c/Users/Ignas/bin:/mingw64/bin:/usr/local/bin:/usr/bin:/bin:/mingw64/bin:/usr/bin:/c/Users/Ignas/bin:/c/WINDOWS/system32:/c/WINDOWS:/c/WINDOWS/System32/Wbem:/c/WINDOWS/System32/WindowsPowerShell/v1.0:/c/WINDOWS/System32/OpenSSH:/c/Program Files/nodejs:/c/Program Files/PuTTY:/c/Program Files/dotnet:/cmd:/c/Program Files/CODESYS-4:/c/Program Files/WSL:/c/Program Files/Go/bin:/c …
which: no psql in (/c/Users/Ignas/bin:/mingw64/bin:/usr/local/bin:/usr/bin:/bin:/mingw64/bin:/usr/bin:/c/Users/Ignas/bin:/c/WINDOWS/system32:/c/WINDOWS:/c/WINDOWS/System32/Wbem:/c/WINDOWS/System32/WindowsPowerShell/v1.0:/c/WINDOWS/System32/OpenSSH:/c/Program Files/nodejs:/c/Program Files/PuTTY:/c/Program Files/dotnet:/cmd:/c/Program Files/CODESYS-4:/c/Program Files/WSL:/c/Program Files/Go/bin:/c/U …
## main...origin/main
```

</details>

<details><summary>💭 Thinking</summary>

Toolchain checks out (Go 1.27, Docker DB up, main in sync, no .env or Stripe CLI yet); I'm now looking up the existing constraint names so the migration drops the right ones.

</details>

<details><summary>🔧 Bash: Inspect check constraint names and key counts in local DB</summary>

```bash
docker exec eneba-internship-marketplace-db-1 psql -U marketplace -d marketplace -c "SELECT conrelid::regclass, conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid IN ('orders'::regclass, 'product_keys'::regclass) AND contype = 'c';" -c "SELECT version FROM schema_migrations ORDER BY 1;" -c "SELECT status, count(*) FROM product_keys GROUP BY 1;"
```

**Output**

```
   conrelid   |          conname          |                             pg_get_constraintdef                              
--------------+---------------------------+-------------------------------------------------------------------------------
 orders       | orders_status_check       | CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text])))
 orders       | orders_total_cents_check  | CHECK ((total_cents >= 0))
 product_keys | product_keys_status_check | CHECK ((status = ANY (ARRAY['available'::text, 'sold'::text])))
 product_keys | product_keys_check        | CHECK (((status = 'sold'::text) = (order_item_id IS NOT NULL)))
(4 rows)

     version     
-----------------
 0001_schema.sql
 0002_seed.sql
 0003_search.sql
(3 rows)

  status   | count 
-----------+-------
 sold      |   855
 available |  2285
(2 rows)
```

</details>

<details><summary>💭 Thinking</summary>

Constraint names check out. I'm testing whether `FOR UPDATE SKIP LOCKED` works through a plain view, which decides if one `sellable_keys` view can define available stock.

</details>

<details><summary>🔧 Bash: Test row locking through a view in a rolled-back transaction</summary>

```bash
docker exec -i eneba-internship-marketplace-db-1 psql -U marketplace -d marketplace <<'SQL'
BEGIN;
CREATE VIEW tmp_sellable AS SELECT * FROM product_keys WHERE status = 'available';
WITH picked AS (SELECT id FROM tmp_sellable WHERE offer_id = 1 ORDER BY id LIMIT 2 FOR UPDATE SKIP LOCKED)
SELECT count(*) FROM picked;
ROLLBACK;
SQL
```

**Output**

```
BEGIN
CREATE VIEW
 count 
-------
     2
(1 row)

ROLLBACK
```

</details>

<details><summary>💭 Thinking</summary>

A single `sellable_keys` view can define "available stock" for catalog and checkout, since locking through a view works. I'm reading the remaining catalog helpers next.

</details>

<details><summary>🔧 Bash: Read catalog labels, params and migrations embed</summary>

```bash
cat backend/internal/catalog/labels.go && sed -n 1,60p backend/internal/catalog/params.go && cat backend/migrations/embed.go && cat backend/internal/auth/password.go | head -30
```

**Output**

```
package catalog

// The allowed values for each filter, in display order, with their UI labels.
// These must match the CHECK constraints in migrations/0001_schema.sql.
// The frontend never hardcodes these: it renders what the API returns.

var platforms = []Option{
	{Value: "steam", Label: "Steam"},
	{Value: "xbox", Label: "Xbox"},
	{Value: "playstation", Label: "PlayStation"},
	{Value: "nintendo", Label: "Nintendo"},
	{Value: "ea_app", Label: "EA app"},
	{Value: "ubisoft_connect", Label: "Ubisoft Connect"},
}

var regions = []Option{
	{Value: "global", Label: "Global"},
	{Value: "europe", Label: "Europe"},
	{Value: "north_america", Label: "North America"},
}

var productTypes = []Option{
	{Value: "game", Label: "Games"},
	{Value: "gift_card", Label: "Gift cards"},
	{Value: "dlc", Label: "DLC"},
	{Value: "subscription", Label: "Subscriptions"},
}

// findOption returns the option with the given value, or a fallback that shows the raw value.
func findOption(options []Option, value string) Option {
	for _, o := range options {
		if o.Value == value {
			return o
		}
	}
	return Option{Value: value, Label: value}
}

func isValidOption(options []Option, value string) bool {
	for _, o := range options {
… (96 more lines)
```

</details>

<details><summary>💭 Thinking</summary>

The plan is set: a migration adds reserved and sold key states with lazy expiry, plus Go Stripe and order packages and the frontend pieces. I'm starting with the migration.

</details>

<details><summary>✏️ Write backend\migrations\0004_checkout.sql (80 lines)</summary>

```
-- 0004: checkout. Keys can be reserved for a pending order while the buyer pays, an order remembers
-- its Stripe Checkout session, and an unpaid order can be cancelled.
--
-- Key lifecycle: available → reserved (for one order item, until reserved_until) → sold.
-- A reservation past reserved_until counts as available again (see sellable_keys below), so an
-- abandoned checkout gives its keys back without any background job ("lazy expiry").

ALTER TABLE product_keys ADD COLUMN reserved_until timestamptz;

ALTER TABLE product_keys DROP CONSTRAINT product_keys_status_check;
ALTER TABLE product_keys DROP CONSTRAINT product_keys_check;
ALTER TABLE product_keys ADD CONSTRAINT product_keys_status_check
    CHECK (status IN ('available', 'reserved', 'sold'));
-- available: no order item, no expiry · reserved: order item + expiry · sold: order item, no expiry
ALTER TABLE product_keys ADD CONSTRAINT product_keys_state_check
    CHECK (((status = 'available') = (order_item_id IS NULL))
       AND ((status = 'reserved') = (reserved_until IS NOT NULL)));

-- Reserved keys are looked up per offer (is the reservation expired?) like available ones.
CREATE INDEX product_keys_reserved_idx ON product_keys (offer_id) WHERE status = 'reserved';

-- The keys that can be sold right now. Every stock count and every reservation reads this view,
-- so "what counts as in stock" is defined in exactly one place.
CREATE VIEW sellable_keys AS
SELECT *
FROM product_keys
WHERE status = 'available'
   OR (status = 'reserved' AND reserved_until < now());

-- Same view as in 0001, but stock now comes from sellable_keys: keys reserved by someone else's
-- checkout don't count, expired reservations do.
CREATE OR REPLACE VIEW product_listing AS
SELECT
    p.id,
    p.slug,
    p.name,
    p.platform,
    p.region,
    p.type,
    p.genre,
    p.cover_url,
    p.release_date,
    cheapest.price_cents         AS min_price_cents,
    cheapest.old_price_cents     AS min_old_price_cents,
    COALESCE(stock.offer_count, 0) AS offer_count,
    COALESCE(sales.units_sold, 0)  AS units_sold
FROM products p
LEFT JOIN LATERAL (
    SELECT o.price_cents, o.old_price_cents
    FROM offers o
    WHERE o.product_id = p.id
      AND EXISTS (SELECT 1 FROM sellable_keys k WHERE k.offer_id = o.id)
    ORDER BY o.price_cents, o.id
    LIMIT 1
) cheapest ON true
LEFT JOIN LATERAL (
    SELECT count(*) AS offer_count
    FROM offers o
    WHERE o.product_id = p.id
      AND EXISTS (SELECT 1 FROM sellable_keys k WHERE k.offer_id = o.id)
… (19 more lines)
```

</details>

Now the catalog: its stock count switches to the view, and it exports label helpers for the orders package.

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- 		JOIN LATERAL (
- 			SELECT count(*) AS available
- 			FROM product_keys k
- 			WHERE k.offer_id = o.id AND k.status = 'available'
- 		) stock ON true
+ 		JOIN LATERAL (
+ 			SELECT count(*) AS available
+ 			FROM sellable_keys k  -- available keys plus expired reservations (migration 0004)
+ 			WHERE k.offer_id = o.id
+ 		) stock ON true
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\labels.go</summary>

```diff
- // findOption returns the option with the given value, or a fallback that shows the raw value.
+ // PlatformOption and RegionOption label a stored value for other packages (orders shows the platform
+ // and region of what was bought), so every label stays defined here.
+ func PlatformOption(value string) Option { return findOption(platforms, value) }
+ func RegionOption(value string) Option   { return findOption(regions, value) }
+ 
+ // findOption returns the option with the given value, or a fallback that shows the raw value.
```

</details>

Next, config: the Stripe keys and site URL, plus a small development-only `.env` loader so the keys can live in `.env`.

<details><summary>✏️ Write backend\internal\config\dotenv.go (51 lines)</summary>

```
package config

import (
	"log/slog"
	"os"
	"strings"
)

// dotEnvPaths are where a local .env file is looked for: the current folder, then its parent
// (the server is usually started from backend/, and .env sits in the repository root next to .env.example).
var dotEnvPaths = []string{".env", "../.env"}

// loadDotEnv copies KEY=VALUE lines from the first .env file it finds into the process environment.
// Development only: it lets secrets such as the Stripe test key live in a gitignored file instead of
// the shell. A variable that is already set in the real environment is never overwritten.
func loadDotEnv() {
	for _, path := range dotEnvPaths {
		data, err := os.ReadFile(path)
		if err != nil {
			continue // no file here, try the next place
		}

		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			key, value, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			key = strings.TrimSpace(key)
			value = unquote(strings.TrimSpace(value))
			if _, alreadySet := os.LookupEnv(key); !alreadySet {
				os.Setenv(key, value)
			}
		}
		// Only the file name is logged, never its contents.
		slog.Info("loaded environment variables from file", "path", path)
		return
	}
}

// unquote removes one pair of matching surrounding quotes: "abc" or 'abc' → abc.
func unquote(s string) string {
	if len(s) >= 2 && (s[0] == '"' || s[0] == '\'') && s[len(s)-1] == s[0] {
		return s[1 : len(s)-1]
	}
	return s
}
```

</details>

<details><summary>✏️ Write backend\internal\config\config.go (131 lines)</summary>

```
// Package config reads the server configuration from environment variables.
package config

import (
	"errors"
	"log/slog"
	"net/url"
	"os"
	"strings"
)

// localDatabaseURL matches docker-compose.yml. It is only a convenience for local development;
// in production (APP_ENV=production) DATABASE_URL must be set explicitly.
const localDatabaseURL = "postgres://marketplace:marketplace@localhost:5433/marketplace?sslmode=disable"

// localJWTSecret signs session tokens during local development only. Anyone can read it here,
// so production refuses to start without its own JWT_SECRET.
const localJWTSecret = "local-development-only-secret-do-not-use-in-production"

// localSiteURL is the Vite dev server, where Stripe sends the buyer back after paying.
const localSiteURL = "http://localhost:5173"

// minJWTSecretLength is in bytes: HS256 should get a key at least as long as its 256-bit output.
const minJWTSecretLength = 32

type Config struct {
	Env         string // "development" (default) or "production"
	DatabaseURL string
	Port        string
	JWTSecret   string // signs the session cookie's token

	// SiteURL is the public address of the frontend, e.g. https://eneba-internship-marketplace.vercel.app.
	// Stripe's payment page sends the buyer back to pages under it.
	SiteURL string
	// StripeSecretKey calls the Stripe API. Test mode only (sk_test_...). Empty in development = checkout disabled.
	StripeSecretKey string
	// StripeWebhookSecret checks that webhook requests really come from Stripe (whsec_...).
	// Empty in development = the webhook endpoint is disabled; the success page still confirms payments.
	StripeWebhookSecret string
}

func (c Config) IsProduction() bool {
	return c.Env == "production"
}

func Load() (Config, error) {
	// Locally, secrets may come from a .env file. Production gets them only from the real environment.
	if os.Getenv("APP_ENV") != "production" {
		loadDotEnv()
	}

	cfg := Config{
		Env:                 os.Getenv("APP_ENV"),
		DatabaseURL:         os.Getenv("DATABASE_URL"),
		Port:                os.Getenv("PORT"), // Render sets PORT itself
		JWTSecret:           os.Getenv("JWT_SECRET"),
		SiteURL:             strings.TrimRight(os.Getenv("SITE_URL"), "/"),
		StripeSecretKey:     os.Getenv("STRIPE_SECRET_KEY"),
		StripeWebhookSecret: os.Getenv("STRIPE_WEBHOOK_SECRET"),
	}
… (70 more lines)
```

</details>

Now the Stripe client: it covers the four API calls plus the webhook signature check.

<details><summary>✏️ Write backend\internal\stripe\client.go (193 lines)</summary>

```
// Package stripe is a small client for the few Stripe API calls checkout needs: create a Checkout
// Session (Stripe's hosted payment page), read one back, expire one, and refund a payment. It also
// checks webhook signatures (webhook.go).
//
// It calls Stripe's REST API directly with net/http instead of using the official SDK: these four calls
// are short enough to read in full, and the webhook check doesn't depend on the SDK's pinned API version.
//
// Stripe's API takes form-encoded bodies (nested fields as line_items[0][quantity]=2) and answers JSON.
package stripe

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const apiURL = "https://api.stripe.com/v1"

// Client calls the Stripe API with one secret key. It is safe for concurrent use.
type Client struct {
	secretKey string
	baseURL   string // apiURL, or a local fake server in tests
	http      *http.Client
}

func NewClient(secretKey string) *Client {
	return &Client{
		secretKey: secretKey,
		baseURL:   apiURL,
		// Without a timeout a hung connection would hold the buyer's request forever.
		http: &http.Client{Timeout: 20 * time.Second},
	}
}

// CheckoutSession is the part of Stripe's Checkout Session object this app reads.
type CheckoutSession struct {
	ID            string `json:"id"`
	URL           string `json:"url"`            // the hosted payment page; empty once the session is no longer open
	Status        string `json:"status"`         // "open", "complete" or "expired"
	PaymentStatus string `json:"payment_status"` // "paid" once the money is captured, otherwise "unpaid"
	AmountTotal   int64  `json:"amount_total"`   // cents
	Currency      string `json:"currency"`       // "eur"
	PaymentIntent string `json:"payment_intent"` // the payment's id, needed for a refund; empty until paid
}

// Session states this app acts on.
const (
	SessionExpired = "expired"
	PaymentPaid    = "paid"
)

// LineItem is one row on the payment page.
type LineItem struct {
	Name        string
… (132 more lines)
```

</details>

<details><summary>💭 Thinking</summary>

My client's idempotency key would collide across the local and Neon databases, since both share one Stripe test account and the seed gives them the same next order id. I'll switch refunds to key on the PaymentIntent id, which is globally unique.

</details>

<details><summary>✏️ Edit backend\internal\stripe\client.go</summary>

```diff
- // CreateCheckoutSession creates a payment page in euros, paid by card.
- // Creating it twice for the same order returns the same session (idempotency key), so a retried
- // request can never open two payments for one order.
- func (c *Client) CreateCheckoutSession(
+ // CreateCheckoutSession creates a payment page in euros, paid by card.
+ //
+ // No idempotency key here: order ids are only unique within one database, and the local and the deployed
+ // database share one Stripe test account, so "order 900" exists in both. Each order calls this once.
+ func (c *Client) CreateCheckoutSession(
```

</details>

<details><summary>✏️ Edit backend\internal\stripe\client.go</summary>

```diff
- 	var s CheckoutSession
- 	err := c.call(ctx, http.MethodPost, "/checkout/sessions", form, "checkout-order-"+orderID, &s)
- 	return s, err
- }
+ 	var s CheckoutSession
+ 	err := c.call(ctx, http.MethodPost, "/checkout/sessions", form, "", &s)
+ 	return s, err
+ }
```

</details>

<details><summary>✏️ Edit backend\internal\stripe\client.go</summary>

```diff
- // Refund gives back the full amount of a payment. The idempotency key makes repeating it harmless.
- func (c *Client) Refund(ctx context.Context, paymentIntentID string, orderID int64) error {
- 	form := url.Values{}
- 	form.Set("payment_intent", paymentIntentID)
- 	form.Set("metadata[order_id]", strconv.FormatInt(orderID, 10))
- 	var refund struct {
- 		ID string `json:"id"`
- 	}
- 	return c.call(ctx, http.MethodPost, "/refunds", form, "refund-order-"+strconv.FormatInt(orderID, 10), &refund)
- }
+ // Refund gives back the full amount of a payment. The idempotency key (the payment's own id, unique
+ // across all of Stripe) makes a repeated call return the first refund instead of trying again.
+ func (c *Client) Refund(ctx context.Context, paymentIntentID string, orderID int64) error {
+ 	form := url.Values{}
+ 	form.Set("payment_intent", paymentIntentID)
+ 	form.Set("metadata[order_id]", strconv.FormatInt(orderID, 10))
+ 	var refund struct {
+ 		ID string `json:"id"`
+ 	}
+ 	return c.call(ctx, http.MethodPost, "/refunds", form, "refund-"+paymentIntentID, &refund)
+ }
```

</details>

Now webhook signature verification:

<details><summary>✏️ Write backend\internal\stripe\webhook.go (99 lines)</summary>

```
package stripe

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"
)

// Event is a webhook notification, e.g. type "checkout.session.completed" with the session in Data.Object.
type Event struct {
	ID   string `json:"id"`
	Type string `json:"type"`
	Data struct {
		Object json.RawMessage `json:"object"` // decoded later, once Type says what it is
	} `json:"data"`
}

// Webhook event types this app handles.
const (
	EventSessionCompleted = "checkout.session.completed"
	EventSessionExpired   = "checkout.session.expired"
)

// signatureTolerance is how old a signed webhook may be. Rejecting old ones stops a recorded
// request from being replayed later (the timestamp is part of what is signed).
const signatureTolerance = 5 * time.Minute

var ErrInvalidSignature = errors.New("stripe: invalid webhook signature")

// VerifyWebhook checks that payload really comes from Stripe and returns the event in it.
//
// Stripe signs every webhook with the endpoint's secret and sends the result in the Stripe-Signature
// header: "t=<unix time>,v1=<hex HMAC-SHA256 of "<t>.<payload>">". Only someone who knows the secret
// can compute that value, so a matching signature proves the sender. During a secret rotation the
// header carries several v1 values; any one of them may match.
func VerifyWebhook(payload []byte, signatureHeader, secret string, now time.Time) (Event, error) {
	var timestamp string
	var signatures [][]byte
	for _, part := range strings.Split(signatureHeader, ",") {
		key, value, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		switch key {
		case "t":
			timestamp = value
		case "v1":
			if sig, err := hex.DecodeString(value); err == nil {
				signatures = append(signatures, sig)
			}
		}
	}
	if timestamp == "" || len(signatures) == 0 {
		return Event{}, ErrInvalidSignature
	}
… (38 more lines)
```

</details>

Now tests for the Stripe package: signature cases, plus a fake Stripe server that checks the exact request the client sends.

<details><summary>✏️ Write backend\internal\stripe\stripe_test.go (175 lines)</summary>

```
package stripe

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

const testWebhookSecret = "whsec_test_secret"

// signedHeader builds a Stripe-Signature header for payload, as Stripe would.
func signedHeader(payload []byte, secret string, at time.Time) string {
	t := fmt.Sprint(at.Unix())
	return "t=" + t + ",v1=" + hex.EncodeToString(sign(payload, t, secret))
}

func TestVerifyWebhook(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	payload := []byte(`{"id":"evt_1","type":"checkout.session.completed","data":{"object":{"id":"cs_test_1"}}}`)

	tests := []struct {
		name    string
		payload []byte
		header  string
		ok      bool
	}{
		{"valid", payload, signedHeader(payload, testWebhookSecret, now), true},
		{"valid among several signatures (secret rotation)", payload,
			signedHeader(payload, testWebhookSecret, now) + ",v1=" + strings.Repeat("ab", 32), true},
		{"signed with another secret", payload, signedHeader(payload, "whsec_other", now), false},
		{"payload changed after signing", []byte(strings.Replace(string(payload), "cs_test_1", "cs_test_2", 1)),
			signedHeader(payload, testWebhookSecret, now), false},
		{"too old (replayed)", payload, signedHeader(payload, testWebhookSecret, now.Add(-10*time.Minute)), false},
		{"missing header", payload, "", false},
		{"no v1 signature", payload, fmt.Sprintf("t=%d", now.Unix()), false},
		{"garbage", payload, "t=abc,v1=xyz", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			event, err := VerifyWebhook(tt.payload, tt.header, testWebhookSecret, now)
			if tt.ok {
				if err != nil {
					t.Fatalf("VerifyWebhook error = %v, want nil", err)
				}
				if event.Type != EventSessionCompleted || !strings.Contains(string(event.Data.Object), "cs_test_1") {
					t.Errorf("event = %+v, want the completed session", event)
				}
			} else if !errors.Is(err, ErrInvalidSignature) {
				t.Errorf("VerifyWebhook error = %v, want ErrInvalidSignature", err)
			}
		})
	}
… (114 more lines)
```

</details>

<details><summary>🔧 Bash: Format-check, vet and test the stripe and config packages</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && gofmt -l ./internal && go vet ./internal/stripe ./internal/config && go test ./internal/stripe 2>&1 | tail -20
```

**Output**

```
internal\stripe\stripe_test.go
ok  	marketplace/internal/stripe	1.091s
```

</details>

<details><summary>🔧 Bash: Apply gofmt to the stripe test file</summary>

```bash
gofmt -w internal/stripe/stripe_test.go && gofmt -l ./internal; echo "gofmt done"
```

**Output**

```
gofmt done
```

</details>

The Stripe package passes its tests. Next is a test-database helper: each test run gets its own throwaway Postgres database with all migrations applied.

<details><summary>✏️ Write backend\internal\testdb\testdb.go (91 lines)</summary>

```
// Package testdb gives database tests a throwaway Postgres database with every migration applied.
//
// It connects to the docker-compose database (or TEST_DATABASE_URL), creates a new database with a
// unique name next to it, and drops that database again when the tests finish. Tests never touch the
// development data, and two test runs at once don't see each other.
package testdb

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/database"
	"marketplace/migrations"
)

// defaultURL is the docker-compose database. The test database is created on the same server.
const defaultURL = "postgres://marketplace:marketplace@localhost:5433/marketplace?sslmode=disable"

// Create makes a fresh, migrated database and returns a pool for it plus a function that closes the
// pool and drops the database. It returns an error when no Postgres server is reachable, so callers
// can skip their database tests instead of failing.
func Create(ctx context.Context) (*pgxpool.Pool, func(), error) {
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		adminURL = defaultURL
	}

	admin, err := pgx.Connect(ctx, adminURL)
	if err != nil {
		return nil, nil, fmt.Errorf("connect to %s (is `docker compose up -d` running?): %w", redact(adminURL), err)
	}
	defer admin.Close(ctx)

	// The name is built from numbers only, so putting it into the SQL text is safe.
	// (CREATE DATABASE can't take a $1 parameter.)
	name := fmt.Sprintf("marketplace_test_%d_%d", os.Getpid(), time.Now().UnixNano())
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		return nil, nil, fmt.Errorf("create test database: %w", err)
	}

	drop := func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		conn, err := pgx.Connect(ctx, adminURL)
		if err != nil {
			return
		}
		defer conn.Close(ctx)
		conn.Exec(ctx, "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
	}

	testURL, err := url.Parse(adminURL)
	if err != nil {
		drop()
… (30 more lines)
```

</details>

Now the orders package, starting with its model:

<details><summary>✏️ Write backend\internal\orders\model.go (158 lines)</summary>

```
// Package orders turns a cart into a paid order with delivered keys: cart pricing, checkout
// (a pending order with reserved keys), payment through Stripe Checkout, and order history.
//
// The lifecycle is in lifecycle.go, the Stripe side in payment.go.
package orders

import (
	"errors"
	"fmt"
	"time"

	"marketplace/internal/catalog"
)

// Order statuses, as stored in orders.status.
const (
	StatusPending   = "pending"   // keys reserved, waiting for payment
	StatusPaid      = "paid"      // keys delivered
	StatusCancelled = "cancelled" // the buyer left the payment page, or it expired; nothing was charged
	StatusFailed    = "failed"    // the payment couldn't start, or the keys sold out before a late payment (refunded)
)

// statusLabels are what the UI shows for each status (labels live in the backend, like filter labels).
var statusLabels = map[string]string{
	StatusPending:   "Awaiting payment",
	StatusPaid:      "Completed",
	StatusCancelled: "Cancelled",
	StatusFailed:    "Failed",
}

func statusOption(status string) catalog.Option {
	label, ok := statusLabels[status]
	if !ok {
		label = status
	}
	return catalog.Option{Value: status, Label: label}
}

const (
	maxCartLines = 20 // different offers in one order
	maxQuantity  = 10 // keys of one offer in one order

	// paymentWindow is how long the Stripe payment page stays open. Stripe's minimum is 30 minutes;
	// the extra minute covers the time between computing it and Stripe receiving the request.
	paymentWindow = 31 * time.Minute
	// reservationTTL is how long checkout holds the keys. It outlasts the payment page on purpose:
	// a payment made in the page's last second still finds its keys reserved while the confirmation
	// (webhook or the buyer's return) is on its way.
	reservationTTL = 40 * time.Minute
)

// CartItem is one line of the cart as the browser sends it: which offer and how many.
// Prices are never taken from the client.
type CartItem struct {
	OfferID  int64 `json:"offerId"`
	Quantity int   `json:"quantity"`
}

// ProductRef is the product an offer sells, with what a cart line or an order line shows.
type ProductRef struct {
… (97 more lines)
```

</details>

Cart validation is next: it merges duplicate offers and applies the limits.

<details><summary>✏️ Write backend\internal\orders\cart.go (52 lines)</summary>

```
package orders

import (
	"errors"
	"fmt"
)

// normalizeCart validates a cart from the browser and merges lines for the same offer, keeping the
// order in which offers first appear. The cart is user input: anything odd is a 400, not a guess.
func normalizeCart(items []CartItem) ([]CartItem, error) {
	if len(items) == 0 {
		return nil, errors.New("your cart is empty")
	}

	merged := []CartItem{}
	position := map[int64]int{} // offer id → index in merged
	for _, item := range items {
		if item.OfferID <= 0 {
			return nil, errors.New("invalid offer id")
		}
		if item.Quantity < 1 {
			return nil, errors.New("quantity must be at least 1")
		}

		if i, seen := position[item.OfferID]; seen {
			merged[i].Quantity += item.Quantity
		} else {
			position[item.OfferID] = len(merged)
			merged = append(merged, item)
		}
	}

	if len(merged) > maxCartLines {
		return nil, fmt.Errorf("a cart can hold at most %d different offers", maxCartLines)
	}
	for _, item := range merged {
		if item.Quantity > maxQuantity {
			return nil, fmt.Errorf("you can buy at most %d keys of one offer per order", maxQuantity)
		}
	}
	return merged, nil
}

// offerIDs lists the offers in a (normalized) cart.
func offerIDs(items []CartItem) []int64 {
	ids := make([]int64, len(items))
	for i, item := range items {
		ids[i] = item.OfferID
	}
	return ids
}
```

</details>

Now the core: the three transactions in the order lifecycle.

<details><summary>✏️ Write backend\internal\orders\lifecycle.go (362 lines)</summary>

```
package orders

// The order lifecycle. Each exported function here is one database transaction, so it either
// happens completely or not at all.
//
//	        CreatePendingOrder              FinalizeOrder
//	cart ───────────────────────► pending ─────────────────► paid         keys reserved → sold
//	                                 │
//	                                 │ ReleaseOrder
//	                                 ▼
//	                        cancelled / failed                             keys reserved → available
//
// A key is available, reserved (for one order item, until reserved_until) or sold. A reservation past
// reserved_until counts as available again (the sellable_keys view in migration 0004), so an abandoned
// checkout gives its keys back without any background job: the next checkout simply takes them.

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// CreatePendingOrder prices the cart from the database (never from the client), creates a pending
// order and reserves keys for every line, all in one transaction. If any line can't get enough keys,
// nothing is saved and the error is an *OutOfStockError: the buyer finds out before paying anything.
func (r *Repo) CreatePendingOrder(ctx context.Context, userID int64, items []CartItem) (PendingOrder, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return PendingOrder{}, fmt.Errorf("begin checkout: %w", err)
	}
	defer tx.Rollback(ctx) // undoes everything below unless Commit succeeds

	offers, err := offersForCheckout(ctx, tx, offerIDs(items))
	if err != nil {
		return PendingOrder{}, err
	}

	var order PendingOrder
	for _, item := range items {
		offer, ok := offers[item.OfferID]
		if !ok {
			return PendingOrder{}, ErrUnknownOffer
		}
		order.TotalCents += offer.PriceCents * int64(item.Quantity)
	}

	err = tx.QueryRow(ctx,
		`INSERT INTO orders (user_id, status, total_cents) VALUES ($1, 'pending', $2) RETURNING id`,
		userID, order.TotalCents,
	).Scan(&order.ID)
	if err != nil {
		return PendingOrder{}, fmt.Errorf("insert order: %w", err)
	}

	for _, item := range items {
		offer := offers[item.OfferID]

		var itemID int64
… (301 more lines)
```

</details>

That `catalogLabel(...)` helper doesn't exist and was clumsy anyway. Replacing it with the exported catalog functions:

<details><summary>✏️ Edit backend\internal\orders\lifecycle.go</summary>

```diff
- 		o.Platform = catalogLabel(platform, region).platform
- 		o.Region = catalogLabel(platform, region).region
- 		offers[o.ID] = o
+ 		o.Platform = catalog.PlatformOption(platform).Label
+ 		o.Region = catalog.RegionOption(region).Label
+ 		offers[o.ID] = o
```

</details>

<details><summary>✏️ Edit backend\internal\orders\lifecycle.go</summary>

```diff
- 	"github.com/jackc/pgx/v5"
- )
- 
- // CreatePendingOrder
+ 	"github.com/jackc/pgx/v5"
+ 
+ 	"marketplace/internal/catalog"
+ )
+ 
+ // CreatePendingOrder
```

</details>

Expected: `Repo` lives in repo.go, which I'm writing now. It holds the read-side queries: cart quote, order history, order page, and lookups.

<details><summary>✏️ Write backend\internal\orders\repo.go (305 lines)</summary>

```
package orders

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/catalog"
)

// Repo runs the SQL for carts and orders. The transactions that move an order through its
// lifecycle are in lifecycle.go; this file holds the reads and small updates.
type Repo struct {
	db *pgxpool.Pool
}

func NewRepo(db *pgxpool.Pool) *Repo {
	return &Repo{db: db}
}

// historyLimit caps the order history. Plenty for this shop; a real one would page it.
const historyLimit = 50

// Quote prices a (normalized) cart with current prices and stock. Offers that no longer exist are
// listed in UnavailableOfferIDs instead of failing the whole cart.
func (r *Repo) Quote(ctx context.Context, items []CartItem) (Quote, error) {
	rows, err := r.db.Query(ctx, `
		SELECT o.id, o.price_cents, o.old_price_cents,
		       (SELECT count(*) FROM sellable_keys k WHERE k.offer_id = o.id) AS stock,
		       p.slug, p.name, p.platform, p.region, p.cover_url,
		       s.id, s.name, s.rating::float8
		FROM offers o
		JOIN products p ON p.id = o.product_id
		JOIN sellers s  ON s.id = o.seller_id
		WHERE o.id = ANY($1)`, offerIDs(items))
	if err != nil {
		return Quote{}, fmt.Errorf("quote cart: %w", err)
	}
	defer rows.Close()

	found := map[int64]CartLine{}
	for rows.Next() {
		var line CartLine
		var platform, region string
		err := rows.Scan(&line.OfferID, &line.UnitPriceCents, &line.OldPriceCents, &line.Stock,
			&line.Product.Slug, &line.Product.Name, &platform, &region, &line.Product.CoverURL,
			&line.Seller.ID, &line.Seller.Name, &line.Seller.Rating)
		if err != nil {
			return Quote{}, fmt.Errorf("scan cart line: %w", err)
		}
		line.Product.Platform = catalog.PlatformOption(platform)
		line.Product.Region = catalog.RegionOption(region)
		found[line.OfferID] = line
	}
	if err := rows.Err(); err != nil {
		return Quote{}, fmt.Errorf("iterate cart lines: %w", err)
	}
… (244 more lines)
```

</details>

Next, the HTTP handlers. Routes stay in handler.go; the Stripe orchestration (start payment, apply session state, cancel, webhook) goes in payment.go.

<details><summary>✏️ Write backend\internal\orders\handler.go (244 lines)</summary>

```
package orders

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"marketplace/internal/auth"
	"marketplace/internal/httpx"
	"marketplace/internal/stripe"
)

// Handler exposes carts, checkout and orders over HTTP.
type Handler struct {
	repo          *Repo
	sessions      *auth.Sessions
	stripe        *stripe.Client // nil when no Stripe key is configured (local development): checkout is off
	webhookSecret string         // "" = the webhook endpoint is off
	siteURL       string         // where Stripe sends the buyer back, e.g. https://example.vercel.app
}

func NewHandler(repo *Repo, sessions *auth.Sessions, payments *stripe.Client, webhookSecret, siteURL string) *Handler {
	return &Handler{repo: repo, sessions: sessions, stripe: payments, webhookSecret: webhookSecret, siteURL: siteURL}
}

// Register adds the routes to mux. Everything except pricing a cart and the Stripe webhook needs a signed-in user.
func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/cart/quote", h.quote)
	mux.HandleFunc("POST /api/checkout", h.sessions.RequireUser(h.checkout))
	mux.HandleFunc("POST /api/checkout/confirm", h.sessions.RequireUser(h.confirm))
	mux.HandleFunc("GET /api/orders", h.sessions.RequireUser(h.list))
	mux.HandleFunc("GET /api/orders/{id}", h.sessions.RequireUser(h.get))
	mux.HandleFunc("POST /api/orders/{id}/cancel", h.sessions.RequireUser(h.cancel))
	mux.HandleFunc("POST /api/webhooks/stripe", h.stripeWebhook) // payment.go
}

type cartRequest struct {
	Items []CartItem `json:"items"`
}

// POST /api/cart/quote {"items": [{"offerId", "quantity"}]} → 200 Quote.
// Prices the cart for the cart page. Works for guests: the cart lives in the browser until checkout.
func (h *Handler) quote(w http.ResponseWriter, r *http.Request) {
	var req cartRequest
	if !httpx.ReadJSON(w, r, &req) {
		return
	}
	if len(req.Items) == 0 {
		httpx.WriteJSON(w, http.StatusOK, Quote{Lines: []CartLine{}, UnavailableOfferIDs: []int64{}})
		return
	}
	items, err := normalizeCart(req.Items)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	quote, err := h.repo.Quote(r.Context(), items)
… (183 more lines)
```

</details>

<details><summary>✏️ Write backend\internal\orders\payment.go (229 lines)</summary>

```
package orders

// The Stripe side of checkout. Every path that learns something about a payment (the webhook, the
// buyer's return to the success page, the cancel link, opening an order page) ends in applySession,
// so exactly one function decides what a payment state means for an order.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"marketplace/internal/httpx"
	"marketplace/internal/stripe"
)

// startPayment creates the Stripe payment page for a pending order and returns its URL.
// Amounts come from the order, which the server priced; the browser never sends a price.
func (h *Handler) startPayment(ctx context.Context, userID int64, order PendingOrder) (string, error) {
	email, err := h.repo.userEmail(ctx, userID)
	if err != nil {
		return "", err
	}

	items := make([]stripe.LineItem, 0, len(order.Lines))
	for _, line := range order.Lines {
		items = append(items, stripe.LineItem{
			Name:        line.ProductName,
			Description: fmt.Sprintf("%s · %s · sold by %s", line.Platform, line.Region, line.SellerName),
			UnitCents:   line.UnitPriceCents,
			Quantity:    line.Quantity,
		})
	}

	session, err := h.stripe.CreateCheckoutSession(ctx, stripe.NewCheckoutSession{
		OrderID:       order.ID,
		CustomerEmail: email,
		Items:         items,
		SuccessURL:    h.siteURL + "/checkout/success?session_id={CHECKOUT_SESSION_ID}",
		CancelURL:     fmt.Sprintf("%s/checkout/cancel?order=%d", h.siteURL, order.ID),
		ExpiresAt:     time.Now().Add(paymentWindow),
	})
	if err != nil {
		return "", fmt.Errorf("create checkout session: %w", err)
	}

	if err := h.repo.setCheckoutSession(ctx, order.ID, session.ID, session.URL); err != nil {
		// A payment we couldn't link to its order must not happen, so close the page before anyone pays.
		if _, expireErr := h.stripe.ExpireCheckoutSession(ctx, session.ID); expireErr != nil {
			slog.Error("expire unsaved checkout session", "order", order.ID, "err", expireErr)
		}
		return "", err
	}
	return session.URL, nil
}
… (168 more lines)
```

</details>

Wiring it into `main.go`:

<details><summary>✏️ Edit backend\cmd\api\main.go</summary>

```diff
- 	sessions := auth.NewSessions(cfg.JWTSecret, cfg.IsProduction())
- 	auth.NewHandler(auth.NewRepo(pool), sessions).Register(mux)
+ 	sessions := auth.NewSessions(cfg.JWTSecret, cfg.IsProduction())
+ 	auth.NewHandler(auth.NewRepo(pool), sessions).Register(mux)
+ 
+ 	// Without a Stripe key (allowed only in development) checkout answers 503; the rest of the shop works.
+ 	var payments *stripe.Client
+ 	if cfg.StripeSecretKey != "" {
+ 		payments = stripe.NewClient(cfg.StripeSecretKey)
+ 	}
+ 	orders.NewHandler(orders.NewRepo(pool), sessions, payments, cfg.StripeWebhookSecret, cfg.SiteURL).Register(mux)
+ 
```

</details>

<details><summary>✏️ Edit backend\cmd\api\main.go</summary>

```diff
- 	"marketplace/internal/httpx"
- 	"marketplace/migrations"
+ 	"marketplace/internal/httpx"
+ 	"marketplace/internal/orders"
+ 	"marketplace/internal/stripe"
+ 	"marketplace/migrations"
```

</details>

<details><summary>🔧 Bash: Check formatting, vet and build the whole backend</summary>

```bash
gofmt -l . ; go vet ./... && go build ./... && echo BUILD-OK
```

**Output**

```
BUILD-OK
```

</details>

Backend builds. Now the tests: required concurrency, idempotency and out-of-stock cases, plus lazy expiry, release, and a real-HTTP authorization test.

<details><summary>✏️ Write backend\internal\orders\cart_test.go (53 lines)</summary>

```
package orders

import (
	"reflect"
	"testing"
)

func TestNormalizeCart(t *testing.T) {
	tests := []struct {
		name  string
		items []CartItem
		want  []CartItem // nil = expect an error
	}{
		{"one line", []CartItem{{OfferID: 1, Quantity: 2}}, []CartItem{{OfferID: 1, Quantity: 2}}},
		{"same offer twice is merged, first position kept",
			[]CartItem{{OfferID: 5, Quantity: 1}, {OfferID: 2, Quantity: 1}, {OfferID: 5, Quantity: 2}},
			[]CartItem{{OfferID: 5, Quantity: 3}, {OfferID: 2, Quantity: 1}}},
		{"empty cart", []CartItem{}, nil},
		{"zero quantity", []CartItem{{OfferID: 1, Quantity: 0}}, nil},
		{"negative quantity", []CartItem{{OfferID: 1, Quantity: -1}}, nil},
		{"invalid offer id", []CartItem{{OfferID: 0, Quantity: 1}}, nil},
		{"quantity over the limit", []CartItem{{OfferID: 1, Quantity: maxQuantity + 1}}, nil},
		{"over the limit only after merging", []CartItem{{OfferID: 1, Quantity: maxQuantity}, {OfferID: 1, Quantity: 1}}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := normalizeCart(tt.items)
			if tt.want == nil {
				if err == nil {
					t.Errorf("normalizeCart = %v, want an error", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("normalizeCart error = %v", err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("normalizeCart = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestNormalizeCartLineLimit(t *testing.T) {
	items := make([]CartItem, maxCartLines+1)
	for i := range items {
		items[i] = CartItem{OfferID: int64(i + 1), Quantity: 1}
	}
	if _, err := normalizeCart(items); err == nil {
		t.Errorf("a cart with %d different offers should be rejected", len(items))
	}
}
```

</details>

Now the database tests and their fixtures:

<details><summary>✏️ Write backend\internal\orders\lifecycle_test.go (491 lines)</summary>

```
package orders

// Database tests for the order lifecycle. They run against a throwaway Postgres database
// (internal/testdb) and are skipped when no database is reachable: start one with `docker compose up -d`.

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/testdb"
)

var (
	testPool  *pgxpool.Pool
	testDBErr error // why there is no test database, if there isn't
)

// TestMain runs once around all tests of this package, like a class fixture in xUnit:
// create the database, run every test, drop the database.
func TestMain(m *testing.M) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	pool, cleanup, err := testdb.Create(ctx)
	cancel()
	testPool, testDBErr = pool, err

	code := m.Run()
	if cleanup != nil {
		cleanup()
	}
	os.Exit(code)
}

// testRepo returns a Repo on the test database, or skips the test when there is none.
func testRepo(t *testing.T) *Repo {
	t.Helper()
	if testPool == nil {
		t.Skipf("no test database: %v", testDBErr)
	}
	return NewRepo(testPool)
}

// fixtureSeq makes every fixture name unique, so tests never share rows.
var fixtureSeq atomic.Int64

func newUser(t *testing.T) int64 {
	t.Helper()
	var id int64
	email := fmt.Sprintf("buyer%d@test.example", fixtureSeq.Add(1))
	// '!' is not a bcrypt hash, so this account can't sign in; these tests don't need it to.
	err := testPool.QueryRow(context.Background(),
		`INSERT INTO users (email, password_hash) VALUES ($1, '!') RETURNING id`, email).Scan(&id)
	if err != nil {
… (430 more lines)
```

</details>

Now the authorization test: it goes through real HTTP, with users registered via the auth endpoints and their cookies.

<details><summary>✏️ Write backend\internal\orders\handler_test.go (103 lines)</summary>

```
package orders

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"marketplace/internal/auth"
)

// testServer wires the auth and order routes the way main.go does, without Stripe.
func testServer(t *testing.T) *http.ServeMux {
	repo := testRepo(t)
	sessions := auth.NewSessions("test-secret-that-is-at-least-32-bytes", false)
	mux := http.NewServeMux()
	auth.NewHandler(auth.NewRepo(testPool), sessions).Register(mux)
	NewHandler(repo, sessions, nil, "", "http://localhost:5173").Register(mux)
	return mux
}

// registerUser creates an account through the API and returns its id and session cookie.
func registerUser(t *testing.T, mux *http.ServeMux) (int64, *http.Cookie) {
	t.Helper()
	body := fmt.Sprintf(`{"email":"user%d@test.example","password":"correct horse"}`, fixtureSeq.Add(1))
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/auth/register", strings.NewReader(body)))
	if rec.Code != http.StatusCreated {
		t.Fatalf("register: %d %s", rec.Code, rec.Body)
	}
	var res struct {
		User struct{ ID int64 } `json:"user"`
	}
	json.NewDecoder(rec.Body).Decode(&res)
	return res.User.ID, rec.Result().Cookies()[0]
}

func send(mux *http.ServeMux, method, path string, cookie *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, nil)
	if cookie != nil {
		r.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, r)
	return rec
}

func TestOrdersArePrivate(t *testing.T) {
	mux := testServer(t)
	repo := testRepo(t)

	owner, ownerCookie := registerUser(t, mux)
	_, otherCookie := registerUser(t, mux)

	order := mustCheckout(t, repo, owner, newOffer(t, 1000, 1), 1)
	if _, err := repo.FinalizeOrder(context.Background(), order.ID); err != nil {
		t.Fatal(err)
… (42 more lines)
```

</details>

<details><summary>🔧 Bash: Vet and run all backend tests</summary>

```bash
gofmt -l . ; go vet ./... && go test ./... 2>&1 | tail -30
```

**Output**

```
internal\orders\lifecycle_test.go
?   	marketplace/cmd/api	[no test files]
ok  	marketplace/internal/auth	(cached)
ok  	marketplace/internal/catalog	0.632s
?   	marketplace/internal/config	[no test files]
?   	marketplace/internal/database	[no test files]
?   	marketplace/internal/httpx	[no test files]
ok  	marketplace/internal/orders	3.515s
ok  	marketplace/internal/stripe	(cached)
?   	marketplace/internal/testdb	[no test files]
?   	marketplace/migrations	[no test files]
```

</details>

All tests pass. Checking that the DB tests actually ran rather than skipped, and running the concurrency test under the race detector:

<details><summary>🔧 Bash: Run order tests verbosely and with the race detector</summary>

```bash
gofmt -w internal/orders/lifecycle_test.go && go test -count=1 -v ./internal/orders 2>&1 | grep -E "^(=== RUN|--- |ok|FAIL|PASS)|SKIP" | grep -v "=== RUN" | head -50; echo; go env CGO_ENABLED; (go test -count=1 -race -run 'Concurrent|Idempotent' ./internal/orders 2>&1 | tail -3)
```

**Output**

```
--- PASS: TestNormalizeCart (0.00s)
--- PASS: TestNormalizeCartLineLimit (0.00s)
--- PASS: TestOrdersArePrivate (0.14s)
--- PASS: TestCheckoutReservesKeysAndPricesOnTheServer (0.02s)
--- PASS: TestCheckoutOutOfStock (0.04s)
--- PASS: TestConcurrentCheckoutForTheLastKey (0.43s)
--- PASS: TestFinalizeOrderIsIdempotent (0.07s)
--- PASS: TestExpiredReservation (0.14s)
--- PASS: TestReleaseOrder (0.04s)
PASS
ok  	marketplace/internal/orders	1.729s

0
go: -race requires cgo; enable cgo by setting CGO_ENABLED=1
```

</details>

<details><summary>💭 Thinking</summary>

All 9 tests pass on this Windows setup, minus the race detector, which needs cgo. I'm temporarily removing the `FOR UPDATE SKIP LOCKED` clause to check that the concurrency test actually catches a double sale.

</details>

<details><summary>🔧 Bash: Temporarily remove row locking to confirm the concurrency test fails, then restore</summary>

```bash
cp internal/orders/lifecycle.go "$TEMP/lifecycle.go.bak" && sed -i 's/\t\t\tFOR UPDATE SKIP LOCKED/\t\t\t-- (locking removed for this experiment)/' internal/orders/lifecycle.go && grep -c "locking removed" internal/orders/lifecycle.go; go test -count=1 -run 'TestConcurrentCheckoutForTheLastKey' ./internal/orders 2>&1 | tail -4; cp "$TEMP/lifecycle.go.bak" internal/orders/lifecycle.go && grep -c "F …
```

**Output**

```
1
    lifecycle_test.go:314: round 1: 2 buyers got the key, 0 were told out of stock; want 1 and 1
FAIL
FAIL	marketplace/internal/orders	0.925s
FAIL
1
[This command modified 1 file you've previously read: internal\orders\lifecycle.go. Call Read before editing.]
```

</details>

<details><summary>💭 Thinking</summary>

Without row locking, the double-key test fails on its first round, and with locking restored it passes. I'm starting the API against the dev DB to apply migration 0004 and smoke-test the endpoints next.

</details>

<details><summary>🔧 Bash: Build the API binary to a temp location</summary>

```bash
go build -o "$TEMP/api-test.exe" ./cmd/api && echo built
```

**Output**

```
built
```

</details>

<details><summary>🔧 Bash: Run the API server in the background</summary>

```bash
"$TEMP/api-test.exe" > "$TEMP/api-test.log" 2>&1
```

**Output**

```
Command running in background with ID: b4ogzk02l. Output is being written to: C:\Users\Ignas\AppData\Local\Temp\claude\acc282fa642be223\5910d799-bfa0-4281-bb5a-506d888adddf\tasks\b4ogzk02l.output. You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a se …
```

</details>

<details><summary>🔧 Bash: Smoke-test quote, checkout and webhook endpoints</summary>

```bash
cd /e/projects/eneba-internship-marketplace && for i in $(seq 1 20); do curl -s localhost:8080/api/health >/dev/null && break; sleep 0.5; done; cat "$TEMP/api-test.log"; echo; echo "--- quote:"; OFFER=$(curl -s "localhost:8080/api/products/elden-ring" | python -c "import sys,json; d=json.load(sys.stdin); print(d['offers'][0]['id'])"); echo "offer $OFFER"; curl -s -X POST localhost:8080/api/cart/qu …
```

**Output**

```
2026/12/13 18:38:06 INFO DATABASE_URL not set, using the local docker-compose database
2026/12/13 18:38:06 INFO JWT_SECRET not set, using the local development secret
2026/12/13 18:38:06 WARN STRIPE_SECRET_KEY not set: checkout is disabled until a Stripe test key is added to .env
2026/12/13 18:38:06 INFO STRIPE_WEBHOOK_SECRET not set: the Stripe webhook is disabled, payments are confirmed when the buyer returns
2026/12/13 18:38:06 INFO starting env=development
2026/12/13 18:38:06 INFO applied migration file=0004_checkout.sql
2026/12/13 18:38:06 INFO listening addr=http://localhost:8080
2026/12/13 18:38:06 ERROR server stopped err="listen tcp :8080: bind: Only one usage of each socket address (protocol/network address/port) is normally permitted."

--- quote:
Python was not found; run without arguments to install from the Microsoft Store, or disable this shortcut from Settings > Apps > Advanced app settings > App execution aliases.
offer 
{"error":"not found"}

--- checkout as guest:
{"error":"not found"}
 404
--- bad quote:
{"error":"not found"}
 404
--- webhook without config:
{"error":"not found"}
 404
```

</details>

_⏱ Background task finished: Background command "Run the API server in the background" failed with exit code 1_

<details><summary>💭 Thinking</summary>

Port 8080 is taken, likely by your dev server, so my build is moving to port 8081. The migration is already applied to the dev DB, and Python is missing, so I'll parse the JSON with node.

</details>

<details><summary>🔧 Bash: Run the new API build on port 8081 in the background</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && PORT=8081 "$TEMP/api-test.exe" > "$TEMP/api-test.log" 2>&1
```

**Output**

```
Command running in background with ID: bxp858kxe. Output is being written to: C:\Users\Ignas\AppData\Local\Temp\claude\acc282fa642be223\5910d799-bfa0-4281-bb5a-506d888adddf\tasks\bxp858kxe.output. You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a se …
Session cwd remains e:\projects\eneba-internship-marketplace; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary>🔧 Bash: Smoke-test the new endpoints on port 8081</summary>

```bash
B=localhost:8081/api; for i in $(seq 1 20); do curl -s $B/health >/dev/null && break; sleep 0.5; done; tail -2 "$TEMP/api-test.log"; OFFER=$(curl -s "$B/products/elden-ring" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).offers[0].id))"); echo "offer $OFFER"; echo "--- quote:"; curl -s -X POST $B/cart/quote -H 'Content-Type: application/json' -d "{\"ite …
```

**Output**

```
2026/12/13 18:38:17 INFO listening addr=http://localhost:8081
2026/12/13 18:38:23 INFO request method=GET path=/api/health status=200 duration=2ms
offer 1
--- quote:
{"lines":[{"offerId":1,"quantity":2,"unitPriceCents":3299,"oldPriceCents":null,"lineTotalCents":6598,"stock":18,"product":{"slug":"elden-ring","name":"Elden Ring","platform":{"value":"steam","label":"Steam"},"region":{"value":"global","label":"Global"},"coverUrl":null},"seller":{"id":3,"name":"Arcadia Digital","rating":99}}],"unavailableOfferIds":[99999999],"itemCount":2,"totalCents":6598}

--- checkout as guest:
{"error":"sign in required"}
 401
--- bad quote:
{"error":"quantity must be at least 1"}
 400
--- webhook without config:
{"error":"webhook not configured"}
 503
--- signed-in checkout without stripe key:
{"error":"Payments are not set up on this server."}
 503
{"items":[]}
 200
{"error":"order not found"}
 404
```

</details>

<details><summary>💭 Thinking</summary>

Backend smoke tests pass, with server-side pricing, correct 401/400 handling, and 503 responses for checkout and webhook when no Stripe key is set. I'm moving to the frontend now, starting with the footer and the store page's state patterns.

</details>

<details><summary>🔧 Bash: Read footer, store page and product icons</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && cat src/components/layout/Footer.tsx && sed -n 1,80p src/features/store/StorePage.tsx && cat src/features/product/icons.tsx | head -40
```

**Output**

```
import { BRAND_NAME, DISCLAIMER } from "../../config";

export function Footer() {
  return (
    <footer className="bg-card">
      <div className="mx-auto max-w-page px-4 py-8 text-sm text-text-muted">
        <p className="text-lg font-extrabold text-text lowercase">{BRAND_NAME}</p>
        <p className="mt-2 font-semibold text-text">{DISCLAIMER}</p>
        <p className="mt-1 max-w-2xl">
          All products are listed by fictional sellers, every key is fake and no real money is involved.
        </p>
        <p className="mt-4 text-text-subtle">© {new Date().getFullYear()} {BRAND_NAME}</p>
      </div>
    </footer>
  );
}
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { fetchProducts, type ProductListResponse } from "../../api/catalog";
import { FilterSidebar } from "./FilterSidebar";
import { Pagination } from "./Pagination";
import { ProductCard, ProductCardSkeleton } from "./ProductCard";
import { useStoreParams, type StoreParams } from "./useStoreParams";

export function StorePage() {
  const params = useStoreParams();

  const query = useQuery({
    queryKey: ["products", params.apiQuery],
    queryFn: ({ signal }) => fetchProducts(params.apiQuery, signal),
    // Keep showing the previous results while the next filter/page loads, instead of flashing skeletons.
    placeholderData: keepPreviousData,
  });

  if (query.isPending) {
    return <StoreSkeleton />;
  }

  if (query.isError) {
    return (
… (95 more lines)
```

</details>

The frontend starts with the API layer: `apiPost` gets abort-signal support, and a new orders API module.

<details><summary>✏️ Edit frontend\src\api\client.ts</summary>

```diff
- export function apiPost<T>(path: string, body?: unknown): Promise<T> {
-   return request<T>(path, {
-     method: "POST",
-     headers: body === undefined ? undefined : { "Content-Type": "application/json" },
-     body: body === undefined ? undefined : JSON.stringify(body),
-   });
- }
+ export function apiPost<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
+   return request<T>(path, {
+     method: "POST",
+     headers: body === undefined ? undefined : { "Content-Type": "application/json" },
+     body: body === undefined ? undefined : JSON.stringify(body),
+     signal,
+   });
+ }
```

</details>

<details><summary>✏️ Write frontend\src\api\orders.ts (93 lines)</summary>

```
// Types and calls for the cart, checkout and order endpoints. Shapes mirror backend/internal/orders/model.go.
import { apiGet, apiPost } from "./client";
import type { Option, Seller } from "./catalog";

/** A cart line as the browser stores it: which offer and how many. Prices always come from the server. */
export type CartItem = {
  offerId: number;
  quantity: number;
};

export type ProductRef = {
  slug: string;
  name: string;
  platform: Option;
  region: Option;
  coverUrl: string | null;
};

export type CartLine = {
  offerId: number;
  quantity: number;
  unitPriceCents: number;
  oldPriceCents: number | null;
  lineTotalCents: number;
  stock: number; // keys that can be bought right now
  product: ProductRef;
  seller: Seller;
};

/** The cart priced by the server: what checkout will charge. */
export type CartQuote = {
  lines: CartLine[]; // in cart order
  unavailableOfferIds: number[]; // offers that no longer exist
  itemCount: number;
  totalCents: number;
};

export type OrderStatus = "pending" | "paid" | "cancelled" | "failed";

export type OrderItem = {
  id: number;
  product: ProductRef;
  seller: Seller;
  unitPriceCents: number;
  quantity: number;
  keys: string[] | null; // null in the order list; on the order page [] until paid, then the codes
};

export type Order = {
  id: number;
  status: { value: OrderStatus; label: string };
  totalCents: number;
  createdAt: string; // ISO timestamp
  paidAt: string | null;
  checkoutUrl: string | null; // resumes the payment; only on the order page while pending
  items: OrderItem[];
};

export type OrderStatusResponse = {
  orderId: number;
… (32 more lines)
```

</details>

Now the localStorage cart store. Every component shares one copy, and it stays in sync across tabs:

<details><summary>✏️ Write frontend\src\features\cart\cart.ts (103 lines)</summary>

```
// The shopping cart, kept in localStorage so it works for guests and survives reloads.
// It stores only offer ids and quantities: names, prices and stock are always fetched fresh from the
// API (POST /api/cart/quote), and checkout prices everything again on the server.
//
// Components read it with useCart(); useSyncExternalStore re-renders them whenever the cart changes,
// in this tab or in another one (the browser's "storage" event).
import { useSyncExternalStore } from "react";

import type { CartItem } from "../../api/orders";

/** Most keys of one offer per order. The API enforces the same limit (maxQuantity in orders/model.go). */
export const MAX_QUANTITY = 10;

const STORAGE_KEY = "keyhub.cart";

let items: CartItem[] = load();
const listeners = new Set<() => void>();

function load(): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isCartItem) : [];
  } catch {
    return []; // unreadable or edited by hand: start with an empty cart rather than crash
  }
}

function isCartItem(value: unknown): value is CartItem {
  const item = value as CartItem;
  return (
    typeof item === "object" &&
    item !== null &&
    Number.isInteger(item.offerId) &&
    item.offerId > 0 &&
    Number.isInteger(item.quantity) &&
    item.quantity >= 1 &&
    item.quantity <= MAX_QUANTITY
  );
}

function save(next: CartItem[]) {
  items = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled (some private modes): the cart still works until the tab closes.
  }
  listeners.forEach((notify) => notify());
}

// Another tab changed the cart: take over its version.
window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEY) {
    items = load();
    listeners.forEach((notify) => notify());
  }
});

function subscribe(listener: () => void) {
  listeners.add(listener);
… (42 more lines)
```

</details>

Next, cart icons and the header cart link with its count badge:

<details><summary>✏️ Write frontend\src\features\cart\icons.tsx (78 lines)</summary>

```
// Line icons for the cart and checkout. Decorative only (aria-hidden): nearby text says the same thing.
import type { ReactNode } from "react";

type IconProps = { className?: string };

function Svg({ className = "size-6", children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function CartIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M2.5 3.5h2.6l2.3 11.2h10.8l2.1-8H6.3" />
      <circle cx="9" cy="19.5" r="1.5" />
      <circle cx="17" cy="19.5" r="1.5" />
    </Svg>
  );
}

/** The cart with a check mark, from Eneba's "added to cart" dialog. */
export function CartAddedIcon(props: IconProps) {
  return (
    <svg className={props.className} viewBox="0 0 48 48" fill="none" strokeWidth="2.6" aria-hidden="true">
      <path d="M4 8h5l5 24h22l4-16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17" cy="40" r="3" stroke="currentColor" />
      <circle cx="33" cy="40" r="3" stroke="currentColor" />
      <path d="m20 17 5 5 10-11" className="stroke-success" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l1 13.5h9l1-13.5M10 10.5v6M14 10.5v6" />
    </Svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  );
}

… (17 more lines)
```

</details>

<details><summary>✏️ Write frontend\src\features\cart\CartLink.tsx (25 lines)</summary>

```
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
```

</details>

Next, the add-to-cart button and Eneba-style "Added to cart" dialog, built on native `<dialog>` for free focus trapping and Escape handling:

<details><summary>✏️ Write frontend\src\features\cart\AddToCart.tsx (114 lines)</summary>

```
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";

import type { Offer } from "../../api/catalog";
import { addToCart, useCartCount } from "./cart";
import { CartAddedIcon, CartIcon } from "./icons";

type AddToCartButtonProps = {
  offer: Pick<Offer, "id" | "stock">;
  /** "primary" = yellow button, "outline" = bordered (for the less prominent offers). */
  variant?: "primary" | "outline";
  className?: string;
};

/** Adds one key of an offer to the cart, then shows the "Added to cart" dialog. */
export function AddToCartButton({ offer, variant = "outline", className = "" }: AddToCartButtonProps) {
  const [result, setResult] = useState<"added" | "at-limit" | null>(null);

  const style =
    variant === "primary"
      ? "bg-accent text-on-accent hover:bg-accent-hover"
      : "border border-text text-text hover:bg-text hover:text-card";

  return (
    <>
      <button
        type="button"
        onClick={() => setResult(addToCart(offer.id, offer.stock) ? "added" : "at-limit")}
        className={`flex items-center justify-center gap-2 rounded-button px-4 py-2 text-sm font-bold ${style} ${className}`}
      >
        <CartIcon className="size-5" />
        Add to cart
      </button>
      {result && <AddedToCartDialog atLimit={result === "at-limit"} onClose={() => setResult(null)} />}
    </>
  );
}

/** "Buy now": adds the offer to the cart and goes straight to the cart page. */
export function BuyNowButton({ offer, className = "" }: { offer: Pick<Offer, "id" | "stock">; className?: string }) {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        addToCart(offer.id, offer.stock); // already at the limit? Then the cart simply shows it as it is.
        navigate("/cart");
      }}
      className={`rounded-button bg-accent px-4 py-3 font-bold text-on-accent hover:bg-accent-hover ${className}`}
    >
      Buy now
    </button>
  );
}

/**
 * The confirmation after adding to the cart, like Eneba's. A native <dialog> opened with showModal():
 * the browser keeps focus inside it, closes it on Escape and makes the page behind it inert.
 */
… (53 more lines)
```

</details>

Guarding `showModal()` against StrictMode's double effect run, since some browsers throw on an already-open dialog:

<details><summary>✏️ Edit frontend\src\features\cart\AddToCart.tsx</summary>

```diff
-   useEffect(() => {
-     ref.current?.showModal();
-   }, []);
+   useEffect(() => {
+     // The check matters in development, where StrictMode runs effects twice.
+     if (ref.current && !ref.current.open) ref.current.showModal();
+   }, []);
```

</details>

Now the 3-step progress bar from the Eneba checkout screens (Cart → Payment → Get your keys):

<details><summary>✏️ Write frontend\src\features\checkout\CheckoutSteps.tsx (47 lines)</summary>

```
import { CheckIcon } from "../cart/icons";

const steps = ["Cart", "Payment", "Get your keys"];

/**
 * Eneba's checkout progress bar: 1 Cart — 2 Payment — 3 Get your keys.
 * `current` is the step the buyer is on (1-based); earlier steps show a check mark.
 * `done` marks the last step as finished too (the keys are delivered).
 */
export function CheckoutSteps({ current, done = false }: { current: 1 | 2 | 3; done?: boolean }) {
  return (
    <ol className="mb-8 flex items-center gap-3 text-sm font-semibold" aria-label="Checkout progress">
      {steps.map((label, i) => {
        const step = i + 1;
        const finished = step < current || (done && step === current);
        const active = step === current && !done;

        return (
          <li key={label} className={`flex items-center gap-3 ${step < steps.length ? "flex-1" : ""}`}>
            <span
              className="flex shrink-0 items-center gap-2"
              aria-current={active ? "step" : undefined}
            >
              <span
                className={`flex size-7 items-center justify-center rounded-full border-2 text-xs font-bold ${
                  finished
                    ? "border-success text-success"
                    : active
                      ? "border-success bg-success text-on-accent"
                      : "border-border text-text-subtle"
                }`}
              >
                {finished ? <CheckIcon className="size-4" /> : step}
              </span>
              <span className={finished || active ? "text-success" : "text-text-subtle"}>
                {label}
                {finished && <span className="sr-only"> (done)</span>}
              </span>
            </span>
            {step < steps.length && <span className="h-px flex-1 bg-border" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
```

</details>

Now the cart page itself: lines with quantity steppers, live server prices, stock warnings, an account/delivery box and the summary with the checkout button.

<details><summary>✏️ Write frontend\src\features\cart\CartPage.tsx (344 lines)</summary>

```
import { useEffect } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";

import { ApiError } from "../../api/client";
import { quoteCart, startCheckout, type CartItem, type CartLine, type CartQuote } from "../../api/orders";
import { ProductCover } from "../../components/ProductCover";
import { Spinner } from "../../components/Spinner";
import { discountPercent, formatPrice } from "../../lib/money";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { authPath } from "../auth/redirect";
import { useCurrentUser } from "../auth/useAuth";
import { CheckoutSteps } from "../checkout/CheckoutSteps";
import { MAX_QUANTITY, removeFromCart, setCartQuantity, useCart } from "./cart";
import { CartIcon, InfoIcon, TrashIcon } from "./icons";

/** /cart: the cart with current prices and stock, and the way into checkout. */
export function CartPage() {
  useDocumentTitle("Cart");
  const items = useCart();

  const quote = useQuery({
    queryKey: ["cart-quote", items],
    queryFn: ({ signal }) => quoteCart(items, signal),
    enabled: items.length > 0,
    // Keep the lines on screen while a quantity change is being re-priced.
    placeholderData: keepPreviousData,
    staleTime: 10_000, // stock can change; re-check soon
  });

  // Offers that no longer exist can't be bought: take them out of the cart.
  const unavailable = quote.data?.unavailableOfferIds;
  useEffect(() => {
    if (unavailable && unavailable.length > 0) removeFromCart(...unavailable);
  }, [unavailable]);

  if (items.length === 0) {
    return <EmptyCart />;
  }

  return (
    <div>
      <CheckoutSteps current={1} />

      {quote.isPending ? (
        <CartSkeleton />
      ) : quote.isError ? (
        <div className="bg-card p-8 text-center">
          <p className="font-semibold">Couldn't load your cart: {quote.error.message}</p>
          <button
            type="button"
            onClick={() => quote.refetch()}
            className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          <section className="bg-card p-5" aria-labelledby="cart-heading">
… (283 more lines)
```

</details>

Next, the pages Stripe sends the buyer back to: success, which confirms with the server and polls briefly if needed, and cancel.

<details><summary>✏️ Write frontend\src\features\checkout\CheckoutSuccessPage.tsx (117 lines)</summary>

```
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";

import { confirmCheckout } from "../../api/orders";
import { Spinner } from "../../components/Spinner";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { clearCart } from "../cart/cart";
import { CheckoutSteps } from "./CheckoutSteps";

/** How often to ask again while the payment isn't confirmed yet, and how many times at most (~30 s). */
const POLL_INTERVAL_MS = 2_000;
const MAX_POLLS = 15;

/**
 * /checkout/success?session_id=… — where Stripe sends the buyer after paying.
 * The URL alone proves nothing, so the server is asked to check the payment with Stripe and deliver
 * the keys. Then the cart is emptied and the buyer lands on the order page with the keys.
 */
export function CheckoutSuccessPage() {
  useDocumentTitle("Confirming payment");
  const [params] = useSearchParams();
  const sessionId = params.get("session_id") ?? "";
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // A query rather than a mutation: confirming is safe to repeat (the server side is idempotent), and a
  // query is deduplicated, retried and can poll by itself while the payment is still pending.
  const confirm = useQuery({
    queryKey: ["account", "checkout-confirm", sessionId],
    queryFn: ({ signal }) => confirmCheckout(sessionId, signal),
    enabled: sessionId !== "",
    staleTime: Infinity,
    refetchInterval: (query) =>
      query.state.data?.status === "pending" && query.state.dataUpdateCount < MAX_POLLS ? POLL_INTERVAL_MS : false,
  });

  const result = confirm.data;
  useEffect(() => {
    if (result?.status !== "paid") return;
    clearCart();
    queryClient.invalidateQueries({ queryKey: ["account", "orders"] });
    queryClient.invalidateQueries({ queryKey: ["products"] }); // stock changed
    navigate(`/orders/${result.orderId}`, { replace: true, state: { justPaid: true } });
  }, [result, navigate, queryClient]);

  if (!sessionId) {
    return (
      <Message title="Nothing to confirm here">
        This page is opened by the payment provider after a payment. Your orders are under{" "}
        <Link to="/orders" className="text-accent hover:underline">
          My orders
        </Link>
        .
      </Message>
    );
  }

  if (confirm.isError) {
    return (
… (56 more lines)
```

</details>

<details><summary>✏️ Write frontend\src\features\checkout\CheckoutCancelPage.tsx (76 lines)</summary>

```
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";

import { cancelOrder } from "../../api/orders";
import { Spinner } from "../../components/Spinner";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { CheckoutSteps } from "./CheckoutSteps";

/**
 * /checkout/cancel?order=… — where Stripe's "back" link leads. The server closes the payment page and
 * puts the reserved keys back on sale. The cart was never emptied, so the buyer can simply try again.
 */
export function CheckoutCancelPage() {
  useDocumentTitle("Payment cancelled");
  const [params] = useSearchParams();
  const orderId = Number(params.get("order"));
  const valid = Number.isInteger(orderId) && orderId > 0;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // A query for the same reason as on the success page: cancelling twice is harmless, and the query
  // makes sure it is sent once even though React runs effects twice in development.
  const cancel = useQuery({
    queryKey: ["account", "checkout-cancel", orderId],
    queryFn: ({ signal }) => cancelOrder(orderId, signal),
    enabled: valid,
    staleTime: Infinity,
    retry: 1,
  });

  const status = cancel.data?.status;
  useEffect(() => {
    if (!status) return;
    queryClient.invalidateQueries({ queryKey: ["account", "orders"] });
    queryClient.invalidateQueries({ queryKey: ["cart-quote"] }); // the released keys are in stock again
    if (status === "paid") {
      // The payment went through after all (e.g. paid in another tab): show the keys.
      navigate(`/orders/${orderId}`, { replace: true, state: { justPaid: true } });
    }
  }, [status, orderId, navigate, queryClient]);

  if (valid && cancel.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner label="Cancelling your payment" showLabel />
      </div>
    );
  }

  return (
    <div>
      <CheckoutSteps current={2} />
      <div className="mx-auto max-w-xl bg-card px-6 py-12 text-center">
        <h1 className="text-2xl font-extrabold">Payment cancelled</h1>
        <p className="mt-2 text-text-muted">
          {cancel.isError
            ? "We couldn't reach the payment provider. Nothing was charged, and the reserved keys will be released automatically within the hour."
            : "Nothing was charged and the keys we held for you are back on sale. Your cart is still here."}
        </p>
… (15 more lines)
```

</details>

Two small fixes: the success page used the global `React` namespace without an import, and the cancel page promised a release time it shouldn't hardcode.

<details><summary>✏️ Edit frontend\src\features\checkout\CheckoutSuccessPage.tsx</summary>

```diff
- function Message({ title, children }: { title: string; children: React.ReactNode }) {
+ function Message({ title, children }: { title: string; children: ReactNode }) {
```

</details>

<details><summary>✏️ Edit frontend\src\features\checkout\CheckoutSuccessPage.tsx</summary>

```diff
- import { useEffect } from "react";
+ import { useEffect, type ReactNode } from "react";
```

</details>

<details><summary>✏️ Edit frontend\src\features\checkout\CheckoutCancelPage.tsx</summary>

```diff
-             ? "We couldn't reach the payment provider. Nothing was charged, and the reserved keys will be released automatically within the hour."
+             ? "We couldn't reach the payment provider. Nothing was charged, and the keys we held for you will be released automatically shortly."
```

</details>

Next, the order pages, starting with a date-time formatter and the status badge:

<details><summary>🔧 Bash: Add a date-time formatter to the date helpers</summary>

```bash
cat >> src/lib/date.ts <<'EOF'

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

/** "2026-12-13T18:38:06Z" → "13 December 2026 at 19:38", in the viewer's own timezone. */
export function formatDateTime(isoTimestamp: string): string {
  return dateTime.format(new Date(isoTimestamp));
}
EOF
cat src/lib/date.ts | tail -8
```

**Output**

```
}

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

/** "2026-12-13T18:38:06Z" → "13 December 2026 at 19:38", in the viewer's own timezone. */
export function formatDateTime(isoTimestamp: string): string {
  return dateTime.format(new Date(isoTimestamp));
}
```

</details>

<details><summary>✏️ Write frontend\src\features\orders\OrderStatusBadge.tsx (18 lines)</summary>

```
import type { Order, OrderStatus } from "../../api/orders";

const tone: Record<OrderStatus, string> = {
  paid: "border-success text-success",
  pending: "border-accent text-accent",
  cancelled: "border-border-strong text-text-muted",
  failed: "border-danger text-danger",
};

/** The order status as a pill. The label comes from the API; only the color is decided here. */
export function OrderStatusBadge({ status }: { status: Order["status"] }) {
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${tone[status.value]}`}>
      {status.label}
    </span>
  );
}
```

</details>

Now the key row with reveal and copy:

<details><summary>✏️ Write frontend\src\features\orders\KeyCode.tsx (73 lines)</summary>

```
import { useEffect, useState } from "react";

import { KeyIcon } from "../cart/icons";

/** "ABCDE-12345-FGHIJ" → "•••••-•••••-•••••": same shape, nothing readable. */
function mask(code: string): string {
  return code.replace(/[^-\s]/g, "•");
}

/**
 * One delivered key: hidden until "Reveal" (so it isn't exposed on a shared screen by accident), with a
 * "Copy" button that works whether it is shown or not. The code is already in this page's data; hiding it
 * is a convenience for the buyer, not a security boundary.
 */
export function KeyCode({ code, label }: { code: string; label: string }) {
  const [revealed, setRevealed] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  // Turn "Copied" back into "Copy" after a moment.
  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = setTimeout(() => setCopyState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copyState]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("copied");
    } catch {
      // Clipboard blocked (permissions, insecure context): show the key so it can be selected by hand.
      setRevealed(true);
      setCopyState("failed");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 bg-field px-4 py-3">
      <KeyIcon className="size-5 shrink-0 text-text-muted" />
      <span className="sr-only">{label}:</span>
      <code className={`min-w-0 flex-1 font-mono text-base tracking-wider select-all ${revealed ? "" : "text-text-muted"}`}>
        {revealed ? code : <span aria-label="hidden">{mask(code)}</span>}
      </code>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setRevealed((v) => !v)}
          aria-pressed={revealed}
          className="rounded-button border border-text px-3 py-1.5 text-sm font-bold hover:bg-text hover:text-card"
        >
          {revealed ? "Hide" : "Reveal"}
        </button>
        <button
          type="button"
          onClick={copy}
          className="min-w-20 rounded-button bg-accent px-3 py-1.5 text-sm font-bold text-on-accent hover:bg-accent-hover"
        >
          {copyState === "copied" ? "Copied!" : "Copy"}
        </button>
… (12 more lines)
```

</details>

A bare `<span aria-label>` isn't reliably announced, so I'm switching to visible-mask plus screen-reader text:

<details><summary>✏️ Edit frontend\src\features\orders\KeyCode.tsx</summary>

```diff
-         {revealed ? code : <span aria-label="hidden">{mask(code)}</span>}
+         {revealed ? (
+           code
+         ) : (
+           <>
+             <span aria-hidden="true">{mask(code)}</span>
+             <span className="sr-only">hidden</span>
+           </>
+         )}
```

</details>

<details><summary>✏️ Write frontend\src\features\orders\OrdersPage.tsx (102 lines)</summary>

```
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { fetchOrders, type Order } from "../../api/orders";
import { ProductCover } from "../../components/ProductCover";
import { formatDateTime } from "../../lib/date";
import { formatPrice } from "../../lib/money";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { OrderStatusBadge } from "./OrderStatusBadge";

/** /orders: the signed-in user's order history, newest first (wrapped in RequireAuth). */
export function OrdersPage() {
  useDocumentTitle("My orders");
  const orders = useQuery({
    queryKey: ["account", "orders"], // "account" prefix: cleared on sign-out
    queryFn: ({ signal }) => fetchOrders(signal),
  });

  return (
    <div>
      <h1 className="text-3xl font-extrabold">My orders</h1>

      {orders.isPending ? (
        <div className="mt-6 flex animate-pulse flex-col gap-3" aria-busy="true" aria-label="Loading your orders">
          <div className="h-28 bg-card" />
          <div className="h-28 bg-card" />
          <div className="h-28 bg-card" />
        </div>
      ) : orders.isError ? (
        <div className="mt-6 bg-card p-8 text-center">
          <p className="font-semibold">Couldn't load your orders: {orders.error.message}</p>
          <button
            type="button"
            onClick={() => orders.refetch()}
            className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover"
          >
            Try again
          </button>
        </div>
      ) : orders.data.items.length === 0 ? (
        <div className="mt-6 bg-card px-6 py-16 text-center">
          <p className="text-lg font-bold">No orders yet</p>
          <p className="mt-1 text-text-muted">Keys you buy will appear here.</p>
          <Link
            to="/store"
            className="mt-6 inline-block rounded-button bg-accent px-5 py-2.5 font-bold text-on-accent hover:bg-accent-hover"
          >
            Browse the store
          </Link>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {orders.data.items.map((order) => (
            <li key={order.id}>
              <OrderRow order={order} />
            </li>
          ))}
        </ul>
      )}
    </div>
… (41 more lines)
```

</details>

Next, the order page: status-specific panels, items, and the keys.

<details><summary>✏️ Write frontend\src\features\orders\OrderPage.tsx (238 lines)</summary>

```
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router";

import { ApiError } from "../../api/client";
import { cancelOrder, fetchOrder, type Order, type OrderItem } from "../../api/orders";
import { ProductCover } from "../../components/ProductCover";
import { formatDateTime } from "../../lib/date";
import { formatPrice } from "../../lib/money";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { NotFoundPage } from "../NotFoundPage";
import { CheckoutSteps } from "../checkout/CheckoutSteps";
import { KeyCode } from "./KeyCode";
import { OrderStatusBadge } from "./OrderStatusBadge";

/** /orders/:id — one order with its delivered keys. Only the buyer can open it; others get "not found". */
export function OrderPage() {
  const { id } = useParams();
  const orderId = Number(id);
  const valid = Number.isInteger(orderId) && orderId > 0;
  useDocumentTitle(valid ? `Order #${orderId}` : undefined);

  // Set by the success page right after paying: show the "keys are ready" banner once.
  const location = useLocation();
  const justPaid = (location.state as { justPaid?: boolean } | null)?.justPaid === true;

  const order = useQuery({
    queryKey: ["account", "orders", orderId],
    queryFn: ({ signal }) => fetchOrder(orderId, signal),
    enabled: valid,
  });

  if (!valid || (order.error instanceof ApiError && order.error.status === 404)) {
    return <NotFoundPage />;
  }
  if (order.isPending) {
    return (
      <div className="animate-pulse" aria-busy="true" aria-label="Loading order">
        <div className="h-8 w-64 bg-card" />
        <div className="mt-6 h-40 bg-card" />
        <div className="mt-3 h-40 bg-card" />
      </div>
    );
  }
  if (order.isError) {
    return (
      <div className="bg-card p-8 text-center">
        <p className="font-semibold">Couldn't load this order: {order.error.message}</p>
        <button
          type="button"
          onClick={() => order.refetch()}
          className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover"
        >
          Try again
        </button>
      </div>
    );
  }

  const data = order.data;
  const paid = data.status.value === "paid";
… (177 more lines)
```

</details>

Same `React.ReactNode` slip here, fixing it:

<details><summary>✏️ Edit frontend\src\features\orders\OrderPage.tsx</summary>

```diff
-   tone: keyof typeof noticeTone;
-   title: string;
-   children: React.ReactNode;
- }) {
+   tone: keyof typeof noticeTone;
+   title: string;
+   children: ReactNode;
+ }) {
```

</details>

<details><summary>✏️ Edit frontend\src\features\orders\OrderPage.tsx</summary>

```diff
- import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
- import { Link, useLocation, useParams } from "react-router";
+ import type { ReactNode } from "react";
+ import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
+ import { Link, useLocation, useParams } from "react-router";
```

</details>

Now wiring it in: routes, header cart link, the success color token, and buy buttons on the product page.

<details><summary>✏️ Edit frontend\src\App.tsx</summary>

```diff
- import { OrdersPage } from "./features/orders/OrdersPage";
- import { NotFoundPage } from "./features/NotFoundPage";
+ import { OrdersPage } from "./features/orders/OrdersPage";
+ import { OrderPage } from "./features/orders/OrderPage";
+ import { CartPage } from "./features/cart/CartPage";
+ import { CheckoutSuccessPage } from "./features/checkout/CheckoutSuccessPage";
+ import { CheckoutCancelPage } from "./features/checkout/CheckoutCancelPage";
+ import { NotFoundPage } from "./features/NotFoundPage";
```

</details>

<details><summary>✏️ Edit frontend\src\App.tsx</summary>

```diff
-         <Route path="product/:slug" element={<ProductPage />} />
- 
-         {/* Signed-in users only: guests are sent to /login?next=<this page>. */}
-         <Route element={<RequireAuth />}>
-           <Route path="orders" element={<OrdersPage />} />
-         </Route>
+         <Route path="product/:slug" element={<ProductPage />} />
+         {/* Open to guests: the cart lives in the browser; checking out asks them to sign in. */}
+         <Route path="cart" element={<CartPage />} />
+ 
+         {/* Signed-in users only: guests are sent to /login?next=<this page>. */}
+         <Route element={<RequireAuth />}>
+           <Route path="orders" element={<OrdersPage />} />
+           <Route path="orders/:id" element={<OrderPage />} />
+           {/* Stripe's payment page sends the buyer back to one of these. */}
+           <Route path="checkout/success" element={<CheckoutSuccessPage />} />
+           <Route path="checkout/cancel" element={<CheckoutCancelPage />} />
+         </Route>
```

</details>

<details><summary>✏️ Edit frontend\src\components\layout\Header.tsx</summary>

```diff
-         <div className="ml-auto">
-           <UserMenu />
-         </div>
+         <div className="ml-auto flex items-center gap-5">
+           <CartLink />
+           <UserMenu />
+         </div>
```

</details>

<details><summary>✏️ Edit frontend\src\components\layout\Header.tsx</summary>

```diff
- import { UserMenu } from "../../features/auth/UserMenu";
+ import { UserMenu } from "../../features/auth/UserMenu";
+ import { CartLink } from "../../features/cart/CartLink";
```

</details>

<details><summary>✏️ Edit frontend\src\styles\index.css</summary>

```diff
-   --color-discount: #9be15d;        /* discount percentage */
-   --color-danger: #ff6b6b;
+   --color-discount: #9be15d;        /* discount percentage */
+   --color-success: #2cd3a3;         /* checkout steps done, paid orders (Eneba's teal check marks) */
+   --color-danger: #ff6b6b;
```

</details>

Product page: "Buy now" + "Add to cart" in the price box, and a cart button on every offer row.

<details><summary>✏️ Edit frontend\src\features\product\PriceBox.tsx</summary>

```diff
-         <p className="mt-4 text-sm text-text-muted">
-           Sold by <strong className="text-text">{best.seller.name}</strong> · {best.seller.rating.toFixed(1)}% positive
-         </p>
-       </div>
+         <p className="mt-4 text-sm text-text-muted">
+           Sold by <strong className="text-text">{best.seller.name}</strong> · {best.seller.rating.toFixed(1)}% positive
+         </p>
+ 
+         <div className="mt-5 flex gap-2">
+           <BuyNowButton offer={best} className="flex-1" />
+           <AddToCartButton offer={best} />
+         </div>
+       </div>
```

</details>

<details><summary>✏️ Edit frontend\src\features\product\PriceBox.tsx</summary>

```diff
- import { discountPercent, formatPrice } from "../../lib/money";
- 
- /** The price summary beside the product details: the best offer, and a jump to the full comparison. */
+ import { discountPercent, formatPrice } from "../../lib/money";
+ import { AddToCartButton, BuyNowButton } from "../cart/AddToCart";
+ 
+ /** The price summary beside the product details: the best offer, buy buttons, and a jump to the full comparison. */
```

</details>

<details><summary>✏️ Edit frontend\src\features\product\OfferList.tsx</summary>

```diff
-           priceAboveBest > 0 && (
-             <p className="text-xs text-text-subtle">+{formatPrice(priceAboveBest)} vs best price</p>
-           )
-         )}
-       </div>
-     </article>
+           priceAboveBest > 0 && (
+             <p className="text-xs text-text-subtle">+{formatPrice(priceAboveBest)} vs best price</p>
+           )
+         )}
+       </div>
+ 
+       <AddToCartButton offer={offer} variant={isBest ? "primary" : "outline"} className="w-full sm:w-auto" />
+     </article>
```

</details>

<details><summary>✏️ Edit frontend\src\features\product\OfferList.tsx</summary>

```diff
- import { discountPercent, formatPrice } from "../../lib/money";
- import { StarIcon } from "./icons";
+ import { discountPercent, formatPrice } from "../../lib/money";
+ import { AddToCartButton } from "../cart/AddToCart";
+ import { StarIcon } from "./icons";
```

</details>

<details><summary>🔧 Bash: Type-check and build the frontend</summary>

```bash
npx tsc --noEmit -p . 2>&1 | head -30 && echo TSC-DONE && npm run build 2>&1 | tail -8
```

**Output**

```
src/features/checkout/CheckoutSuccessPage.tsx(74,85): error TS2551: Property 'dataUpdateCount' does not exist on type 'QueryObserverPlaceholderResult<OrderStatusResponse, Error> | QueryObserverSuccessResult<OrderStatusResponse, Error>'. Did you mean 'dataUpdatedAt'?
  Property 'dataUpdateCount' does not exist on type 'QueryObserverPlaceholderResult<OrderStatusResponse, Error>'.
TSC-DONE

> marketplace-frontend@0.1.0 build
> tsc && vite build

src/features/checkout/CheckoutSuccessPage.tsx(74,85): error TS2551: Property 'dataUpdateCount' does not exist on type 'QueryObserverPlaceholderResult<OrderStatusResponse, Error> | QueryObserverSuccessResult<OrderStatusResponse, Error>'. Did you mean 'dataUpdatedAt'?
  Property 'dataUpdateCount' does not exist on type 'QueryObserverPlaceholderResult<OrderStatusResponse, Error>'.
```

</details>

The query result has no `dataUpdateCount`. I'll limit the polling by elapsed time instead, which also keeps render pure:

<details><summary>✏️ Edit frontend\src\features\checkout\CheckoutSuccessPage.tsx</summary>

```diff
- /** How often to ask again while the payment isn't confirmed yet, and how many times at most (~30 s). */
- const POLL_INTERVAL_MS = 2_000;
- const MAX_POLLS = 15;
+ /** How often to ask again while the payment isn't confirmed yet, and for how long at most. */
+ const POLL_INTERVAL_MS = 2_000;
+ const MAX_WAIT_MS = 30_000;
```

</details>

<details><summary>✏️ Edit frontend\src\features\checkout\CheckoutSuccessPage.tsx</summary>

```diff
-   const navigate = useNavigate();
-   const queryClient = useQueryClient();
- 
-   // A query rather than a mutation: confirming is safe to repeat (the server side is idempotent), and a
-   // query is deduplicated, retried and can poll by itself while the payment is still pending.
-   const confirm = useQuery({
-     queryKey: ["account", "checkout-confirm", sessionId],
-     queryFn: ({ signal }) => confirmCheckout(sessionId, signal),
-     enabled: sessionId !== "",
-     staleTime: Infinity,
-     refetchInterval: (query) =>
-       query.state.data?.status === "pending" && query.state.dataUpdateCount < MAX_POLLS ? POLL_INTERVAL_MS : false,
-   });
- 
-   const result = confirm.data;
+   const navigate = useNavigate();
+   const queryClient = useQueryClient();
+   const [startedAt] = useState(() => Date.now());
+ 
+   // A query rather than a mutation: confirming is safe to repeat (the server side is idempotent), and a
+   // query is deduplicated, retried and can poll by itself while the payment is still pending.
+   const confirm = useQuery({
+     queryKey: ["account", "checkout-confirm", sessionId],
+     queryFn: ({ signal }) => confirmCheckout(sessionId, signal),
+     enabled: sessionId !== "",
+     staleTime: Infinity,
+     refetchInterval: (query) =>
+       query.state.data?.status === "pending" && Date.now() - startedAt < MAX_WAIT_MS ? POLL_INTERVAL_MS : false,
+   });
+ 
+   const result = confirm.data;
+   const stoppedWaiting = confirm.dataUpdatedAt - startedAt >= MAX_WAIT_MS;
```

</details>

<details><summary>✏️ Edit frontend\src\features\checkout\CheckoutSuccessPage.tsx</summary>

```diff
-   if (result && result.status !== "paid" && (result.status !== "pending" || confirm.dataUpdateCount >= MAX_POLLS)) {
+   if (result && result.status !== "paid" && (result.status !== "pending" || stoppedWaiting)) {
```

</details>

<details><summary>✏️ Edit frontend\src\features\checkout\CheckoutSuccessPage.tsx</summary>

```diff
- import { useEffect, type ReactNode } from "react";
+ import { useEffect, useState, type ReactNode } from "react";
```

</details>

<details><summary>🔧 Bash: Type-check and build the frontend</summary>

```bash
npm run build 2>&1 | tail -8
```

**Output**

```
dist/assets/metropolis-latin-500-normal-DxBi40p1.woff    29.65 kB
dist/assets/metropolis-latin-800-normal-DMucbtmj.woff    29.78 kB
dist/assets/metropolis-latin-600-normal-CCsJ_uBM.woff    29.82 kB
dist/assets/metropolis-latin-700-normal-DkmpsX1S.woff    29.91 kB
dist/assets/index-BBTqLJ3Z.css                           27.75 kB │ gzip:   6.42 kB
dist/assets/index-G6sqRAAx.js                           368.02 kB │ gzip: 109.97 kB

[32m✓ built in 254ms[39m
```

</details>

<details><summary>💭 Thinking</summary>

The frontend builds cleanly, but I can't click through the UI here since there's no browser. Since `payment.go` has no tests and I lack Stripe keys, I'm adding a fake Stripe server to the Go tests, which needs one small exported constructor.

</details>

<details><summary>✏️ Edit backend\internal\stripe\client.go</summary>

```diff
- func NewClient(secretKey string) *Client {
- 	return &Client{
- 		secretKey: secretKey,
- 		baseURL:   apiURL,
- 		// Without a timeout a hung connection would hold the buyer's request forever.
- 		http: &http.Client{Timeout: 20 * time.Second},
- 	}
- }
+ func NewClient(secretKey string) *Client {
+ 	return NewClientWithBaseURL(secretKey, apiURL)
+ }
+ 
+ // NewClientWithBaseURL talks to another server instead of api.stripe.com: tests use it with a fake Stripe.
+ func NewClientWithBaseURL(secretKey, baseURL string) *Client {
+ 	return &Client{
+ 		secretKey: secretKey,
+ 		baseURL:   baseURL,
+ 		// Without a timeout a hung connection would hold the buyer's request forever.
+ 		http: &http.Client{Timeout: 20 * time.Second},
+ 	}
+ }
```

</details>

<details><summary>✏️ Edit backend\internal\stripe\stripe_test.go</summary>

```diff
- 	server := httptest.NewServer(fake)
- 	t.Cleanup(server.Close)
- 	c := NewClient("sk_test_123")
- 	c.baseURL = server.URL
- 	return c
+ 	server := httptest.NewServer(fake)
+ 	t.Cleanup(server.Close)
+ 	return NewClientWithBaseURL("sk_test_123", server.URL)
```

</details>

Now letting the test server take an optional Stripe client, then writing the payment-flow tests against a fake Stripe:

<details><summary>✏️ Edit backend\internal\orders\handler_test.go</summary>

```diff
- // testServer wires the auth and order routes the way main.go does, without Stripe.
- func testServer(t *testing.T) *http.ServeMux {
- 	repo := testRepo(t)
- 	sessions := auth.NewSessions("test-secret-that-is-at-least-32-bytes", false)
- 	mux := http.NewServeMux()
- 	auth.NewHandler(auth.NewRepo(testPool), sessions).Register(mux)
- 	NewHandler(repo, sessions, nil, "", "http://localhost:5173").Register(mux)
- 	return mux
- }
+ // testServer wires the auth and order routes the way main.go does, without Stripe.
+ func testServer(t *testing.T) *http.ServeMux {
+ 	return testServerWithStripe(t, nil, "")
+ }
+ 
+ func testServerWithStripe(t *testing.T, payments *stripe.Client, webhookSecret string) *http.ServeMux {
+ 	repo := testRepo(t)
+ 	sessions := auth.NewSessions("test-secret-that-is-at-least-32-bytes", false)
+ 	mux := http.NewServeMux()
+ 	auth.NewHandler(auth.NewRepo(testPool), sessions).Register(mux)
+ 	NewHandler(repo, sessions, payments, webhookSecret, "http://shop.test").Register(mux)
+ 	return mux
+ }
```

</details>

<details><summary>✏️ Edit backend\internal\orders\handler_test.go</summary>

```diff
- 	"marketplace/internal/auth"
- )
+ 	"marketplace/internal/auth"
+ 	"marketplace/internal/stripe"
+ )
```

</details>

<details><summary>✏️ Write backend\internal\orders\payment_test.go (363 lines)</summary>

```
package orders

// End-to-end tests of the payment flow through the real HTTP handlers and database, with a fake Stripe
// server standing in for api.stripe.com: checkout → pay → confirm (success page or webhook), cancel.

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"marketplace/internal/stripe"
)

const fakeWebhookSecret = "whsec_fake"

type fakeSession struct {
	stripe.CheckoutSession
	SuccessURL string
}

// fakeStripe implements the four Stripe endpoints the client uses, keeping sessions in memory.
type fakeStripe struct {
	mu       sync.Mutex
	sessions map[string]*fakeSession
	refunds  []string // payment intent ids
	nextID   int
}

func newFakeStripe(t *testing.T) (*fakeStripe, *stripe.Client) {
	f := &fakeStripe{sessions: map[string]*fakeSession{}}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /checkout/sessions", f.create)
	mux.HandleFunc("GET /checkout/sessions/{id}", f.get)
	mux.HandleFunc("POST /checkout/sessions/{id}/expire", f.expire)
	mux.HandleFunc("POST /refunds", f.refund)
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return f, stripe.NewClientWithBaseURL("sk_test_fake", server.URL)
}

func (f *fakeStripe) create(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	form, _ := url.ParseQuery(string(body))

	// The amount is computed from the line items, like Stripe does.
	var total int64
	for i := 0; form.Has(fmt.Sprintf("line_items[%d][quantity]", i)); i++ {
		qty, _ := strconv.ParseInt(form.Get(fmt.Sprintf("line_items[%d][quantity]", i)), 10, 64)
		unit, _ := strconv.ParseInt(form.Get(fmt.Sprintf("line_items[%d][price_data][unit_amount]", i)), 10, 64)
… (302 more lines)
```

</details>

<details><summary>🔧 Bash: Vet and run all backend tests including the payment flow tests</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && gofmt -l . ; go vet ./... && go test -count=1 ./... 2>&1 | tail -15
```

**Output**

```
?   	marketplace/cmd/api	[no test files]
ok  	marketplace/internal/auth	0.931s
ok  	marketplace/internal/catalog	0.494s
?   	marketplace/internal/config	[no test files]
?   	marketplace/internal/database	[no test files]
?   	marketplace/internal/httpx	[no test files]
ok  	marketplace/internal/orders	2.373s
ok  	marketplace/internal/stripe	0.933s
?   	marketplace/internal/testdb	[no test files]
?   	marketplace/migrations	[no test files]
```

</details>

Everything passes, including the six end-to-end payment-flow tests. Confirming they ran rather than skipped:

<details><summary>🔧 Bash: List top-level order test results</summary>

```bash
go test -count=1 -v ./internal/orders 2>&1 | grep -E "^--- (PASS|FAIL|SKIP)" 
```

**Output**

```
--- PASS: TestNormalizeCart (0.00s)
--- PASS: TestNormalizeCartLineLimit (0.00s)
--- PASS: TestOrdersArePrivate (0.15s)
--- PASS: TestCheckoutReservesKeysAndPricesOnTheServer (0.02s)
--- PASS: TestCheckoutOutOfStock (0.04s)
--- PASS: TestConcurrentCheckoutForTheLastKey (0.44s)
--- PASS: TestFinalizeOrderIsIdempotent (0.06s)
--- PASS: TestExpiredReservation (0.13s)
--- PASS: TestReleaseOrder (0.05s)
--- PASS: TestPaymentConfirmedBySuccessPage (0.14s)
--- PASS: TestPaymentConfirmedByWebhook (0.08s)
--- PASS: TestCancelledPaymentReleasesKeys (0.08s)
--- PASS: TestExpiredPaymentPageReleasesKeys (0.08s)
--- PASS: TestNewCheckoutClosesTheBuyersPreviousOne (0.09s)
--- PASS: TestLatePaymentForSoldOutKeysIsRefunded (0.09s)
```

</details>

All 15 order tests run and pass. Next I'm checking that the test runs left no throwaway databases behind, then stopping my test server on 8081.

<details><summary>🔧 Bash: Count leftover test databases</summary>

```bash
docker exec eneba-internship-marketplace-db-1 psql -U marketplace -d marketplace -tAc "SELECT count(*) FROM pg_database WHERE datname LIKE 'marketplace_test_%';"
```

**Output**

```
0
```

</details>

<details><summary>🔧 TaskStop</summary>

```json
{
  "task_id": "bxp858kxe"
}
```

**Output**

```
{"message":"Successfully stopped task: bxp858kxe (cd /e/projects/eneba-internship-marketplace/backend && PORT=8081 \"$TEMP/api-test.exe\" > \"$TEMP/api-test.log\" 2>&1)","task_id":"bxp858kxe","task_type":"local_bash","command":"cd /e/projects/eneba-internship-marketplace/backend && PORT=8081 \"$TEMP/api-test.exe\" > \"$TEMP/api-test.log\" 2>&1"}
```

</details>

The test databases were cleaned up and the test server is stopped. Now the docs and config, starting with `.env.example` and `render.yaml`:

<details><summary>✏️ Write .env.example (38 lines)</summary>

```
# Environment variables the backend reads. Never commit real values (.env is gitignored).
#
# Locally almost nothing is needed: without DATABASE_URL the backend uses the docker-compose database below.
# To try checkout locally, copy this file to .env (in the repository root) and fill in STRIPE_SECRET_KEY.
# The backend reads .env only in development. In production every value is set in the Render dashboard.

# "development" (default) or "production". In production a missing required value is a startup error.
APP_ENV=development

# Postgres connection string (local docker-compose database on host port 5433).
# Production: the Neon connection string, with ?sslmode=require
DATABASE_URL=postgres://marketplace:marketplace@localhost:5433/marketplace?sslmode=disable

# Port the Go API listens on (Render sets this automatically)
PORT=8080

# Signs session tokens (the httpOnly "session" cookie). At least 32 characters.
# Locally a built-in development secret is used when unset; in production it is required.
# Production: generated by Render (render.yaml → generateValue), never copied anywhere.
JWT_SECRET=

# Public address of the frontend: Stripe's payment page sends the buyer back to pages under it.
# Locally defaults to the Vite dev server. Production: set in render.yaml.
SITE_URL=http://localhost:5173

# Stripe secret key, TEST MODE ONLY (sk_test_... or rk_test_...): the server refuses to start with a live key.
# Stripe dashboard (test mode) → Developers → API keys → Secret key.
# Locally: optional, but checkout answers "Payments are not set up" without it. Production: required.
STRIPE_SECRET_KEY=

# Signing secret of the Stripe webhook endpoint (whsec_...), used to check that webhooks come from Stripe.
# Production: Stripe dashboard → Developers → Webhooks → endpoint
#   https://marketplace-api-en6w.onrender.com/api/webhooks/stripe
#   events: checkout.session.completed, checkout.session.expired → "Signing secret".
# Locally: optional. Payments are also confirmed when the buyer returns from Stripe. With the Stripe CLI,
#   `stripe listen --forward-to localhost:8080/api/webhooks/stripe` prints a secret to use here.
STRIPE_WEBHOOK_SECRET=
```

</details>

<details><summary>✏️ Edit render.yaml</summary>

```diff
-       - key: JWT_SECRET
-         generateValue: true           # Render creates a random secret once; it never appears in the repo
+       - key: JWT_SECRET
+         generateValue: true           # Render creates a random secret once; it never appears in the repo
+       - key: SITE_URL
+         value: https://eneba-internship-marketplace.vercel.app   # Stripe sends buyers back here (not a secret)
+       - key: STRIPE_SECRET_KEY
+         sync: false                   # Stripe test-mode secret key (sk_test_...), set in the dashboard
+       - key: STRIPE_WEBHOOK_SECRET
+         sync: false                   # signing secret of the Stripe webhook endpoint (whsec_...), set in the dashboard
```

</details>

Now the README: run instructions, API table, and a "Checkout and payments" section.

<details><summary>✏️ Edit README.md</summary>

````diff
- No environment variables are needed locally: the backend falls back to the docker-compose database.
- See [.env.example](.env.example) for the variables production uses.
+ No environment variables are needed to browse locally: the backend falls back to the docker-compose database.
+ See [.env.example](.env.example) for the variables production uses.
+ 
+ **To try checkout locally**, copy `.env.example` to `.env` (repository root, gitignored) and set
+ `STRIPE_SECRET_KEY` to your Stripe **test-mode** secret key (`sk_test_...`). The backend reads `.env` in
+ development only. Pay with card `4242 4242 4242 4242`, any future expiry date, any CVC. No webhook is needed locally:
+ the success page confirms the payment with Stripe itself.
+ 
+ ### Tests
+ 
+ ```bash
+ cd backend
+ go test ./...
+ ```
+ 
+ The database tests (orders, checkout, payments) create a throwaway database on the docker-compose server, apply
+ all migrations and drop it afterwards, so `docker compose up -d` must be running. Without it they are skipped.
+ `TEST_DATABASE_URL` points them at another server.
````

</details>

<details><summary>✏️ Edit README.md</summary>

```diff
- Errors are returned as `{"error": "message"}` with a matching status code (400 for bad params, 401, 404, 409, 500).
+ ### Cart, checkout and orders
+ 
+ | Method | Path | Auth | Body → Response |
+ |--------|------|------|-----------------|
+ | POST | `/api/cart/quote` | — | `{"items": [{"offerId", "quantity"}]}` → `{"lines", "unavailableOfferIds", "itemCount", "totalCents"}`: current prices and stock |
+ | POST | `/api/checkout` | user | `{"items": [...]}` → `201 {"orderId", "checkoutUrl"}`. 409 when out of stock (nothing reserved, nothing charged) |
+ | POST | `/api/checkout/confirm` | user | `{"sessionId"}` → `{"orderId", "status"}`: checks the payment with Stripe and delivers the keys |
+ | POST | `/api/orders/{id}/cancel` | owner | → `{"orderId", "status"}`: closes the payment page, releases the keys |
+ | GET | `/api/orders` | user | → `{"items": [Order]}`, newest first, without keys |
+ | GET | `/api/orders/{id}` | owner | → `Order` with the delivered keys |
+ | POST | `/api/webhooks/stripe` | Stripe signature | Stripe events `checkout.session.completed` / `checkout.session.expired` |
+ 
+ "owner": another user's order answers **404**, exactly like an order that doesn't exist, so order ids can't be probed.
+ 
+ Errors are returned as `{"error": "message"}` with a matching status code (400 for bad params, 401, 404, 409, 500, 502
+ when Stripe can't be reached, 503 when payments aren't configured).
+ 
+ ## Checkout and payments
+ 
+ The cart lives in `localStorage` (it works for guests) and holds only offer ids and quantities. Prices always come
+ from the server: the cart page asks `/api/cart/quote`, and checkout prices everything again.
+ 
+ **Keys** move through `available → reserved → sold`. A reservation belongs to one order item and has an expiry
+ (`reserved_until`, 40 minutes). **Orders** move from `pending` to `paid`, `cancelled` (payment page left or expired)
+ or `failed` (the payment couldn't start, or a late payment was refunded).
+ 
+ Step by step:
+ 
+ 1. **Checkout** (`POST /api/checkout`, sign-in required). One database transaction loads the offers' current prices,
+    creates a `pending` order with its items, and reserves the keys:
+    `SELECT ... FROM sellable_keys ... FOR UPDATE SKIP LOCKED`, then marks them `reserved`. If any line can't get
+    enough keys, the whole transaction is rolled back and the buyer gets a 409 *before* any payment.
+ 2. **Payment page**. The server creates a Stripe Checkout Session in EUR from the order's own amounts and sends the
+    browser there. The session closes after 31 minutes, and the reservation lasts 40, so a payment made at the last
+    second still finds its keys while the confirmation is on its way.
+ 3. **Confirmation**, from two directions, both ending in the same `FinalizeOrder`:
+    - the buyer returns to `/checkout/success?session_id=...` and the frontend calls `/api/checkout/confirm`. The
+      server doesn't trust the URL: it asks the Stripe API whether that session is paid;
+    - Stripe calls `POST /api/webhooks/stripe`, signed with HMAC-SHA256; the signature and its timestamp are checked.
+ 
+    `FinalizeOrder` locks the order row, so concurrent calls run one after another, and a second call sees `paid` and
+    does nothing. It turns the reserved keys into `sold` and the order into `paid` in one transaction.
+ 4. **Keys**: the order page shows them masked, with *Reveal* and *Copy*. Only `sold` keys are ever returned.
+ 
+ **Cancelling**: Stripe's back link opens `/checkout/cancel`, which calls `/api/orders/{id}/cancel`. The server first
+ tells Stripe to expire the session, so it can't be paid any more, then releases the keys. If Stripe says the session
+ was already paid, the order is delivered instead. An expired payment page (webhook `checkout.session.expired`) is
+ handled the same way. Starting a new checkout cancels the buyer's earlier unpaid one, so pressing Back on the payment
+ page doesn't leave the buyer's own keys blocked.
+ 
+ **Lazy expiry, no cron**: the `sellable_keys` view (migration `0004`) counts a reservation past its expiry as
+ available. Stock counts and new reservations read that view, so an abandoned checkout's keys are simply taken by the
+ next buyer. Pending orders are also refreshed from Stripe when their owner opens them.
+ 
+ **Late payment edge case**: if the confirmation arrives after the reservation expired *and* another buyer took the
+ keys, `FinalizeOrder` reserves replacements from the same offer. If the offer sold out, the order becomes `failed` and
+ the payment is refunded through the Stripe API (idempotent per payment).
+ 
+ Stripe is called with a small hand-written client (`backend/internal/stripe`, four REST calls plus webhook signature
… (7 more lines)
```

</details>

<details><summary>✏️ Edit README.md</summary>

```diff
- | Secrets  | Render dashboard | `JWT_SECRET` is generated by Render (`generateValue` in render.yaml), never copied anywhere |
+ | Secrets  | Render dashboard | `JWT_SECRET` is generated by Render (`generateValue` in render.yaml), never copied anywhere. `STRIPE_SECRET_KEY` (test mode) and `STRIPE_WEBHOOK_SECRET` are entered in the dashboard |
+ | Payments | Stripe, test mode | Webhook endpoint `https://marketplace-api-en6w.onrender.com/api/webhooks/stripe` with events `checkout.session.completed` and `checkout.session.expired` |
```

</details>

<details><summary>✏️ Edit README.md</summary>

```diff
- - **Frontend**: the current user is one TanStack Query entry (`useCurrentUser`). `RequireAuth` guards routes
-   (currently `/orders`) and sends guests to `/login?next=<page>`; after signing in they return there.
+ - **Frontend**: the current user is one TanStack Query entry (`useCurrentUser`). `RequireAuth` guards routes
+   (`/orders`, `/orders/:id`, `/checkout/*`) and sends guests to `/login?next=<page>`; after signing in they return there.
```

</details>

Now CLAUDE.md: data model, key rules and phase status.

<details><summary>✏️ Edit CLAUDE.md</summary>

```diff
- `users`, `products` (slug, name, description, platform, region, type, genre, cover_url, release_date),
- `sellers` (name, rating), `offers` (product_id, seller_id, price_cents, old_price_cents?),
- `product_keys` (offer_id, code, status available|sold, order_item_id), `orders` (user_id, status
- pending|paid|failed, total_cents), `order_items` (order_id, offer_id, unit_price_cents, quantity),
- `homepage_blocks` (position, type, title, config jsonb, enabled), `banners`.
- View `product_listing` = product + cheapest in-stock offer price + offer count + units sold.
+ `users`, `products` (slug, name, description, platform, region, type, genre, cover_url, release_date),
+ `sellers` (name, rating), `offers` (product_id, seller_id, price_cents, old_price_cents?),
+ `product_keys` (offer_id, code, status available|reserved|sold, order_item_id, reserved_until), `orders` (user_id,
+ status pending|paid|cancelled|failed, total_cents, stripe_session_id, checkout_url), `order_items` (order_id,
+ offer_id, unit_price_cents, quantity), `homepage_blocks` (position, type, title, config jsonb, enabled), `banners`.
+ View `sellable_keys` = available keys + reservations past `reserved_until` (the one definition of "in stock").
+ View `product_listing` = product + cheapest in-stock offer price + offer count + units sold.
```

</details>

<details><summary>✏️ Edit CLAUDE.md</summary>

```diff
- - **Cart lives in localStorage** (works for guests). Checkout requires sign-in and sends the cart to the server.
- - **Key delivery is atomic**: one transaction locks available keys (`FOR UPDATE SKIP LOCKED`), marks them sold,
-   attaches them to order items, marks the order paid. Two buyers can never get the same key; out of stock
-   fails cleanly.
+ - **Cart lives in localStorage** (works for guests; `features/cart/cart.ts`, `useSyncExternalStore`), offer ids and
+   quantities only. The cart page prices it with `POST /api/cart/quote`. Checkout requires sign-in.
+ - **Order lifecycle** (`backend/internal/orders/lifecycle.go`, one transaction each): `CreatePendingOrder` prices
+   from the DB, creates a pending order and reserves keys from `sellable_keys` with `FOR UPDATE SKIP LOCKED`
+   (out of stock → `*OutOfStockError`, everything rolled back, 409 before any payment); `FinalizeOrder` (lock order
+   row → reserved keys sold → order paid; idempotent; re-reserves keys lost to expiry, else `failed` + refund);
+   `ReleaseOrder` (pending only → keys available, order cancelled/failed). Reservations last 40 min, the Stripe
+   session 31 min. Lazy expiry: no cron, `sellable_keys` treats expired reservations as available.
+ - **Payments** (`orders/payment.go`): every path that learns about a payment (webhook, success page confirm, cancel,
+   opening a pending order) ends in `applySession`, which is the only place that maps a Stripe session state to
+   Finalize/Release. Stripe is called through `internal/stripe`, a small hand-written REST client (create, get and
+   expire session, refund, webhook HMAC check). Test mode only: config refuses non-`sk_test_`/`rk_test_` keys. A new
+   checkout cancels the buyer's earlier unpaid one. Stripe keys come from `.env` locally (loaded in development only,
+   `config/dotenv.go`) and from the Render dashboard in production.
+ - **DB tests** use `internal/testdb` (a throwaway database on the docker-compose server, migrated, dropped
+   afterwards; skipped if unreachable). Payment flow tests run the real handlers against a fake Stripe `httptest` server.
```

</details>

<details><summary>✏️ Edit CLAUDE.md</summary>

```diff
- 6. **Cart + checkout + Stripe**: localStorage cart, server-side order creation, Stripe Checkout (test mode),
-    webhook/confirmation → atomic key delivery, order history.
+ 6. **Cart + checkout + Stripe** ✅ (done 2026-12-13): localStorage cart + header badge, `/cart` page (server-priced
+    quote, stock warnings, sign-in box), `POST /api/checkout` (pending order + key reservation), Stripe Checkout
+    (EUR, card, test mode), confirmation via success page and signed webhook → idempotent `FinalizeOrder`, cancel
+    and expiry release keys, `/orders` history + `/orders/:id` with reveal/copy keys, migration `0004_checkout.sql`.
+    Production needs `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` in the Render dashboard and the Stripe webhook
+    endpoint `https://marketplace-api-en6w.onrender.com/api/webhooks/stripe`.
```

</details>

<details><summary>✏️ Edit CLAUDE.md</summary>

```diff
-   protected pages go inside the `<RequireAuth />` route in `App.tsx`; per-user query keys start with `"account"`
+   protected pages go inside the `<RequireAuth />` route in `App.tsx` (orders, checkout return pages); per-user query keys start with `"account"`
```

</details>

<details><summary>✏️ Edit CLAUDE.md</summary>

```diff
- Config only via env vars. Commit `.env.example`, never `.env`.
+ Config only via env vars (in development the backend also reads a gitignored `.env` in the repo root; real env
+ vars win). Commit `.env.example`, never `.env`.
```

</details>

Now GO_NOTES.md: the new Go idioms from this phase, mapped to C#.

<details><summary>✏️ Edit docs\GO_NOTES.md</summary>

```diff
- | **`errors.As(err, &pgErr)`** | `catch (PostgresException ex) when (ex.SqlState == "23505")`: finds an error of a given *type* in the wrap chain and gives you that typed value. (`errors.Is` compares with one specific value instead.) | `auth/repo.go` `CreateUser` |
+ | **`errors.As(err, &pgErr)`** | `catch (PostgresException ex) when (ex.SqlState == "23505")`: finds an error of a given *type* in the wrap chain and gives you that typed value. (`errors.Is` compares with one specific value instead.) | `auth/repo.go` `CreateUser` |
+ | **Custom error type** `type OutOfStockError struct{...}` + `func (e *OutOfStockError) Error() string` | A custom `Exception` subclass with extra properties. Any type with an `Error() string` method *is* an error (implicit interface). The handler gets the details back with `errors.As(err, &outOfStock)`. | `orders/model.go`, `orders/handler.go` |
+ | **`switch { case errors.As(err, &x): ... case err != nil: ... }`** | A `catch` chain: one `case` per kind of error, the generic one last. | `orders/handler.go` `checkout` |
```

</details>

<details><summary>✏️ Edit docs\GO_NOTES.md</summary>

```diff
- | **`context.WithTimeout(...)` + `defer cancel()`** | `new CancellationTokenSource(TimeSpan)`, disposed at the end. | `healthHandler`, shutdown |
+ | **`context.WithTimeout(...)` + `defer cancel()`** | `new CancellationTokenSource(TimeSpan)`, disposed at the end. | `healthHandler`, shutdown |
+ | **`context.WithoutCancel(r.Context())`** | Passing `CancellationToken.None` instead of `HttpContext.RequestAborted` (but keeping the request's values): once keys are reserved, checkout finishes even if the buyer closes the tab. | `orders/handler.go` `checkout` |
+ | **`sync.WaitGroup`** (`Add`, `Done`, `Wait`) | `await Task.WhenAll(tasks)`: waits until every goroutine has finished. | `TestConcurrentCheckoutForTheLastKey` |
+ | **Closing a channel as a start signal**: goroutines block on `<-start`, then `close(start)` releases all of them at once | A `ManualResetEventSlim` / `TaskCompletionSource` every task awaits before running, so they really start together. | `orders/lifecycle_test.go` |
+ | **Loop variables are per-iteration** (Go 1.22+): `for i, buyer := range buyers { go func() { use(i, buyer) }() }` is safe | Like C# 5+'s `foreach`: each closure captures its own copy. (Older Go shared one variable, a classic bug.) | `lifecycle_test.go` |
+ | **`sync.Mutex`** `mu.Lock(); defer mu.Unlock()` | `lock (obj) { ... }`. | fake Stripe in `orders/payment_test.go` |
+ | **`atomic.Int64`** `.Add(1)` | `Interlocked.Increment(ref n)`: a counter safe to bump from many goroutines. | `fixtureSeq` in `lifecycle_test.go` |
```

</details>

<details><summary>✏️ Edit docs\GO_NOTES.md</summary>

```diff
- | **`json.NewDecoder(http.MaxBytesReader(...)).Decode(&dst)`** | `[FromBody]` model binding with a request size limit. `DisallowUnknownFields` makes a misspelled field a 400 instead of being ignored. | `httpx.ReadJSON` |
+ | **`json.NewDecoder(http.MaxBytesReader(...)).Decode(&dst)`** | `[FromBody]` model binding with a request size limit. `DisallowUnknownFields` makes a misspelled field a 400 instead of being ignored. | `httpx.ReadJSON` |
+ | **`io.ReadAll(http.MaxBytesReader(...))`** | `await new StreamReader(Request.Body).ReadToEndAsync()` with a size cap. The webhook needs the raw bytes, because the signature is computed over exactly them. | `orders/payment.go` `stripeWebhook` |
+ | **`&http.Client{Timeout: 20 * time.Second}`** + `http.NewRequestWithContext(ctx, ...)` + `client.Do(req)` | `new HttpClient { Timeout = TimeSpan.FromSeconds(20) }` + `SendAsync(request, token)`. One client is reused for all calls. | `stripe/client.go` |
+ | **`url.Values{}` + `form.Set(k, v)` + `form.Encode()`** | `new FormUrlEncodedContent(dictionary)`: an `application/x-www-form-urlencoded` body, which is what Stripe's API takes. | `stripe/client.go` |
+ | **`json.RawMessage`** | `JsonElement`: keeps a part of the JSON undecoded until you know what type it is (a webhook event's `data.object`). | `stripe/webhook.go` |
+ | **Anonymous struct for one-off decoding** `var answer struct { Error struct { Message string } }` | An anonymous type / a private record used once: no need to name a type for a shape read in one place. | `stripe/client.go` `call` |
+ | **`hmac.New(sha256.New, key)` + `hmac.Equal(a, b)`** | `new HMACSHA256(key).ComputeHash(...)` + `CryptographicOperations.FixedTimeEquals(a, b)`: the comparison takes the same time however many bytes match. | `stripe/webhook.go` |
+ | **`httptest.NewServer(handler)`** | A fake HTTP server on a random local port, like WireMock.Net or `WebApplicationFactory`: tests point the Stripe client at it. | `stripe/stripe_test.go`, `orders/payment_test.go` |
```

</details>

<details><summary>✏️ Edit docs\GO_NOTES.md</summary>

```diff
- | **`INSERT ... RETURNING id`** + `QueryRow(...).Scan(&id)` | `ExecuteScalar` on `INSERT ... RETURNING id` (or `SCOPE_IDENTITY()` in SQL Server). | `auth/repo.go` `CreateUser` |
+ | **`INSERT ... RETURNING id`** + `QueryRow(...).Scan(&id)` | `ExecuteScalar` on `INSERT ... RETURNING id` (or `SCOPE_IDENTITY()` in SQL Server). | `auth/repo.go` `CreateUser` |
+ | **`tx, err := pool.Begin(ctx)`; `defer tx.Rollback(ctx)`; pass `pgx.Tx` to helpers; `tx.Commit(ctx)`** | `await using var tx = await conn.BeginTransactionAsync()` passed to helper methods; any early `return` rolls back. | `orders/lifecycle.go` |
+ | **`tag, err := tx.Exec(...)`; `tag.RowsAffected()`** | The `int` returned by `ExecuteNonQuery()`: how many rows the UPDATE changed (here: how many keys were reserved). | `reserveKeys` |
+ | **Read all rows before the next query** in a transaction | Like a `DataReader` with MARS off: one connection runs one command at a time, so collect rows into a slice first. | `itemsToDeliver` |
+ | **`make_interval(secs => $4)`** with a `float64` argument | Passing a `TimeSpan` as SQL `interval`: computed with the database clock, the same clock `now()` in the `sellable_keys` view uses. | `reserveKeys` |
```

</details>

<details><summary>✏️ Edit docs\GO_NOTES.md</summary>

```diff
- | **`httptest.NewRecorder()` / `httptest.NewRequest(...)`** | `DefaultHttpContext` in ASP.NET Core unit tests: call a handler directly, with no server or network, and inspect the status, headers and cookies it wrote. | `auth/auth_test.go` |
+ | **`httptest.NewRecorder()` / `httptest.NewRequest(...)`** | `DefaultHttpContext` in ASP.NET Core unit tests: call a handler directly, with no server or network, and inspect the status, headers and cookies it wrote. | `auth/auth_test.go` |
+ | **`func TestMain(m *testing.M)`** | `[AssemblyInitialize]` / an xUnit collection fixture: runs once around all tests of the package (create the test database, `m.Run()`, drop it). | `orders/lifecycle_test.go` |
+ | **`t.Skipf(...)`** | `Skip.If(...)` / `[Fact(Skip = ...)]` decided at runtime: database tests skip when no database is reachable. | `testRepo` |
+ | **`t.Helper()`** | Marks a helper so a failure is reported at the caller's line, not inside the helper. No direct C# equivalent. | fixtures in `lifecycle_test.go` |
+ | **`t.Cleanup(func)`** | `IDisposable` on the test class: runs after the test (here: stops the fake server). | `stripe/stripe_test.go` |
+ | **`t.Run(name, func)` for steps of one scenario** | Nested test cases: each subtest passes or fails on its own and shows by name in the output. | `TestExpiredReservation` |
```

</details>

<details><summary>✏️ Edit docs\GO_NOTES.md</summary>

```diff
- | **`fmt.Sprintf("%[1]s = %[2]s", a, b)`** | `string.Format("{0} = {1}", a, b)`: `%[n]s` picks argument n, so one argument can be used several times. | `searchRank` |
+ | **`fmt.Sprintf("%[1]s = %[2]s", a, b)`** | `string.Format("{0} = {1}", a, b)`: `%[n]s` picks argument n, so one argument can be used several times. | `searchRank` |
+ | **`key, value, ok := strings.Cut(line, "=")`** | `line.Split('=', 2)` with a check that there were two parts. | `config/dotenv.go` |
+ | **`os.LookupEnv(key)`** vs `os.Getenv(key)` | `Environment.GetEnvironmentVariable(key) is null`: `LookupEnv` tells "not set" apart from "set to empty". | `config/dotenv.go` |
+ 
+ ## Pointers and slices
+ 
+ | Go | C# equivalent | Where |
+ |----|---------------|-------|
+ | **`byOrder[id] = &orders[i]`**: a pointer to a slice element | A `ref` local to an array element: changing `byOrder[id].Items` changes `orders[i]`. Take such pointers only after the slice stops growing: `append` may move the elements to a new array, leaving old pointers behind. | `orders/repo.go` `attachItems` |
```

</details>

Docs are done. Final checks before committing: gofmt, vet, the full test suite, the frontend build, and a scan to make sure nothing secret-looking is staged.

<details><summary>🔧 Bash: Run all checks and scan the diff for key-like strings</summary>

```bash
cd /e/projects/eneba-internship-marketplace && (cd backend && gofmt -l . && go vet ./... && go test -count=1 ./... 2>&1 | grep -v "no test files") && (cd frontend && npm run build 2>&1 | tail -2) && git status --short && echo "--- secret scan of changes:" && git diff | grep -nE "sk_(test|live)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,}" || echo "no key-like strings"
```

**Output**

```
ok  	marketplace/internal/auth	0.938s
ok  	marketplace/internal/catalog	0.510s
ok  	marketplace/internal/orders	2.230s
ok  	marketplace/internal/stripe	0.955s

[32m✓ built in 247ms[39m
 M .env.example
 M CLAUDE.md
 M README.md
 M backend/cmd/api/main.go
 M backend/internal/catalog/labels.go
 M backend/internal/catalog/repo.go
 M backend/internal/config/config.go
 M docs/GO_NOTES.md
 M frontend/src/App.tsx
 M frontend/src/api/client.ts
 M frontend/src/components/layout/Header.tsx
 M frontend/src/features/orders/OrdersPage.tsx
 M frontend/src/features/product/OfferList.tsx
 M frontend/src/features/product/PriceBox.tsx
 M frontend/src/lib/date.ts
 M frontend/src/styles/index.css
 M render.yaml
?? backend/internal/config/dotenv.go
?? backend/internal/orders/
?? backend/internal/stripe/
?? backend/internal/testdb/
?? backend/migrations/0004_checkout.sql
?? frontend/src/api/orders.ts
?? frontend/src/features/cart/
?? frontend/src/features/checkout/
?? frontend/src/features/orders/KeyCode.tsx
?? frontend/src/features/orders/OrderPage.tsx
?? frontend/src/features/orders/OrderStatusBadge.tsx
--- secret scan of changes:
warning: in the working copy of '.env.example', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'CLAUDE.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'README.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/cmd/api/main.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/catalog/labels.go', LF will be replaced by CRLF the next time Git touches it
… (13 more lines)
```

</details>

Everything is green and nothing secret-looking is in the diff; the LF/CRLF warnings are normal on Windows. Committing in logical steps:

<details><summary>🔧 Bash: Commit phase 6 in five logical commits</summary>

```bash
git add backend/migrations/0004_checkout.sql backend/internal/catalog/labels.go backend/internal/catalog/repo.go && git commit -q -F - <<'EOF'
feat(db): key reservations, sellable_keys view and cancelled orders

Migration 0004: keys become available | reserved | sold with reserved_until; the
sellable_keys view counts expired reservations as available (lazy expiry, no cron)
and is now the single definition of stock for product_listing and product offers.
Orders gain the cancelled status, stripe_session_id and checkout_url.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add backend/internal/stripe backend/internal/config .env.example render.yaml && git commit -q -F - <<'EOF'
feat(backend): Stripe test-mode client and local .env loading

internal/stripe: a small REST client (create/get/expire Checkout Session, refund)
and webhook signature verification (HMAC-SHA256, timestamp tolerance), with tests
against a fake server. Config adds SITE_URL, STRIPE_SECRET_KEY (test keys only)
and STRIPE_WEBHOOK_SECRET, required in production; development reads a gitignored
.env so the Stripe key never has to live in the shell or the repo.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add backend/internal/orders backend/internal/testdb backend/cmd/api/main.go && git commit -q -F - <<'EOF'
feat(backend): checkout with key reservation, Stripe payment and idempotent delivery

internal/orders: cart quote, POST /api/checkout (server-priced pending order +
FOR UPDATE SKIP LOCKED key reservation in one transaction, 409 before payment when
out of stock), Stripe Checkout session, confirmation from the success page (verified
with the Stripe API) and the signed webhook through one idempotent FinalizeOrder,
cancel/expiry releasing keys, order history and owner-only order pages (404 for
others). Tests cover the last-key race, finalize idempotency, out of stock, lazy
expiry, release, privacy and the full flow against a fake Stripe server.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add frontend && git commit -q -F - <<'EOF'
feat(frontend): cart, checkout and order pages

localStorage cart with a header badge, add-to-cart and buy-now on the product page
with an Eneba-style dialog, /cart with server-priced lines, stock warnings and a
sign-in box, redirect to Stripe, /checkout/success and /checkout/cancel return
pages, order history and an order page with reveal + copy for delivered keys.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add README.md CLAUDE.md docs/GO_NOTES.md && git commit -q -F - <<'EOF'
docs: document checkout and payments, new Go idioms, mark phase 6 done

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git status --short; git log --oneline -6; git status -sb | head -1
```

**Output**

```
warning: in the working copy of 'backend/internal/catalog/labels.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/catalog/repo.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/migrations/0004_checkout.sql', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of '.env.example', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/config/config.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'render.yaml', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/config/dotenv.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/stripe/client.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/stripe/stripe_test.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/stripe/webhook.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/cmd/api/main.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/cart.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/cart_test.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/handler.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/handler_test.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/lifecycle.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/lifecycle_test.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/model.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/payment.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/payment_test.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/orders/repo.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/testdb/testdb.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/App.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/api/client.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/components/layout/Header.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/orders/OrdersPage.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/OfferList.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/PriceBox.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/lib/date.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/styles/index.css', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/api/orders.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/cart/AddToCart.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/cart/CartLink.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/cart/CartPage.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/cart/cart.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/cart/icons.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/checkout/CheckoutCancelPage.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/checkout/CheckoutSteps.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/checkout/CheckoutSuccessPage.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/orders/KeyCode.tsx', LF will be replaced by CRLF the next time Git touches it
… (12 more lines)
```

</details>

Phase 6 is built and committed locally in 5 commits, not pushed. All Go tests pass, including the three you asked for, and the frontend builds. Two things are still untested: real Stripe calls (there are no test keys yet) and clicking through the pages in a browser (this session has none). In their place, the Go tests run the whole payment flow through the real handlers and database, against a fake Stripe server.

## What was built
- **Cart:** stored in localStorage, with a count badge on a header cart icon. The product page has "Buy now" and "Add to cart" buttons, plus an "Added to cart" popup like Eneba's. The `/cart` page shows server prices, stock warnings and a sign-in box for guests.
- **Backend:** a migration `0004_checkout.sql` and two new packages: `internal/orders` (cart pricing, checkout, payments, orders) and `internal/stripe` (the Stripe calls).
- **Orders:** `/orders` lists your orders. `/orders/:id` shows the keys masked, with Reveal and Copy buttons. Another user's order returns 404, exactly like an order that doesn't exist.
- **Tests:** two buyers racing for the last key, `FinalizeOrder` called twice and five times at once, out of stock (including undoing a cart where only one line is short), expired reservations being resold, and order privacy. The fake-Stripe flow tests cover the success page, a forged and a repeated webhook, cancel, expiry and refund. I also removed the row locking on purpose once: the race test then failed, so it really guards against selling one key twice.

## The payment flow, step by step
1. **Add to cart.** The browser stores only which offer and how many. Prices are never stored or sent by the browser.
2. **Cart page.** The browser asks the server to price the cart (`POST /api/cart/quote`), so you always see current prices and stock.
3. **Proceed to payment.** You must be signed in. In one database transaction, the server looks up the real prices, creates an order marked "pending", and locks and reserves the keys. If any item doesn't have enough keys, the whole thing is undone and you see "out of stock" before paying anything. Two buyers can't reserve the same key: one gets it and the other is told it's out of stock.
4. **Stripe payment page.** The server creates a Stripe payment page in euros from the order's own amounts and sends your browser there. The page stays open 31 minutes; the keys stay reserved 40 minutes, so a last-second payment still finds them.
5. **Confirmation, from two directions:**
   - When you come back to `/checkout/success`, the page asks the server to confirm. The server doesn't trust the link: it asks Stripe directly whether that payment went through.
   - Stripe also calls the webhook. The server checks Stripe's signature first, so a fake call is rejected.
   
   Both end in the same `FinalizeOrder`. It locks the order, turns the reserved keys into sold, and marks the order paid. If it runs a second time, it sees "already paid" and changes nothing.
6. **Keys.** The cart is emptied and you land on the order page, which shows the keys with Reveal and Copy.
7. **Cancelling.** Stripe's back link leads to `/checkout/cancel`. The server first tells Stripe to close the payment page so it can't be paid any more, then puts the keys back on sale. If Stripe says the payment already went through, the order is delivered instead. An expired payment page is handled the same way.
8. **Abandoned checkouts.** There's no cleanup job. A reservation past its 40 minutes simply counts as available again, and the next buyer takes the key. A late payment for keys that were sold in the meantime gets replacement keys, or a full refund if the offer sold out.

## Decisions worth knowing
- **Stripe without the official SDK.** `internal/stripe` makes four plain HTTP calls and checks the webhook signature itself. That keeps the whole payment path short enough to explain line by line.
- **Test mode is enforced.** The server refuses to start with a live Stripe key.
- **One open checkout per buyer.** Starting a new checkout cancels your earlier unpaid one, so pressing Back on Stripe doesn't leave your own keys blocked.
- **Stripe keys live only in `.env`.** Locally the backend reads `.env` in development only; in production the keys go in the Render dashboard.

## How to run it
Put `STRIPE_SECRET_KEY=sk_test_...` in a root `.env` (copy `.env.example`). Then restart your backend on :8080: it's still the old build, and my test run already applied migration 0004 to your dev database. No webhook is needed locally. Pay with card `4242 4242 4242 4242`, any future date, any CVC. `go test ./...` needs `docker compose up -d` running. My smoke test also left one throwaway test account in the local database.

## Before deploying
Production won't start without the Stripe keys. Render would keep the old backend live, but Vercel would deploy the new frontend, and the cart would then break. So please do these first:
1. In Stripe (test mode), go to Developers → Webhooks and add the endpoint `https://marketplace-api-en6w.onrender.com/api/webhooks/stripe` with the events `checkout.session.completed` and `checkout.session.expired`.
2. In the Render dashboard, set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, and check that `SITE_URL` arrived from `render.yaml`.

Once both are done, tell me and I'll push the 5 commits to main, which deploys the frontend and backend.
