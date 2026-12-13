# Session 6: Homepage phase 7 blocks

2026-12-13 19:03 – 19:13 (UTC+2) · Claude Code session `db651bcc-3aa8-4105-8aa6-452997157e6b` · 1 prompts, 34 replies, 88 tool calls

[← all sessions](README.md)

---

### 🧑 User · 19:03

> read claude.md and do phase 7  
> important:  
> - / beocmes the real homepage and does not redirect to /store  
> - GET /api/homepage returns the ordered and enabled blocks from homepage_blocks  
> - each block type = its own backend package + endpoint with its own data source: best sellers, deals, plus one more if cheap such as 'new releases'  
> - front end: registry type -&gt; component, each block fetched independantly with its own skeleton and error state, one failing block must not break the page, unknown types are skipped  
> - nothing hardcoded in the frontend  
> - styled after the design-ref/landing-page.png  
> - go tests for the homepage endpoint (ordering and disabled blocks excluded)  

### 🤖 Claude · 19:03

I'll start by getting oriented in the codebase: existing backend packages, migrations, frontend structure, and the design reference.

<details><summary>🔧 Bash: List tracked files and design references</summary>

```bash
git ls-files | grep -v '^frontend/public' | head -200 && ls design-ref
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
backend/internal/config/dotenv.go
backend/internal/database/database.go
backend/internal/database/migrate.go
backend/internal/httpx/json.go
backend/internal/httpx/middleware.go
backend/internal/orders/cart.go
backend/internal/orders/cart_test.go
backend/internal/orders/handler.go
backend/internal/orders/handler_test.go
backend/internal/orders/lifecycle.go
backend/internal/orders/lifecycle_test.go
backend/internal/orders/model.go
… (89 more lines)
```

</details>

<details><summary>📄 Read design-ref\landing-page.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>🔧 Bash: Show schema, checkout migration and homepage seed data</summary>

```bash
cat backend/migrations/0001_schema.sql backend/migrations/0004_checkout.sql && grep -n -i -A30 "homepage\|banner" backend/migrations/0002_seed.sql | head -80 && wc -l backend/migrations/*.sql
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

… (200 more lines)
```

</details>

Let me read the backend entry point, the catalog package, and the test helpers.

<details><summary>🔧 Bash: Show main, catalog handler/model, JSON helpers, test DB</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && cat cmd/api/main.go internal/catalog/handler.go internal/catalog/model.go internal/httpx/json.go internal/testdb/testdb.go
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
	"marketplace/internal/orders"
	"marketplace/internal/stripe"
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

… (420 more lines)
```

</details>

<details><summary>🔧 Bash: Show catalog repo and an existing handler test</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && cat internal/catalog/repo.go && sed -n 1,80p internal/orders/handler_test.go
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
… (292 more lines)
```

</details>

<details><summary>🔧 Bash: Show test setup, seed header, labels</summary>

```bash
grep -n "TestMain" -A30 internal/orders/*_test.go | head -50; sed -n 1,120p ../backend/migrations/0002_seed.sql | head -60; cat migrations/0003_search.sql; cat internal/catalog/labels.go | head -60
```

**Output**

```
internal/orders/lifecycle_test.go:26:// TestMain runs once around all tests of this package, like a class fixture in xUnit:
internal/orders/lifecycle_test.go-27-// create the database, run every test, drop the database.
internal/orders/lifecycle_test.go:28:func TestMain(m *testing.M) {
internal/orders/lifecycle_test.go-29-	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
internal/orders/lifecycle_test.go-30-	pool, cleanup, err := testdb.Create(ctx)
internal/orders/lifecycle_test.go-31-	cancel()
internal/orders/lifecycle_test.go-32-	testPool, testDBErr = pool, err
internal/orders/lifecycle_test.go-33-
internal/orders/lifecycle_test.go-34-	code := m.Run()
internal/orders/lifecycle_test.go-35-	if cleanup != nil {
internal/orders/lifecycle_test.go-36-		cleanup()
internal/orders/lifecycle_test.go-37-	}
internal/orders/lifecycle_test.go-38-	os.Exit(code)
internal/orders/lifecycle_test.go-39-}
internal/orders/lifecycle_test.go-40-
internal/orders/lifecycle_test.go-41-// testRepo returns a Repo on the test database, or skips the test when there is none.
internal/orders/lifecycle_test.go-42-func testRepo(t *testing.T) *Repo {
internal/orders/lifecycle_test.go-43-	t.Helper()
internal/orders/lifecycle_test.go-44-	if testPool == nil {
internal/orders/lifecycle_test.go-45-		t.Skipf("no test database: %v", testDBErr)
internal/orders/lifecycle_test.go-46-	}
internal/orders/lifecycle_test.go-47-	return NewRepo(testPool)
internal/orders/lifecycle_test.go-48-}
internal/orders/lifecycle_test.go-49-
internal/orders/lifecycle_test.go-50-// fixtureSeq makes every fixture name unique, so tests never share rows.
internal/orders/lifecycle_test.go-51-var fixtureSeq atomic.Int64
internal/orders/lifecycle_test.go-52-
internal/orders/lifecycle_test.go-53-func newUser(t *testing.T) int64 {
internal/orders/lifecycle_test.go-54-	t.Helper()
internal/orders/lifecycle_test.go-55-	var id int64
internal/orders/lifecycle_test.go-56-	email := fmt.Sprintf("buyer%d@test.example", fixtureSeq.Add(1))
internal/orders/lifecycle_test.go-57-	// '!' is not a bcrypt hash, so this account can't sign in; these tests don't need it to.
internal/orders/lifecycle_test.go-58-	err := testPool.QueryRow(context.Background(),
-- 0002: demo data. Deterministic thanks to setseed(), so every fresh database looks the same.
-- All keys are fake random strings. Prices are euro cents.

SELECT setseed(0.42);

-- ---------------------------------------------------------------------------------------------
-- Products (written by hand), plus two helper columns used only by this seed:
… (117 more lines)
```

</details>

Now the frontend: routes, store/product card, API client, and design tokens.

<details><summary>🔧 Bash: Show routes, API client, product card, related products</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && cat src/App.tsx src/api/client.ts src/api/catalog.ts src/features/store/ProductCard.tsx src/features/product/RelatedProducts.tsx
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
import { OrderPage } from "./features/orders/OrderPage";
import { CartPage } from "./features/cart/CartPage";
import { CheckoutSuccessPage } from "./features/checkout/CheckoutSuccessPage";
import { CheckoutCancelPage } from "./features/checkout/CheckoutCancelPage";
import { NotFoundPage } from "./features/NotFoundPage";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/* The block-based homepage arrives in a later phase; until then "/" opens the store. */}
        <Route index element={<Navigate to="/store" replace />} />
        <Route path="store" element={<StorePage />} />
        <Route path="product/:slug" element={<ProductPage />} />
        {/* Open to guests: the cart lives in the browser; checking out asks them to sign in. */}
        <Route path="cart" element={<CartPage />} />

        {/* Signed-in users only: guests are sent to /login?next=<this page>. */}
        <Route element={<RequireAuth />}>
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/:id" element={<OrderPage />} />
          {/* Stripe's payment page sends the buyer back to one of these. */}
          <Route path="checkout/success" element={<CheckoutSuccessPage />} />
          <Route path="checkout/cancel" element={<CheckoutCancelPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Sign-in pages have their own minimal layout, like Eneba's. */}
      <Route element={<AuthLayout />}>
… (267 more lines)
```

</details>

<details><summary>🔧 Bash: Show design tokens, cover, layout, header, links to / and /store</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && cat src/styles/index.css src/components/ProductCover.tsx src/components/layout/Layout.tsx src/components/layout/Header.tsx src/components/Spinner.tsx src/config.ts && grep -rn '"/store"\|to="/"\|"/"' src --include=*.tsx | head -30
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
… (200 more lines)
```

</details>

Let me zoom into the top of the landing design for the hero, section headers and card details.

<details><summary>🔧 Bash: Crop landing design and sample background colors ⚠️ error</summary>

```bash
cd /e/projects/eneba-internship-marketplace && python -c "
from PIL import Image
im=Image.open('design-ref/landing-page.png')
print(im.size)
im.crop((0,0,1323,1150)).save(r'C:/Users/Ignas/AppData/Local/Temp/claude/s/828591966115/scratchpad/top.png')
im.crop((0,1150,1323,1850)).save(r'C:/Users/Ignas/AppData/Local/Temp/claude/s/828591966115/scratchpad/mid.png')
for x,y in [(30,1000),(30,1300),(30,2000),(30,2600),(100,2100),(30,4300),(80,4400)]:
  print((x,y),im.getpixel((x,y)))
"
```

**Output**

```
Exit code 49
Python was not found; run without arguments to install from the Microsoft Store, or disable this shortcut from Settings > Apps > Advanced app settings > App execution aliases.
```

</details>

<details><summary>🔧 Bash: Check for available image tools ⚠️ error</summary>

```bash
ls node_modules | grep -i -E "^sharp|jimp|canvas|pngjs" ; which magick convert py 2>/dev/null
```

**Output**

```
Exit code 1
/c/WINDOWS/system32/convert
/c/Users/Ignas/AppData/Local/Microsoft/WindowsApps/py
```

</details>

<details><summary>🔧 PowerShell: Crop design sections and sample background colors</summary>

```powershell
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Bitmap]::FromFile("e:\projects\eneba-internship-marketplace\design-ref\landing-page.png")
$out = "C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad"
function Save-Crop($x,$y,$w,$h,$name){ $r = New-Object System.Drawing.Rectangle $x,$y,$w,$h; $c=$src.Clone($r,$src.PixelFormat); $c.Save("$out\$name"); $c.Dispose() }
Save-Crop 0 0 1323 600 "top.png"
Save-Crop 0 560 900 560 "cards.png"
Save-Crop 0 1150 1323 700 "mid.png"
foreach($p in @(@(30,1000),@(30,1300),@(30,2000),@(30,2600),@(100,2100),@(30,4300),@(100,2600),@(100,3100),@(30,4500))){ $c=$src.GetPixel($p[0],$p[1]); "{0},{1}: #{2:x2}{3:x2}{4:x2}" -f $p[0],$p[1],$c.R,$c.G,$c.B }
$src.Dispose()
```

**Output**

```
30,1000: #4618ac
30,1300: #311178
30,2000: #4618ac
30,2600: #311178
100,2100: #6033c5
30,4300: #4618ac
100,2600: #311178
100,3100: #6033c5
30,4500: #4618ac
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\top.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\mid.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>💭 Thinking</summary>

I've noted the design specs (alternating bands, bold titles, a five-card row, and an outlined "View all" button). Next I'll check the store's sort options and card grid.

</details>

<details><summary>🔧 Bash: Show list params, sort SQL, helpers, footer, Go notes</summary>

```bash
cd /e/projects/eneba-internship-marketplace && cat backend/internal/catalog/params.go | head -80; grep -n "sortSQL" -A15 backend/internal/catalog/filters.go | head -30; cat frontend/src/lib/hashHue.ts frontend/src/components/layout/Footer.tsx; cat docs/GO_NOTES.md | head -60; wc -l docs/GO_NOTES.md README.md
```

**Output**

```
package catalog

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"
)

const (
	defaultPageSize = 24
	maxPageSize     = 60
	defaultSort     = "popular"
	relevanceSort   = "relevance" // only offered (and the default) when searching
)

// relevanceOption is listed before the other sorts when there is a search query.
var relevanceOption = Option{Value: relevanceSort, Label: "Relevance"}

// sortOptions are the sorts the API accepts, in the order the UI shows them.
var sortOptions = []Option{
	{Value: "popular", Label: "Most popular"},
	{Value: "price_asc", Label: "Price: low to high"},
	{Value: "price_desc", Label: "Price: high to low"},
	{Value: "newest", Label: "Newest"},
	{Value: "name", Label: "Name: A to Z"},
}

// sortSQL maps each sort value to a fixed ORDER BY clause, so user input never reaches the SQL text.
// "relevance" isn't here: its ORDER BY depends on the query (see searchRank in search.go).
// "id" is the final tie-breaker so pagination is stable. Out-of-stock products (NULL price) go last.
var sortSQL = map[string]string{
	"popular":    "units_sold DESC, id",
	"price_asc":  "min_price_cents ASC NULLS LAST, id",
	"price_desc": "min_price_cents DESC NULLS LAST, id",
	"newest":     "release_date DESC NULLS LAST, id",
	"name":       "name, id",
}

// ListParams are the validated query parameters of GET /api/products.
… (127 more lines)
```

</details>

Let me see the rest of the Go notes and the README sections I'll need to update.

<details><summary>🔧 Bash: Show remaining Go notes and README outline</summary>

```bash
sed -n 60,156p docs/GO_NOTES.md; grep -n "^#" README.md; grep -n -i "homepage\|phase\|/store" README.md
```

**Output**

```
| **`defer tx.Rollback(ctx)` + `tx.Commit(ctx)`** | `using var tx = BeginTransaction(); ...; tx.Commit();`: dispose rolls back if commit never happened. | `database/migrate.go` |
| **`for rows.Next() { rows.Scan(&a, &b) }`** | `while (reader.Read()) { a = reader.GetX(0); }`. `&a` passes a pointer so `Scan` can write into it, like `out`. | `repo.go` |
| **Multiple return values** `(T, error)` | `out` params or tuples `(T, Exception?)`. | everywhere |
| **`if v, err := f(); err != nil {}`** | Declares variables scoped to the `if`, like `if (TryX(out var v))`. | `params.go` |
| **Only `for`, no `while`** | `for cond {}` is `while (cond)`, `for {}` is `while (true)`. | `for rows.Next()` in `repo.go` |
| **`for _, name := range names`** | `foreach (var name in names)`. `range` yields `(index, value)`; `_` discards the index. | `database/migrate.go` |
| **`switch s := q.Get("sort"); { case s == "": ... }`** | A `switch` with no value after it is an `if / else if` chain: each `case` is a boolean. The `s := ...;` part declares `s` for the switch only. Cases don't fall through, so no `break`. | `catalog/params.go` |
| **Named return value** `func addSearch(...) (rank string)` | Like naming the return in a doc comment: it documents what the `string` means. We still `return x` explicitly. | `catalog/search.go` |

## Strings and text

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`string` is bytes (UTF-8)**, `len(s)` counts bytes | A C# `string` is UTF-16 chars. In Go, `len("ö") == 2`. | `catalog/search.go` |
| **`utf8.RuneCountInString(s)`** | `s.EnumerateRunes().Count()`: counts characters (runes), not bytes. Used for length limits. | `normalizeQuery` |
| **`utf8.ValidString(s)`** | Checking for invalid UTF-8 bytes. A Go string can hold any bytes; Postgres rejects invalid UTF-8, so we check first and answer 400. | `normalizeQuery` |
| **`strings.Join(strings.Fields(s), " ")`** | `string.Join(" ", s.Split((char[])null, RemoveEmptyEntries))`: trims and collapses whitespace. | `normalizeQuery` |
| **`fmt.Sprintf("%[1]s = %[2]s", a, b)`** | `string.Format("{0} = {1}", a, b)`: `%[n]s` picks argument n, so one argument can be used several times. | `searchRank` |
| **`key, value, ok := strings.Cut(line, "=")`** | `line.Split('=', 2)` with a check that there were two parts. | `config/dotenv.go` |
| **`os.LookupEnv(key)`** vs `os.Getenv(key)` | `Environment.GetEnvironmentVariable(key) is null`: `LookupEnv` tells "not set" apart from "set to empty". | `config/dotenv.go` |

## Pointers and slices

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`byOrder[id] = &orders[i]`**: a pointer to a slice element | A `ref` local to an array element: changing `byOrder[id].Items` changes `orders[i]`. Take such pointers only after the slice stops growing: `append` may move the elements to a new array, leaving old pointers behind. | `orders/repo.go` `attachItems` |

## Concurrency and lifetime

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`context.Context`** as first param | `CancellationToken` (plus deadlines and request-scoped values). Each HTTP request has `r.Context()`, cancelled if the client disconnects. | everywhere |
| **`signal.NotifyContext(ctx, os.Interrupt, SIGTERM)`** | `IHostApplicationLifetime.ApplicationStopping`: a token cancelled on Ctrl+C or shutdown. | `cmd/api/main.go` |
| **`go func() { ... }()`** | `Task.Run(() => ...)`. A goroutine is a very cheap thread. | graceful shutdown in `main.go` |
| **`<-ctx.Done()`** | `await Task.Delay(Infinite, token)`: blocks until the context is cancelled. | `main.go` |
| **`context.WithTimeout(...)` + `defer cancel()`** | `new CancellationTokenSource(TimeSpan)`, disposed at the end. | `healthHandler`, shutdown |
| **`context.WithoutCancel(r.Context())`** | Passing `CancellationToken.None` instead of `HttpContext.RequestAborted` (but keeping the request's values): once keys are reserved, checkout finishes even if the buyer closes the tab. | `orders/handler.go` `checkout` |
| **`sync.WaitGroup`** (`Add`, `Done`, `Wait`) | `await Task.WhenAll(tasks)`: waits until every goroutine has finished. | `TestConcurrentCheckoutForTheLastKey` |
| **Closing a channel as a start signal**: goroutines block on `<-start`, then `close(start)` releases all of them at once | A `ManualResetEventSlim` / `TaskCompletionSource` every task awaits before running, so they really start together. | `orders/lifecycle_test.go` |
| **Loop variables are per-iteration** (Go 1.22+): `for i, buyer := range buyers { go func() { use(i, buyer) }() }` is safe | Like C# 5+'s `foreach`: each closure captures its own copy. (Older Go shared one variable, a classic bug.) | `lifecycle_test.go` |
… (71 more lines)
```

</details>

<details><summary>🔧 Bash: Show README intro, API section and layout section</summary>

```bash
sed -n 1,16p README.md; sed -n 65,100p README.md; sed -n 205,215p README.md
```

**Output**

```
# keyhub

> **Homework assignment for the Eneba Software Engineer Internship. Not affiliated with Eneba.**

**Live: https://eneba-internship-marketplace.vercel.app**

A digital-goods marketplace (game keys, gift cards, DLC, subscriptions) in the style of eneba.com,
built for an internship assignment ([docs/ASSIGNMENT.md](docs/ASSIGNMENT.md)).

- **Backend**: Go (stdlib `net/http`, `pgx`), plain SQL, migrations applied on startup
- **Database**: PostgreSQL 16 with `pg_trgm`
- **Frontend**: Vite + React + TypeScript, React Router, TanStack Query, Tailwind CSS v4

The project plan, scope and conventions are in [CLAUDE.md](CLAUDE.md). Go idioms used here are explained
for C# developers in [docs/GO_NOTES.md](docs/GO_NOTES.md).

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
| `sort`     | `price_asc`        | `popular` (default), `price_asc`, `price_desc`, `newest`, `name`; with `q` also `relevance` (then the default) |
| `page`     | `2`                | 1-based |
| `pageSize` | `24`               | 1–60, default 24 |

… (23 more lines)
```

</details>

<details><summary>💭 Thinking</summary>

I've mapped out the backend and frontend split for the homepage blocks, and I'm checking a few frontend details next.

</details>

<details><summary>🔧 Bash: Show query client setup, title hook, store page head</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && cat src/main.tsx src/lib/useDocumentTitle.ts src/features/NotFoundPage.tsx; grep -rn "page-alt\|bg-panel" src | head; sed -n 1,40p src/features/store/StorePage.tsx; grep -n "release_date\|gift_card" ../backend/migrations/0002_seed.sql | sed -n 1,5p; grep -n "seed_products VALUES" -A80 ../backend/migrations/0002_seed.sql | grep -i "gift_card"  …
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

import { BRAND_NAME } from "../config";

/** Sets the browser tab title to "<title> | keyhub" while the calling page is shown. */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return;
… (71 more lines)
```

</details>

Starting with the backend. First, `catalog` exports the shared card columns and a row collector (and uses it itself), plus the `discount` sort.

<details><summary>🔧 Bash: Find uses of summary helpers outside repo.go</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && grep -rn "summaryColumns\|scanSummary" --include=*.go . | grep -v "^./internal/catalog/repo.go"
```

**Output**

```
(Bash completed with no output)
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- // summaryColumns are selected from the product_listing view in the order scanSummary expects.
- const summaryColumns = `
- 	id, slug, name, platform, region, type, genre, cover_url,
- 	to_char(release_date, 'YYYY-MM-DD'), min_price_cents, min_old_price_cents, offer_count`
- 
- // scanSummary reads one row selected with summaryColumns.
+ // SummaryColumns are selected from the product_listing view in the order scanSummary expects.
+ // Other packages that list products (the homepage blocks) select these too and read the rows with
+ // CollectSummaries, so every product card in the API has the same shape and labels.
+ const SummaryColumns = `
+ 	id, slug, name, platform, region, type, genre, cover_url,
+ 	to_char(release_date, 'YYYY-MM-DD'), min_price_cents, min_old_price_cents, offer_count`
+ 
+ // scanSummary reads one row selected with SummaryColumns.
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- 	s.Type = findOption(productTypes, productType)
- 	return s, nil
- }
- 
+ 	s.Type = findOption(productTypes, productType)
+ 	return s, nil
+ }
+ 
+ // CollectSummaries reads every row of a query that selected SummaryColumns, and closes rows.
+ // It returns an empty slice, not nil, when there are no rows, so the JSON is [] instead of null.
+ func CollectSummaries(rows pgx.Rows) ([]ProductSummary, error) {
+ 	defer rows.Close()
+ 
+ 	products := []ProductSummary{}
+ 	for rows.Next() {
+ 		s, err := scanSummary(rows)
+ 		if err != nil {
+ 			return nil, fmt.Errorf("scan product: %w", err)
+ 		}
+ 		products = append(products, s)
+ 	}
+ 	if err := rows.Err(); err != nil {
+ 		return nil, fmt.Errorf("iterate products: %w", err)
+ 	}
+ 	return products, nil
+ }
+ 
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- 	listSQL := "SELECT " + summaryColumns + " FROM product_listing" + f.where() +
- 		" ORDER BY " + orderBy +
- 		" LIMIT " + limit + " OFFSET " + offset
- 
- 	rows, err := r.db.Query(ctx, listSQL, f.args...)
- 	if err != nil {
- 		return nil, 0, fmt.Errorf("list products: %w", err)
- 	}
- 	defer rows.Close()
- 
- 	products := []ProductSummary{} // empty slice, not nil, so the JSON is [] instead of null
- 	for rows.Next() {
- 		s, err := scanSummary(rows)
- 		if err != nil {
- 			return nil, 0, fmt.Errorf("scan product: %w", err)
- 		}
- 		products = append(products, s)
- 	}
- 	if err := rows.Err(); err != nil {
- 		return nil, 0, fmt.Errorf("iterate products: %w", err)
- 	}
- 
- 	return products, total, nil
+ 	listSQL := "SELECT " + SummaryColumns + " FROM product_listing" + f.where() +
+ 		" ORDER BY " + orderBy +
+ 		" LIMIT " + limit + " OFFSET " + offset
+ 
+ 	rows, err := r.db.Query(ctx, listSQL, f.args...)
+ 	if err != nil {
+ 		return nil, 0, fmt.Errorf("list products: %w", err)
+ 	}
+ 	products, err := CollectSummaries(rows)
+ 	if err != nil {
+ 		return nil, 0, err
+ 	}
+ 	return products, total, nil
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- 		"SELECT "+summaryColumns+" FROM product_listing WHERE slug = $1", slug)
+ 		"SELECT "+SummaryColumns+" FROM product_listing WHERE slug = $1", slug)
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- 	// The inner query computes the score; the outer one selects summaryColumns without the
- 	// "ambiguous column" problem a self-join would have.
- 	rows, err := r.db.Query(ctx, `
- 		SELECT `+summaryColumns+`
+ 	// The inner query computes the score; the outer one selects SummaryColumns without the
+ 	// "ambiguous column" problem a self-join would have.
+ 	rows, err := r.db.Query(ctx, `
+ 		SELECT `+SummaryColumns+`
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- 	if err != nil {
- 		return nil, fmt.Errorf("related products: %w", err)
- 	}
- 	defer rows.Close()
- 
- 	products := []ProductSummary{}
- 	for rows.Next() {
- 		s, err := scanSummary(rows)
- 		if err != nil {
- 			return nil, fmt.Errorf("scan related product: %w", err)
- 		}
- 		products = append(products, s)
- 	}
- 	if err := rows.Err(); err != nil {
- 		return nil, fmt.Errorf("iterate related products: %w", err)
- 	}
- 	return products, nil
- }
+ 	if err != nil {
+ 		return nil, fmt.Errorf("related products: %w", err)
+ 	}
+ 	return CollectSummaries(rows)
+ }
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\params.go</summary>

```diff
- 	{Value: "newest", Label: "Newest"},
- 	{Value: "name", Label: "Name: A to Z"},
- }
+ 	{Value: "newest", Label: "Newest"},
+ 	{Value: "discount", Label: "Biggest discount"},
+ 	{Value: "name", Label: "Name: A to Z"},
+ }
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\params.go</summary>

```diff
- 	"newest":     "release_date DESC NULLS LAST, id",
- 	"name":       "name, id",
+ 	"newest":     "release_date DESC NULLS LAST, id",
+ 	// Discount of the cheapest offer as a fraction; products without a deal have NULL and go last.
+ 	// The deals homepage block links here ("View all") and orders its row the same way.
+ 	"discount": "1 - min_price_cents::numeric / min_old_price_cents DESC NULLS LAST, units_sold DESC, id",
+ 	"name":     "name, id",
```

</details>

Now the shared `blocks` package and the four block packages.

<details><summary>✏️ Write backend\internal\blocks\blocks.go (38 lines)</summary>

```
// Package blocks holds what the homepage's product-row blocks have in common. Each block type lives in its
// own subpackage with its own endpoint and SQL (bestsellers, deals, newreleases, herobanner); the layout
// that lists which blocks the homepage shows, in which order, is in package homepage.
package blocks

import (
	"fmt"
	"net/url"
	"strconv"

	"marketplace/internal/catalog"
)

// ProductRow is the response of every block that shows a row of product cards.
type ProductRow struct {
	Items      []catalog.ProductSummary `json:"items"`
	ViewAllURL string                   `json:"viewAllUrl"` // the store page listing the same kind of products
}

const (
	DefaultLimit = 10
	MaxLimit     = 24
)

// ParseLimit reads ?limit=, the number of products a row shows. The homepage layout passes it from the
// block's config; without it the row gets DefaultLimit products.
func ParseLimit(q url.Values) (int, error) {
	raw := q.Get("limit")
	if raw == "" {
		return DefaultLimit, nil
	}
	limit, err := strconv.Atoi(raw)
	if err != nil || limit < 1 || limit > MaxLimit {
		return 0, fmt.Errorf("limit must be a whole number from 1 to %d", MaxLimit)
	}
	return limit, nil
}
```

</details>

<details><summary>✏️ Write backend\internal\blocks\bestsellers\bestsellers.go (61 lines)</summary>

```
// Package bestsellers is the "Best sellers" homepage block: the in-stock products with the most units sold
// in paid orders.
package bestsellers

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/blocks"
	"marketplace/internal/catalog"
	"marketplace/internal/httpx"
)

// viewAllURL is the store sorted the same way, so "View all" continues the row.
const viewAllURL = "/store?sort=popular"

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/blocks/best-sellers", h.get)
}

// GET /api/blocks/best-sellers?limit=
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	limit, err := blocks.ParseLimit(r.URL.Query())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	items, err := h.bestSellers(r.Context(), limit)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, blocks.ProductRow{Items: items, ViewAllURL: viewAllURL})
}

// bestSellers is this block's data source: units_sold of the product_listing view.
func (h *Handler) bestSellers(ctx context.Context, limit int) ([]catalog.ProductSummary, error) {
	rows, err := h.db.Query(ctx, `
		SELECT `+catalog.SummaryColumns+`
		FROM product_listing
		WHERE min_price_cents IS NOT NULL  -- in stock
		ORDER BY units_sold DESC, id
		LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("best sellers: %w", err)
	}
	return catalog.CollectSummaries(rows)
}
```

</details>

<details><summary>✏️ Write backend\internal\blocks\deals\deals.go (62 lines)</summary>

```
// Package deals is the "Hot deals" homepage block: in-stock products whose cheapest offer is discounted
// (it has an old price), biggest discount first.
package deals

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/blocks"
	"marketplace/internal/catalog"
	"marketplace/internal/httpx"
)

// viewAllURL is the store sorted by discount, which lists these deals first.
const viewAllURL = "/store?sort=discount"

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/blocks/deals", h.get)
}

// GET /api/blocks/deals?limit=
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	limit, err := blocks.ParseLimit(r.URL.Query())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	items, err := h.deals(r.Context(), limit)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, blocks.ProductRow{Items: items, ViewAllURL: viewAllURL})
}

// deals is this block's data source: the cheapest in-stock offer's old price in the product_listing view.
// The discount is a fraction (0.25 = 25% off), so a 5 € saving on a 10 € game beats 6 € off 60 €.
func (h *Handler) deals(ctx context.Context, limit int) ([]catalog.ProductSummary, error) {
	rows, err := h.db.Query(ctx, `
		SELECT `+catalog.SummaryColumns+`
		FROM product_listing
		WHERE min_old_price_cents IS NOT NULL  -- set only when the cheapest in-stock offer is discounted
		ORDER BY 1 - min_price_cents::numeric / min_old_price_cents DESC, units_sold DESC, id
		LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("deals: %w", err)
	}
	return catalog.CollectSummaries(rows)
… (1 more lines)
```

</details>

<details><summary>✏️ Write backend\internal\blocks\newreleases\newreleases.go (63 lines)</summary>

```
// Package newreleases is the "New releases" homepage block: in-stock products that are already out,
// most recently released first.
package newreleases

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/blocks"
	"marketplace/internal/catalog"
	"marketplace/internal/httpx"
)

// viewAllURL is the store sorted by release date.
const viewAllURL = "/store?sort=newest"

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/blocks/new-releases", h.get)
}

// GET /api/blocks/new-releases?limit=
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	limit, err := blocks.ParseLimit(r.URL.Query())
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	items, err := h.newReleases(r.Context(), limit)
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, blocks.ProductRow{Items: items, ViewAllURL: viewAllURL})
}

// newReleases is this block's data source: products.release_date. Gift cards and subscriptions have
// no release date, so they never show up here; pre-orders (a date in the future) don't either.
func (h *Handler) newReleases(ctx context.Context, limit int) ([]catalog.ProductSummary, error) {
	rows, err := h.db.Query(ctx, `
		SELECT `+catalog.SummaryColumns+`
		FROM product_listing
		WHERE min_price_cents IS NOT NULL
		  AND release_date <= current_date
		ORDER BY release_date DESC, id
		LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("new releases: %w", err)
	}
… (2 more lines)
```

</details>

<details><summary>✏️ Write backend\internal\blocks\herobanner\herobanner.go (76 lines)</summary>

```
// Package herobanner is the hero banner homepage block: the promo banners at the top of the page,
// read from the banners table.
package herobanner

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/httpx"
)

// Banner is one promo tile. The first one is shown largest.
type Banner struct {
	ID       int64   `json:"id"`
	Title    string  `json:"title"`
	Subtitle string  `json:"subtitle"`
	CTALabel string  `json:"ctaLabel"` // button text, e.g. "Browse games"
	LinkURL  string  `json:"linkUrl"`  // app path the banner opens, e.g. /store?type=game
	ImageURL *string `json:"imageUrl"` // nil = the frontend draws a gradient
}

type response struct {
	Items []Banner `json:"items"`
}

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/blocks/hero-banner", h.get)
}

// GET /api/blocks/hero-banner
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	banners, err := h.activeBanners(r.Context())
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response{Items: banners})
}

// activeBanners is this block's data source: the active rows of the banners table, in display order.
func (h *Handler) activeBanners(ctx context.Context) ([]Banner, error) {
	rows, err := h.db.Query(ctx, `
		SELECT id, title, subtitle, cta_label, link_url, image_url
		FROM banners
		WHERE active
		ORDER BY position, id`)
	if err != nil {
		return nil, fmt.Errorf("list banners: %w", err)
	}
… (15 more lines)
```

</details>

Now the `homepage` package (layout endpoint) and its tests.

<details><summary>✏️ Write backend\internal\homepage\homepage.go (80 lines)</summary>

```
// Package homepage serves the homepage layout: which blocks the page shows and in what order, read from
// the homepage_blocks table. It returns no block content: each block type has its own package and
// endpoint (see internal/blocks), which the frontend calls separately, so one slow or failing block
// never holds up the others.
package homepage

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/httpx"
)

// Block is one entry of the layout.
type Block struct {
	ID    int64  `json:"id"`
	Type  string `json:"type"`  // e.g. hero_banner, best_sellers; the frontend skips types it doesn't know
	Title string `json:"title"` // section heading; may be empty (the hero banner has none)
	// Config holds per-type settings as stored, e.g. {"limit": 10}. It is passed through as raw JSON
	// because its shape depends on the type, and only that type's frontend component reads it.
	Config json.RawMessage `json:"config"`
}

type response struct {
	Blocks []Block `json:"blocks"`
}

type Handler struct {
	db *pgxpool.Pool
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/homepage", h.get)
}

// GET /api/homepage
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	blocks, err := h.enabledBlocks(r.Context())
	if err != nil {
		httpx.InternalError(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, response{Blocks: blocks})
}

// enabledBlocks returns the enabled blocks in display order. Blocks with the same position keep the
// order they were added in (id), so the result never changes between requests.
func (h *Handler) enabledBlocks(ctx context.Context) ([]Block, error) {
	rows, err := h.db.Query(ctx, `
		SELECT id, type, title, config
		FROM homepage_blocks
		WHERE enabled
… (19 more lines)
```

</details>

<details><summary>✏️ Write backend\internal\homepage\homepage_test.go (191 lines)</summary>

```
package homepage

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/testdb"
)

var (
	testPool  *pgxpool.Pool
	testDBErr error
)

// TestMain creates one throwaway database for the package and drops it after all tests ran.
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

// blockRow is a homepage_blocks row to insert.
type blockRow struct {
	position int
	typ      string
	title    string
	config   string
	enabled  bool
}

// setBlocks replaces the whole homepage layout (including the seeded one) with rows, inserted in the
// given order, and returns their ids in that order. Skips the test when there is no database.
func setBlocks(t *testing.T, rows []blockRow) []int64 {
	t.Helper()
	if testPool == nil {
		t.Skipf("no test database: %v", testDBErr)
	}
	ctx := context.Background()

	if _, err := testPool.Exec(ctx, `DELETE FROM homepage_blocks`); err != nil {
		t.Fatal(err)
	}
	ids := make([]int64, len(rows))
	for i, row := range rows {
		err := testPool.QueryRow(ctx, `
			INSERT INTO homepage_blocks (position, type, title, config, enabled)
… (130 more lines)
```

</details>

<details><summary>🔧 Bash: Check Go version in module and toolchain</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && head -3 go.mod && go version
```

**Output**

```
module marketplace

go 1.27.4
go version go1.27.4 windows/amd64
```

</details>

The standard library's `slices.Equal` replaces my hand-written helper:

<details><summary>🔧 Bash: Replace custom equal helper with slices.Equal</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend/internal/homepage && cat > /tmp/fix.txt <<'EOF'
EOF
perl -0pi -e 's/func equal\(a, b \[\]string\) bool \{.*?\n\}\n\n//s; s/!equal\(/!slices.Equal(/g; s/"os"\n/"os"\n\t"slices"\n/' homepage_test.go && grep -n "equal\|slices" homepage_test.go
```

**Output**

```
9:	"slices"
114:	if !slices.Equal(got, want) {
144:	if !slices.Equal(got, want) {
```

</details>

Now a test for the block endpoints themselves (limit parsing, plus each block's SQL against the seeded test database):

<details><summary>✏️ Write backend\internal\blocks\blocks_test.go (212 lines)</summary>

```
// The tests are in package blocks_test (an external test package), so they can import the block
// subpackages, which themselves import package blocks.
package blocks_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/blocks"
	"marketplace/internal/blocks/bestsellers"
	"marketplace/internal/blocks/deals"
	"marketplace/internal/blocks/herobanner"
	"marketplace/internal/blocks/newreleases"
	"marketplace/internal/testdb"
)

var (
	testPool  *pgxpool.Pool
	testDBErr error
)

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

func TestParseLimit(t *testing.T) {
	tests := []struct {
		query   string
		want    int
		wantErr bool
	}{
		{query: "", want: blocks.DefaultLimit},
		{query: "limit=5", want: 5},
		{query: "limit=1", want: 1},
		{query: "limit=24", want: blocks.MaxLimit},
		{query: "limit=0", wantErr: true},
		{query: "limit=25", wantErr: true},
		{query: "limit=-3", wantErr: true},
		{query: "limit=ten", wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.query, func(t *testing.T) {
			q, _ := url.ParseQuery(tt.query)
… (151 more lines)
```

</details>

Now the migration and wiring in `main.go`.

<details><summary>✏️ Write backend\migrations\0005_homepage.sql (9 lines)</summary>

```
-- 0005: homepage layout. Adds the "New releases" block (its data comes from products.release_date,
-- see internal/blocks/newreleases) after the blocks seeded in 0002.
--
-- The layout is data: reorder blocks by changing position, hide one with enabled = false, all without
-- a deploy. Each block's config is read by that block type only; product rows take {"limit": n}.

INSERT INTO homepage_blocks (position, type, title, config) VALUES
(4, 'new_releases', 'New releases', '{"limit": 10}');
```

</details>

<details><summary>✏️ Edit backend\cmd\api\main.go</summary>

```diff
- 	catalog.NewHandler(catalog.NewRepo(pool)).Register(mux)
- 
+ 	catalog.NewHandler(catalog.NewRepo(pool)).Register(mux)
+ 
+ 	// Homepage: the layout (which blocks, in which order) and one endpoint per block type.
+ 	homepage.NewHandler(pool).Register(mux)
+ 	herobanner.NewHandler(pool).Register(mux)
+ 	bestsellers.NewHandler(pool).Register(mux)
+ 	deals.NewHandler(pool).Register(mux)
+ 	newreleases.NewHandler(pool).Register(mux)
+ 
```

</details>

<details><summary>✏️ Edit backend\cmd\api\main.go</summary>

```diff
- 	"marketplace/internal/auth"
- 	"marketplace/internal/catalog"
- 	"marketplace/internal/config"
- 	"marketplace/internal/database"
- 	"marketplace/internal/httpx"
+ 	"marketplace/internal/auth"
+ 	"marketplace/internal/blocks/bestsellers"
+ 	"marketplace/internal/blocks/deals"
+ 	"marketplace/internal/blocks/herobanner"
+ 	"marketplace/internal/blocks/newreleases"
+ 	"marketplace/internal/catalog"
+ 	"marketplace/internal/config"
+ 	"marketplace/internal/database"
+ 	"marketplace/internal/homepage"
+ 	"marketplace/internal/httpx"
```

</details>

<details><summary>🔧 Bash: Check DB is up, format, vet, run all Go tests</summary>

```bash
cd /e/projects/eneba-internship-marketplace && docker compose ps --format '{{.Name}} {{.Status}}' ; cd backend && gofmt -l . ; go vet ./... && go test ./... 2>&1 | tail -20
```

**Output**

```
eneba-internship-marketplace-db-1 Up 2 hours (healthy)
?   	marketplace/cmd/api	[no test files]
ok  	marketplace/internal/auth	(cached)
ok  	marketplace/internal/blocks	1.290s
?   	marketplace/internal/blocks/bestsellers	[no test files]
?   	marketplace/internal/blocks/deals	[no test files]
?   	marketplace/internal/blocks/herobanner	[no test files]
?   	marketplace/internal/blocks/newreleases	[no test files]
ok  	marketplace/internal/catalog	0.625s
?   	marketplace/internal/config	[no test files]
?   	marketplace/internal/database	[no test files]
ok  	marketplace/internal/homepage	1.295s
?   	marketplace/internal/httpx	[no test files]
ok  	marketplace/internal/orders	2.597s
ok  	marketplace/internal/stripe	0.949s
?   	marketplace/internal/testdb	[no test files]
?   	marketplace/migrations	[no test files]
```

</details>

All green. Making sure the DB tests actually ran rather than skipped:

<details><summary>🔧 Bash: Run homepage and blocks tests verbosely</summary>

```bash
go test -count=1 -v ./internal/homepage ./internal/blocks 2>&1 | grep -E "^(=== RUN|--- |ok|FAIL)" | grep -v "=== RUN" | head -40
```

**Output**

```
--- PASS: TestHomepageOrdersBlocksByPosition (0.01s)
--- PASS: TestHomepageBreaksPositionTiesByID (0.01s)
--- PASS: TestHomepageExcludesDisabledBlocks (0.01s)
--- PASS: TestHomepageReturnsBlockFields (0.00s)
--- PASS: TestHomepageWithNoEnabledBlocks (0.00s)
ok  	marketplace/internal/homepage	0.958s
--- PASS: TestParseLimit (0.00s)
--- PASS: TestProductRowBlocks (0.03s)
--- PASS: TestDealsAreDiscountedBiggestFirst (0.01s)
--- PASS: TestNewReleasesAreNewestFirst (0.00s)
--- PASS: TestHeroBannerListsActiveBannersInOrder (0.01s)
ok  	marketplace/internal/blocks	0.943s
```

</details>

All 10 new tests pass against a real database. Committing the backend step.

<details><summary>🔧 Bash: Commit backend homepage work</summary>

```bash
cd /e/projects/eneba-internship-marketplace && git add backend && git status --short && git commit -q -F - <<'EOF'
feat(backend): homepage layout endpoint and per-block endpoints

- GET /api/homepage returns the enabled homepage_blocks in position order (ties by id)
- one package + endpoint per block type, each with its own SQL: hero-banner (banners),
  best-sellers (units sold), deals (discounted cheapest offer), new-releases (release date)
- catalog exports SummaryColumns + CollectSummaries so every product card has one shape
- store gets a "discount" sort, the target of the deals block's "View all"
- migration 0005 adds the New releases block
- tests: homepage ordering, tie-breaks, disabled blocks; block limits, sort rules, banners

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git log --oneline -1
```

**Output**

```
warning: in the working copy of 'backend/cmd/api/main.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/catalog/params.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/catalog/repo.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/blocks/bestsellers/bestsellers.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/blocks/blocks.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/blocks/blocks_test.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/blocks/deals/deals.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/blocks/herobanner/herobanner.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/blocks/newreleases/newreleases.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/homepage/homepage.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/homepage/homepage_test.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/migrations/0005_homepage.sql', LF will be replaced by CRLF the next time Git touches it
M  backend/cmd/api/main.go
A  backend/internal/blocks/bestsellers/bestsellers.go
A  backend/internal/blocks/blocks.go
A  backend/internal/blocks/blocks_test.go
A  backend/internal/blocks/deals/deals.go
A  backend/internal/blocks/herobanner/herobanner.go
A  backend/internal/blocks/newreleases/newreleases.go
M  backend/internal/catalog/params.go
M  backend/internal/catalog/repo.go
A  backend/internal/homepage/homepage.go
A  backend/internal/homepage/homepage_test.go
A  backend/migrations/0005_homepage.sql
c526417 feat(backend): homepage layout endpoint and per-block endpoints
```

</details>

Backend committed. Now the frontend. Checking how the store handles sort values (so `?sort=discount` works there) and the cart's `AddToCart` for reuse ideas:

<details><summary>🔧 Bash: Show store param handling for sort</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && cat src/features/store/useStoreParams.ts | head -60; grep -n "sortOptions\|sort" src/features/store/StorePage.tsx | head
```

**Output**

```
import { useSearchParams } from "react-router";

// URL search params are the source of truth for the store: filters, sort and page survive
// a refresh, can be shared as a link, and work with the browser's back button.
// The param names are the same as the API's, so the URL can be forwarded to /api/products as-is.
const API_PARAMS = ["q", "platform", "region", "type", "minPrice", "maxPrice", "sort", "page"];
// The search text counts as a filter: "Clear all" removes it too.
const FILTER_PARAMS = ["q", "platform", "region", "type", "minPrice", "maxPrice"];

export type ListParam = "platform" | "region" | "type";

export function useStoreParams() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Only forward params the API knows about.
  const apiParams = new URLSearchParams();
  for (const key of API_PARAMS) {
    const value = searchParams.get(key);
    if (value) apiParams.set(key, value);
  }

  /**
   * Applies changes to the URL. null or "" removes a param.
   * Any filter or sort change jumps back to page 1, otherwise you could land on an empty page.
   */
  function update(changes: Record<string, string | null>) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      if (!("page" in changes)) next.delete("page");
      return next;
    });
  }

  /** Multi-value filters are stored comma-separated: ?platform=steam,xbox */
  function selected(key: ListParam): string[] {
    return searchParams.get(key)?.split(",").filter(Boolean) ?? [];
… (22 more lines)
```

</details>

Good, sort is fully server-driven. Writing the API module:

<details><summary>✏️ Write frontend\src\api\homepage.ts (64 lines)</summary>

```
// Types and calls for the homepage: the layout endpoint and one endpoint per block type.
// Shapes mirror backend/internal/homepage and backend/internal/blocks.
import { apiGet } from "./client";
import type { ProductSummary } from "./catalog";

export type HomepageBlock = {
  id: number;
  type: string; // e.g. "hero_banner"; types the frontend doesn't know are skipped
  title: string; // section heading, may be empty
  config: Record<string, unknown>; // per-type settings as stored, e.g. {"limit": 10}
};

export type HomepageResponse = {
  blocks: HomepageBlock[]; // enabled blocks, in display order
};

export type Banner = {
  id: number;
  title: string;
  subtitle: string;
  ctaLabel: string;
  linkUrl: string; // app path, e.g. /store?type=game
  imageUrl: string | null; // null = draw a gradient
};

export type HeroBannerResponse = {
  items: Banner[]; // display order; the first one is featured
};

export type ProductRowResponse = {
  items: ProductSummary[];
  viewAllUrl: string; // store page listing the same kind of products
};

/** GET /api/homepage — which blocks to show, in order. Block content comes from the block endpoints below. */
export function fetchHomepage(signal?: AbortSignal) {
  return apiGet<HomepageResponse>("/homepage", signal);
}

/** GET /api/blocks/hero-banner */
export function fetchHeroBanners(signal?: AbortSignal) {
  return apiGet<HeroBannerResponse>("/blocks/hero-banner", signal);
}

/** `limit` comes from the block's config; without it the backend picks its default. */
function rowPath(path: string, limit: number | undefined) {
  return limit === undefined ? path : `${path}?${new URLSearchParams({ limit: String(limit) })}`;
}

/** GET /api/blocks/best-sellers?limit= */
export function fetchBestSellers(limit: number | undefined, signal?: AbortSignal) {
  return apiGet<ProductRowResponse>(rowPath("/blocks/best-sellers", limit), signal);
}

/** GET /api/blocks/deals?limit= */
export function fetchDeals(limit: number | undefined, signal?: AbortSignal) {
  return apiGet<ProductRowResponse>(rowPath("/blocks/deals", limit), signal);
}

/** GET /api/blocks/new-releases?limit= */
… (3 more lines)
```

</details>

Now the layout: the homepage needs full-width bands, so the content container moves into a nested layout route that every other page uses.

<details><summary>✏️ Write frontend\src\components\layout\Layout.tsx (38 lines)</summary>

```
import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";

import { Header } from "./Header";
import { Footer } from "./Footer";

/**
 * Page shell shared by every route: header, page content, footer. The content area is full width, so the
 * homepage can draw edge-to-edge section bands; every other page sits inside <PageContainer />.
 */
export function Layout() {
  // Opening another page (e.g. a related product at the bottom of a product page) starts at the top.
  // Only the path counts: changing store filters or the page number in the query string keeps the scroll.
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex w-full flex-1 flex-col">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

/** The centered, max-width content column of ordinary pages (store, product, cart, orders, ...). */
export function PageContainer() {
  return (
    <div className="mx-auto w-full max-w-page flex-1 px-4 py-6">
      <Outlet />
    </div>
  );
}
```

</details>

<details><summary>✏️ Edit frontend\src\App.tsx</summary>

```diff
-       <Route element={<Layout />}>
-         {/* The block-based homepage arrives in a later phase; until then "/" opens the store. */}
-         <Route index element={<Navigate to="/store" replace />} />
-         <Route path="store" element={<StorePage />} />
-         <Route path="product/:slug" element={<ProductPage />} />
-         {/* Open to guests: the cart lives in the browser; checking out asks them to sign in. */}
-         <Route path="cart" element={<CartPage />} />
- 
-         {/* Signed-in users only: guests are sent to /login?next=<this page>. */}
-         <Route element={<RequireAuth />}>
-           <Route path="orders" element={<OrdersPage />} />
-           <Route path="orders/:id" element={<OrderPage />} />
-           {/* Stripe's payment page sends the buyer back to one of these. */}
-           <Route path="checkout/success" element={<CheckoutSuccessPage />} />
-           <Route path="checkout/cancel" element={<CheckoutCancelPage />} />
-         </Route>
- 
-         <Route path="*" element={<NotFoundPage />} />
-       </Route>
+       <Route element={<Layout />}>
+         {/* Full width: the homepage draws its own edge-to-edge section bands. */}
+         <Route index element={<HomePage />} />
+ 
+         <Route element={<PageContainer />}>
+           <Route path="store" element={<StorePage />} />
+           <Route path="product/:slug" element={<ProductPage />} />
+           {/* Open to guests: the cart lives in the browser; checking out asks them to sign in. */}
+           <Route path="cart" element={<CartPage />} />
+ 
+           {/* Signed-in users only: guests are sent to /login?next=<this page>. */}
+           <Route element={<RequireAuth />}>
+             <Route path="orders" element={<OrdersPage />} />
+             <Route path="orders/:id" element={<OrderPage />} />
+             {/* Stripe's payment page sends the buyer back to one of these. */}
+             <Route path="checkout/success" element={<CheckoutSuccessPage />} />
+             <Route path="checkout/cancel" element={<CheckoutCancelPage />} />
+           </Route>
+ 
+           <Route path="*" element={<NotFoundPage />} />
+         </Route>
+       </Route>
```

</details>

<details><summary>✏️ Edit frontend\src\App.tsx</summary>

```diff
- import { Navigate, Route, Routes } from "react-router";
- 
- import { Layout } from "./components/layout/Layout";
- import { StorePage } from "./features/store/StorePage";
+ import { Route, Routes } from "react-router";
+ 
+ import { Layout, PageContainer } from "./components/layout/Layout";
+ import { HomePage } from "./features/home/HomePage";
+ import { StorePage } from "./features/store/StorePage";
```

</details>

Now a small error boundary so a block that crashes while rendering can't take the page down with it:

<details><summary>✏️ Write frontend\src\components\ErrorBoundary.tsx (29 lines)</summary>

```
import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Shown instead of the children after they crash. Default: nothing. */
  fallback?: ReactNode;
};

/**
 * Catches errors thrown while rendering its children, so one broken part of a page (e.g. a homepage
 * block that gets data it doesn't expect) disappears instead of blanking the whole page.
 * React only offers this as a class component.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("A page section failed to render", error, info.componentStack);
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
```

</details>

<details><summary>✏️ Write frontend\src\features\home\BlockSection.tsx (57 lines)</summary>

```
import { useId, type ReactNode } from "react";

type Props = {
  /** Section heading from the homepage layout. Empty = no heading (the hero banner has none). */
  title: string;
  /** Names the section for screen readers when there is no visible title. */
  fallbackLabel: string;
  children: ReactNode;
};

/**
 * One full-width homepage band. Like Eneba, every second band is darker: `even:` counts the sections
 * actually on the page, so skipped or empty blocks never break the alternation.
 */
export function BlockSection({ title, fallbackLabel, children }: Props) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      aria-label={title ? undefined : fallbackLabel}
      className="even:bg-page-alt"
    >
      <div className="mx-auto max-w-page px-4 py-10">
        {title && (
          <h2 id={headingId} className="mb-6 text-2xl font-extrabold sm:text-3xl">
            {title}
          </h2>
        )}
        {children}
      </div>
    </section>
  );
}

/** A block whose content failed to load. The rest of the page keeps working. */
export function BlockError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 bg-card/50 px-4 py-10 text-center">
      <p className="font-semibold">This section couldn't be loaded.</p>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover"
      >
        Try again
      </button>
    </div>
  );
}

/** Reads the {"limit": n} setting of a product-row block's config; anything else means "backend default". */
export function configLimit(config: Record<string, unknown>): number | undefined {
  const limit = config.limit;
  return typeof limit === "number" && Number.isInteger(limit) && limit > 0 ? limit : undefined;
}
```

</details>

<details><summary>✏️ Write frontend\src\features\home\ProductCarousel.tsx (90 lines)</summary>

```
import { useCallback, useEffect, useRef, useState } from "react";

import type { ProductSummary } from "../../api/catalog";
import { ProductCard, ProductCardSkeleton } from "../store/ProductCard";

// One row of cards: 2 visible on phones up to 5 on wide screens (like Eneba), the rest scroll sideways.
// Each column width is (100% - the gaps between visible cards) / visible cards; gap-4 = 1rem.
const rowClass =
  "grid grid-flow-col gap-4 auto-cols-[calc((100%-1rem)/2)] sm:auto-cols-[calc((100%-2rem)/3)] " +
  "lg:auto-cols-[calc((100%-3rem)/4)] xl:auto-cols-[calc((100%-4rem)/5)]";

/** A horizontally scrolling row of product cards, with arrow buttons on wider screens. */
export function ProductCarousel({ products }: { products: ProductSummary[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  const [canScroll, setCanScroll] = useState({ back: false, forward: false });

  // Arrows only appear when there is something to scroll to, so they are never dead buttons.
  const updateArrows = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    setCanScroll({
      back: list.scrollLeft > 1,
      forward: list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    updateArrows();
    // Resizing the window changes how many cards fit.
    const observer = new ResizeObserver(updateArrows);
    observer.observe(list);
    return () => observer.disconnect();
  }, [updateArrows, products]);

  function scrollByPage(direction: 1 | -1) {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="relative">
      <ul
        ref={listRef}
        onScroll={updateArrows}
        className={`${rowClass} scrollbar-none snap-x snap-mandatory overflow-x-auto`}
      >
        {products.map((product) => (
          <li key={product.id} className="flex snap-start">
            <ProductCard product={product} />
          </li>
        ))}
      </ul>

      {canScroll.back && <ArrowButton direction="back" onClick={() => scrollByPage(-1)} />}
      {canScroll.forward && <ArrowButton direction="forward" onClick={() => scrollByPage(1)} />}
    </div>
  );
}
… (29 more lines)
```

</details>

<details><summary>✏️ Edit frontend\src\styles\index.css</summary>

```diff
- @layer base {
+ /* Hides the scrollbar of a sideways-scrolling row (homepage carousels); it still scrolls by swipe,
+    trackpad, keyboard focus and the row's arrow buttons. */
+ @utility scrollbar-none {
+   scrollbar-width: none;
+   &::-webkit-scrollbar {
+     display: none;
+   }
+ }
+ 
+ @layer base {
```

</details>

<details><summary>✏️ Write frontend\src\features\home\blocks\ProductRowBlock.tsx (67 lines)</summary>

```
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import {
  fetchBestSellers,
  fetchDeals,
  fetchNewReleases,
  type ProductRowResponse,
} from "../../../api/homepage";
import { BlockError, BlockSection, configLimit } from "../BlockSection";
import { ProductCarousel, ProductCarouselSkeleton } from "../ProductCarousel";
import type { BlockProps } from "../blockRegistry";

type FetchRow = (limit: number | undefined, signal: AbortSignal) => Promise<ProductRowResponse>;

/**
 * A titled row of product cards with a "View all" link, for every block type whose endpoint answers
 * {items, viewAllUrl}. Each block loads on its own: its own skeleton, its own error state and retry.
 */
function ProductRowBlock({ block, fetchRow }: BlockProps & { fetchRow: FetchRow }) {
  const limit = configLimit(block.config);
  const query = useQuery({
    queryKey: ["homepage", block.type, limit],
    queryFn: ({ signal }) => fetchRow(limit, signal),
  });

  // Nothing to show (e.g. no deals right now): leave the section out instead of an empty band.
  if (query.isSuccess && query.data.items.length === 0) return null;

  return (
    <BlockSection title={block.title} fallbackLabel="Products">
      {query.isPending ? (
        <ProductCarouselSkeleton count={Math.min(limit ?? 5, 5)} />
      ) : query.isError ? (
        <BlockError onRetry={() => query.refetch()} />
      ) : (
        <>
          <ProductCarousel products={query.data.items} />
          <div className="mt-8 flex justify-center">
            <Link
              to={query.data.viewAllUrl}
              className="min-w-48 rounded-button border border-text px-6 py-2 text-center text-sm font-bold hover:bg-text hover:text-card"
            >
              View all
              {block.title && <span className="sr-only"> {block.title}</span>}
            </Link>
          </div>
        </>
      )}
    </BlockSection>
  );
}

// One component per block type, each with its own endpoint (backend/internal/blocks/<type>).

export function BestSellersBlock({ block }: BlockProps) {
  return <ProductRowBlock block={block} fetchRow={fetchBestSellers} />;
}

export function DealsBlock({ block }: BlockProps) {
… (6 more lines)
```

</details>

Now the hero banner block:

<details><summary>✏️ Write frontend\src\features\home\blocks\HeroBannerBlock.tsx (120 lines)</summary>

```
import { useQuery } from "@tanstack/react-query";
import type { CSSProperties } from "react";
import { Link } from "react-router";

import { fetchHeroBanners, type Banner } from "../../../api/homepage";
import { hashToHue } from "../../../lib/hashHue";
import { BlockError, BlockSection } from "../BlockSection";
import type { BlockProps } from "../blockRegistry";

/** The promo banners at the top of the homepage: the first one large, the others stacked beside it. */
export function HeroBannerBlock({ block }: BlockProps) {
  const query = useQuery({
    queryKey: ["homepage", block.type],
    queryFn: ({ signal }) => fetchHeroBanners(signal),
  });

  if (query.isSuccess && query.data.items.length === 0) return null;

  return (
    <BlockSection title={block.title} fallbackLabel="Featured">
      {query.isPending ? (
        <HeroSkeleton />
      ) : query.isError ? (
        <BlockError onRetry={() => query.refetch()} />
      ) : (
        <HeroGrid banners={query.data.items} />
      )}
    </BlockSection>
  );
}

function HeroGrid({ banners }: { banners: Banner[] }) {
  const [featured, ...others] = banners;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <BannerTile banner={featured} featured className={others.length > 0 ? "lg:col-span-2" : "lg:col-span-3"} />
      {others.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          {others.map((banner) => (
            <BannerTile key={banner.id} banner={banner} />
          ))}
        </div>
      )}
    </div>
  );
}

type TileProps = {
  banner: Banner;
  featured?: boolean;
  className?: string;
};

function BannerTile({ banner, featured = false, className = "" }: TileProps) {
  return (
    <Link
      to={banner.linkUrl}
      className={`group relative isolate flex flex-col justify-end overflow-hidden p-6 ${
        featured ? "min-h-72 lg:min-h-96 lg:p-10" : "min-h-44"
… (59 more lines)
```

</details>

<details><summary>✏️ Write frontend\src\features\home\blockRegistry.ts (28 lines)</summary>

```
import type { ComponentType } from "react";

import type { HomepageBlock } from "../../api/homepage";
import { HeroBannerBlock } from "./blocks/HeroBannerBlock";
import { BestSellersBlock, DealsBlock, NewReleasesBlock } from "./blocks/ProductRowBlock";

/** Every block component gets its entry from GET /api/homepage and loads its own content. */
export type BlockProps = {
  block: HomepageBlock;
};

/**
 * Block type (homepage_blocks.type) → the component that renders it. Adding a block type = a backend
 * package + endpoint, a component, and one line here. A Map rather than an object literal, so a type such
 * as "constructor" can't accidentally match something inherited from Object.prototype.
 */
const blockComponents = new Map<string, ComponentType<BlockProps>>([
  ["hero_banner", HeroBannerBlock],
  ["best_sellers", BestSellersBlock],
  ["deals", DealsBlock],
  ["new_releases", NewReleasesBlock],
]);

/** The component for a block type, or undefined for types this frontend doesn't know (they are skipped). */
export function blockComponentFor(type: string): ComponentType<BlockProps> | undefined {
  return blockComponents.get(type);
}
```

</details>

<details><summary>✏️ Write frontend\src\features\home\HomePage.tsx (91 lines)</summary>

```
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { fetchHomepage } from "../../api/homepage";
import { ErrorBoundary } from "../../components/ErrorBoundary";
import { BRAND_NAME } from "../../config";
import { blockComponentFor } from "./blockRegistry";
import { HeroSkeleton } from "./blocks/HeroBannerBlock";
import { ProductCarouselSkeleton } from "./ProductCarousel";

/**
 * The homepage is assembled from blocks. GET /api/homepage says which blocks to show and in which order;
 * each block then fetches its own content. Nothing about the layout or the content lives in this file.
 */
export function HomePage() {
  const query = useQuery({
    queryKey: ["homepage"],
    queryFn: ({ signal }) => fetchHomepage(signal),
  });

  return (
    <>
      <h1 className="sr-only">{BRAND_NAME}</h1>
      {query.isPending ? (
        <HomeSkeleton />
      ) : query.isError ? (
        <HomeMessage text="The homepage couldn't be loaded.">
          <button
            type="button"
            onClick={() => query.refetch()}
            className="rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover"
          >
            Try again
          </button>
        </HomeMessage>
      ) : query.data.blocks.length === 0 ? (
        <HomeMessage text="Nothing to show here yet.">
          <StoreLink />
        </HomeMessage>
      ) : (
        // The blocks are direct children of this div, which is what their alternating `even:` bands count.
        <div>
          {query.data.blocks.map((block) => {
            const Block = blockComponentFor(block.type);
            if (!Block) return null; // a type this frontend doesn't know yet
            return (
              // A block that crashes while rendering disappears on its own; the others stay.
              <ErrorBoundary key={block.id}>
                <Block block={block} />
              </ErrorBoundary>
            );
          })}
        </div>
      )}
    </>
  );
}

function HomeSkeleton() {
  return (
… (30 more lines)
```

</details>

Fixing a missing `ReactNode` import, then type-checking and linting:

<details><summary>🔧 Bash: Fix import, then type-check and lint frontend</summary>

```bash
perl -0pi -e 's/import \{ useQuery \} from "\@tanstack\/react-query";\n/import { useQuery } from "\@tanstack\/react-query";\nimport type { ReactNode } from "react";\n/; s/children: React\.ReactNode/children: ReactNode/; s/          <StoreLink \/>\n/          <Link to="\/store" className="font-semibold text-accent hover:underline">\n            Browse the store\n          <\/Link>\n/; s/\nfunction  …
```

**Output**

```
      <p className="text-lg font-semibold">{text}</p>
      {children}
    </div>
  );
}
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "typecheck": "tsc",
    "preview": "vite preview"
  },
  "dependencies": {
    "@fontsource/metropolis": "^5.3.1",
    "@tanstack/react-query": "^5.108.7",
```

</details>

Type-check is clean (there's no lint script). Now let me run it for real. Checking whether the dev servers are already up:

<details><summary>🔧 Bash: Check whether API and Vite dev servers are running</summary>

```bash
curl -s -m 3 localhost:8080/api/health; echo; curl -s -m 3 -o /dev/null -w "%{http_code}" localhost:5173/; echo
```

**Output**

```
{"status":"ok"}

200
```

</details>

An API is already running on :8080, but it's the old build (started outside this session, so I'll leave it alone). I'll run the new build on :8081 and check vite's proxy config:

<details><summary>🔧 Bash: Show vite proxy config and backend port config</summary>

```bash
cd /e/projects/eneba-internship-marketplace && cat frontend/vite.config.ts; grep -n "PORT\|Getenv\|lookup" backend/internal/config/config.go | head
```

**Output**

```
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Same-origin API in dev: the browser calls /api/*, Vite forwards it to the Go server.
    // In production, vercel.json rewrites do the same job.
    proxy: {
      "/api": "http://localhost:8080",
    },
  },
});
48:	if os.Getenv("APP_ENV") != "production" {
53:		Env:                 os.Getenv("APP_ENV"),
54:		DatabaseURL:         os.Getenv("DATABASE_URL"),
55:		Port:                os.Getenv("PORT"), // Render sets PORT itself
56:		JWTSecret:           os.Getenv("JWT_SECRET"),
57:		SiteURL:             strings.TrimRight(os.Getenv("SITE_URL"), "/"),
58:		StripeSecretKey:     os.Getenv("STRIPE_SECRET_KEY"),
59:		StripeWebhookSecret: os.Getenv("STRIPE_WEBHOOK_SECRET"),
```

</details>

The proxy target is fixed at :8080, so I'll start the new API on :8081 plus a second Vite on :5174 using a throwaway config (deleted afterwards).

<details><summary>🔧 Bash: Run the new API build on port 8081</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && PORT=8081 go run ./cmd/api
```

**Output**

```
Command running in background with ID: bxijh80k1. Output is being written to: C:\Users\Ignas\AppData\Local\Temp\claude\acc282fa642be223\db651bcc-3aa8-4105-8aa6-452997157e6b\tasks\bxijh80k1.output. You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a se …
Session cwd remains e:\projects\eneba-internship-marketplace; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary>🔧 Bash: Run a second Vite dev server proxying to port 8081</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && sed -e 's#port: 5173#port: 5174, strictPort: true#' -e 's#localhost:8080#localhost:8081#' vite.config.ts > vite.tmp-8081.config.ts && npx vite --config vite.tmp-8081.config.ts
```

**Output**

```
Command running in background with ID: b20jt52tj. Output is being written to: C:\Users\Ignas\AppData\Local\Temp\claude\acc282fa642be223\db651bcc-3aa8-4105-8aa6-452997157e6b\tasks\b20jt52tj.output. You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a se …
Session cwd remains e:\projects\eneba-internship-marketplace; directory changes made by the backgrounded command do not apply to subsequent commands.
```

</details>

<details><summary>🔧 ToolSearch</summary>

```json
{
  "query": "select:Monitor"
}
```

**Output**

```
[tool_reference]
```

</details>

<details><summary>🔧 Bash: Wait for servers, then query homepage and block endpoints</summary>

```bash
for i in $(seq 1 120); do curl -s -m 2 localhost:8081/api/health | grep -q ok && curl -s -m 2 -o /dev/null localhost:5174/ && break; sleep 1; done; curl -s localhost:5174/api/homepage; echo; curl -s "localhost:5174/api/blocks/deals?limit=3" | head -c 700; echo; curl -s localhost:5174/api/blocks/hero-banner | head -c 300; echo; curl -s "localhost:5174/api/blocks/new-releases?limit=3" | grep -o '"na …
```

**Output**

```
{"blocks":[{"id":1,"type":"hero_banner","title":"","config":{}},{"id":2,"type":"best_sellers","title":"Best sellers","config":{"limit":10}},{"id":3,"type":"deals","title":"Hot deals","config":{"limit":10}},{"id":4,"type":"new_releases","title":"New releases","config":{"limit":10}}]}

{"items":[{"id":28,"slug":"helldivers-2","name":"Helldivers 2","platform":{"value":"steam","label":"Steam"},"region":{"value":"global","label":"Global"},"type":{"value":"game","label":"Games"},"genre":"Shooter","coverUrl":null,"releaseDate":"2024-02-08","minPriceCents":2239,"minOldPriceCents":4799,"offerCount":4},{"id":57,"slug":"the-sims-4-deluxe-party-edition","name":"The Sims 4 Deluxe Party Edi …
{"items":[{"id":1,"title":"Top games, lower prices","subtitle":"Compare offers from verified sellers and get your key instantly.","ctaLabel":"Browse games","linkUrl":"/store?type=game","imageUrl":null},{"id":2,"title":"Gift cards for every platform","subtitle":"Steam, PlayStation, Xbox and Nintendo 
"name":"Anno 117: Pax Romana"
"releaseDate":"2025-11-13"
"name":"Battlefield 6"
"releaseDate":"2025-10-10"
"name":"EA SPORTS FC 26"
"releaseDate":"2025-09-26"
```

</details>

_⏱ Background task finished: Background command "Run a second Vite dev server proxying to port 8081" failed with exit code 1_

The API side works end to end (homepage layout, deals biggest-first, new releases newest-first). But the Vite process exited, so let me see why:

<details><summary>🔧 Bash: Show Vite failure output</summary>

```bash
cat "C:/Users/Ignas/AppData/Local/Temp/claude/acc282fa642be223/db651bcc-3aa8-4105-8aa6-452997157e6b/tasks/b20jt52tj.output" | tail -15; curl -s -m 2 -o /dev/null -w "%{http_code}\n" localhost:5174/
```

**Output**

```
[31merror when starting dev server:
  Error: Port 5174 is already in use
      at httpServerStart (file:///E:/projects/eneba-internship-marketplace/frontend/node_modules/vite/dist/node/chunks/node.js:14693:10)
      at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
      at async startServer (file:///E:/projects/eneba-internship-marketplace/frontend/node_modules/vite/dist/node/chunks/node.js:26151:30)
      at async Object.listen (file:///E:/projects/eneba-internship-marketplace/frontend/node_modules/vite/dist/node/chunks/node.js:25926:4)
      at async CAC.<anonymous> (file:///E:/projects/eneba-internship-marketplace/frontend/node_modules/vite/dist/node/cli.js:979:3)[39m

[exited with code 1]
200
```

</details>

Port 5174 is taken by some other process (not mine), and my curls happened to go through it. I'll use a different port and verify what I hit:

<details><summary>🔧 Bash: Check old API and switch temp Vite port to 5188</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && curl -s -m 2 -o /dev/null -w "8080 /api/homepage: %{http_code}\n" localhost:8080/api/homepage; sed -i 's#port: 5174#port: 5188#' vite.tmp-8081.config.ts && grep -n "port\|8081" vite.tmp-8081.config.ts
```

**Output**

```
8080 /api/homepage: 404
1:import { defineConfig } from "vite";
2:import react from "@vitejs/plugin-react";
3:import tailwindcss from "@tailwindcss/vite";
5:export default defineConfig({
8:    port: 5188, strictPort: true,
12:      "/api": "http://localhost:8081",
```

</details>

<details><summary>🔧 Bash: Run temp Vite dev server on port 5188 proxying to 8081</summary>

```bash
npx vite --config vite.tmp-8081.config.ts
```

**Output**

```
Command running in background with ID: byf22nw1q. Output is being written to: C:\Users\Ignas\AppData\Local\Temp\claude\acc282fa642be223\db651bcc-3aa8-4105-8aa6-452997157e6b\tasks\byf22nw1q.output. You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a se …
```

</details>

For a visual check I'll use headless Edge to screenshot the page:

<details><summary>🔧 Bash: Screenshot homepage at desktop and mobile sizes with headless Edge</summary>

```bash
for i in $(seq 1 60); do curl -s -m 2 localhost:5188/api/homepage | grep -q blocks && break; sleep 1; done
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; ls "$EDGE" >/dev/null && OUT='C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad'
"$EDGE" --headless=new --disable-gpu --hide-scrollbars --window-size=1323,2400 --virtual-time-budget=15000 --screenshot="$OUT\\home-desktop.png" http://localhost:5188/ 2>&1 | tail -2
"$EDGE" --headless=new --disable-gpu --hide-scrollbars --window-size=400,2200 --virtual-time-budget=15000 --screenshot="$OUT\\home-mobile.png" http://localhost:5188/ 2>&1 | tail -2; ls "$OUT"
```

**Output**

```
[34912:4632:1213/191112.777:ERROR:chrome\browser\task_manager\providers\fallback_task_provider.cc:126] Every renderer should have at least one task provided by a primary task provider. If a "Renderer" fallback task is shown, it is a bug. If you have repro steps, please file a new bug and tag it as a dependency of crbug.com/40528867.
966621 bytes written to file C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\home-desktop.png
[33544:34900:1213/191114.895:ERROR:chrome\browser\task_manager\providers\fallback_task_provider.cc:126] Every renderer should have at least one task provided by a primary task provider. If a "Renderer" fallback task is shown, it is a bug. If you have repro steps, please file a new bug and tag it as a dependency of crbug.com/40528867.
309285 bytes written to file C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\home-mobile.png
cards.png
home-desktop.png
home-mobile.png
mid.png
top.png
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\home-desktop.png</summary>

**Output**

```
[image]
```

</details>

Desktop matches the reference closely: alternating full-width bands, 5 cards per row, centred outlined "View all", and an arrow appears only when the row can scroll. Now mobile:

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\home-mobile.png</summary>

**Output**

```
[image]
```

</details>

Mobile looks clipped on the right. That could be a real overflow, or headless Edge's minimum window width (~500px) being cropped to 400. Testing at 520px to tell them apart:

<details><summary>🔧 Bash: Screenshot homepage at 520px width</summary>

```bash
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; OUT='C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad'
"$EDGE" --headless=new --disable-gpu --hide-scrollbars --window-size=520,1300 --virtual-time-budget=15000 --screenshot="$OUT\\home-520.png" http://localhost:5188/ 2>/dev/null | tail -1
```

**Output**

```
(Bash completed with no output)
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\home-520.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>💭 Thinking</summary>

The 400px clipping was just headless Edge's minimum window width, since everything fits at 520px. Next I'm temporarily breaking the deals block in the dev DB and adding an unknown block type to confirm the rest of the page still renders, then I'll restore the rows.

</details>

<details><summary>🔧 Bash: Break deals block and add unknown type, screenshot, then restore</summary>

```bash
cd /e/projects/eneba-internship-marketplace && docker compose exec -T db psql -U marketplace -d marketplace -c "UPDATE homepage_blocks SET config='{\"limit\": 999}' WHERE type='deals'; INSERT INTO homepage_blocks (position,type,title) VALUES (2,'mystery_block','Should not appear');" && curl -s localhost:5188/api/homepage; echo
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; OUT='C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad'
"$EDGE" --headless=new --disable-gpu --hide-scrollbars --window-size=1323,2000 --virtual-time-budget=20000 --screenshot="$OUT\\home-failing.png" http://localhost:5188/ 2>/dev/null | tail -1
docker compose exec -T db psql -U marketplace -d marketplace -c "UPDATE homepage_blocks SET config='{\"limit\": 10}' WHERE type='deals'; DELETE FROM homepage_blocks WHERE type='mystery_block';" && curl -s localhost:5188/api/homepage
```

**Output**

```
UPDATE 1
INSERT 0 1
{"blocks":[{"id":1,"type":"hero_banner","title":"","config":{}},{"id":2,"type":"best_sellers","title":"Best sellers","config":{"limit":10}},{"id":5,"type":"mystery_block","title":"Should not appear","config":{}},{"id":3,"type":"deals","title":"Hot deals","config":{"limit":999}},{"id":4,"type":"new_releases","title":"New releases","config":{"limit":10}}]}

UPDATE 1
DELETE 1
{"blocks":[{"id":1,"type":"hero_banner","title":"","config":{}},{"id":2,"type":"best_sellers","title":"Best sellers","config":{"limit":10}},{"id":3,"type":"deals","title":"Hot deals","config":{"limit":10}},{"id":4,"type":"new_releases","title":"New releases","config":{"limit":10}}]}
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\home-failing.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>💭 Thinking</summary>

The deals block failed on its own and the unknown block was skipped, with the other blocks and the restored dev DB rows unaffected. Next I'll check the new discount sort and that the other pages still sit in their container.

</details>

<details><summary>🔧 Bash: Check discount sort and screenshot store page</summary>

```bash
curl -s "localhost:5188/api/products?sort=discount&pageSize=4" | grep -o '"slug":"[^"]*"\|"minPriceCents":[0-9]*,"minOldPriceCents":[0-9a-z]*' | paste - - ; curl -s "localhost:5188/api/products?sort=bogus" ; echo
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; OUT='C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad'
"$EDGE" --headless=new --disable-gpu --hide-scrollbars --window-size=1323,700 --virtual-time-budget=15000 --screenshot="$OUT\\store.png" "http://localhost:5188/store?sort=discount" 2>/dev/null | tail -1
```

**Output**

```
"slug":"helldivers-2"	"minPriceCents":2239,"minOldPriceCents":4799
"slug":"the-sims-4-deluxe-party-edition"	"minPriceCents":2019,"minOldPriceCents":4099
"slug":"playstation-store-gift-card-50-eur"	"minPriceCents":5069,"minOldPriceCents":9799
"slug":"cyberpunk-2077"	"minPriceCents":2459,"minOldPriceCents":4599
{"error":"unknown sort \"bogus\""}
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\828591966115\scratchpad\store.png</summary>

**Output**

```
[image]
```

</details>

The store renders in its container as before. "View all" on Hot deals lands on the same ordering as the row. Stopping my two servers and removing the temporary Vite config:

<details><summary>🔧 ToolSearch</summary>

```json
{
  "query": "select:TaskStop"
}
```

**Output**

```
[tool_reference]
```

</details>

<details><summary>🔧 TaskStop</summary>

```json
{
  "task_id": "byf22nw1q"
}
```

**Output**

```
{"message":"Successfully stopped task: byf22nw1q (npx vite --config vite.tmp-8081.config.ts)","task_id":"byf22nw1q","task_type":"local_bash","command":"npx vite --config vite.tmp-8081.config.ts"}
```

</details>

<details><summary>🔧 TaskStop</summary>

```json
{
  "task_id": "bxijh80k1"
}
```

**Output**

```
{"message":"Successfully stopped task: bxijh80k1 (cd /e/projects/eneba-internship-marketplace/backend && PORT=8081 go run ./cmd/api)","task_id":"bxijh80k1","task_type":"local_bash","command":"cd /e/projects/eneba-internship-marketplace/backend && PORT=8081 go run ./cmd/api"}
```

</details>

<details><summary>🔧 Bash: Delete temp config, confirm my servers stopped, show status</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && rm vite.tmp-8081.config.ts; curl -s -m 2 localhost:8081/api/health || echo "8081 down"; curl -s -m 2 -o /dev/null localhost:5188 || echo "5188 down"; git -C .. status --short
```

**Output**

```
8081 down
 M frontend/src/App.tsx
 M frontend/src/components/layout/Layout.tsx
 M frontend/src/styles/index.css
?? frontend/src/api/homepage.ts
?? frontend/src/components/ErrorBoundary.tsx
?? frontend/src/features/home/
```

</details>

Port 8081 is down, but 5188 may still be answering, since `npx` can leave its child running. Checking:

<details><summary>🔧 PowerShell: Find the process listening on port 5188</summary>

```powershell
Get-NetTCPConnection -LocalPort 5188 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)"; "$($p.ProcessId) $($p.CommandLine)" }
```

**Output**

```
27792 "node"   "E:\projects\eneba-internship-marketplace\frontend\node_modules\.bin\\..\vite\bin\vite.js" --config vite.tmp-8081.config.ts
```

</details>

That's my temp Vite (identified by its temp config), left behind by `npx`. Stopping it by PID:

<details><summary>🔧 PowerShell: Stop my leftover temp Vite process</summary>

```powershell
Stop-Process -Id 27792 -Confirm:$false; Start-Sleep -Milliseconds 500; if (Get-NetTCPConnection -LocalPort 5188 -State Listen -ErrorAction SilentlyContinue) { "still listening" } else { "5188 down" }
```

**Output**

```
5188 down
```

</details>

Everything I started is stopped. Committing the frontend:

<details><summary>🔧 Bash: Commit frontend homepage work</summary>

```bash
cd /e/projects/eneba-internship-marketplace && git add frontend && git commit -q -F - <<'EOF'
feat(frontend): block-based homepage at /

- / is the real homepage (no more redirect to /store); layout from GET /api/homepage
- block registry (type -> component, a Map so unknown types are skipped safely)
- each block fetches its own endpoint, with its own skeleton, error state + retry, and an
  error boundary, so one failing block never breaks the page
- hero banner grid and product-row carousels with "View all" links from the API
- full-width alternating bands like the Eneba landing page; other pages move into a
  PageContainer layout route

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git log --oneline -1
```

**Output**

```
warning: in the working copy of 'frontend/src/App.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/components/layout/Layout.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/styles/index.css', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/api/homepage.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/components/ErrorBoundary.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/home/BlockSection.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/home/HomePage.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/home/ProductCarousel.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/home/blockRegistry.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/home/blocks/HeroBannerBlock.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/home/blocks/ProductRowBlock.tsx', LF will be replaced by CRLF the next time Git touches it
e068e86 feat(frontend): block-based homepage at /
```

</details>

Now the docs: README (API + homepage section), CLAUDE.md (phase 7 done), and GO_NOTES (new idioms: external test package, range over int, `slices.Equal`, jsonb → `json.RawMessage`).

<details><summary>🔧 Bash: Show README auth and cart sections</summary>

```bash
sed -n 99,140p README.md
```

**Output**

```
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
… (2 more lines)
```

</details>

<details><summary>🔧 Bash: Add homepage section and discount sort to README</summary>

```bash
cat > /tmp/home_section.md <<'EOF'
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

EOF
perl -0pi -e 'BEGIN{local $/; open F, "/tmp/home_section.md"; $s = <F>; close F} s/### Auth\n/$s### Auth\n/' README.md
perl -0pi -e 's/\| `sort`     \| `price_asc`        \| `popular` \(default\), `price_asc`, `price_desc`, `newest`, `name`;/| `sort`     | `price_asc`        | `popular` (default), `price_asc`, `price_desc`, `newest`, `discount`, `name`;/' README.md
grep -n "discount\`, \`name\|### Homepage" README.md
```

**Output**

```
85:| `sort`     | `price_asc`        | `popular` (default), `price_asc`, `price_desc`, `newest`, `discount`, `name`; with `q` also `relevance` (then the default) |
99:### Homepage
```

</details>

Now CLAUDE.md and GO_NOTES:

<details><summary>✏️ Edit CLAUDE.md</summary>

```diff
- 7. **Homepage blocks**: `/api/homepage` + per-block packages/endpoints, frontend block registry.
+ 7. **Homepage blocks** ✅ (done 2026-12-13): `/` is the homepage. `GET /api/homepage` (`internal/homepage`) returns
+    the enabled `homepage_blocks` by position; block packages under `internal/blocks/` (herobanner, bestsellers,
+    deals, newreleases; migration `0005` adds new releases) each own an endpoint + SQL; store sort `discount` backs
+    the deals "View all". Frontend `features/home`: `blockRegistry.ts`, per-block query/skeleton/error/ErrorBoundary,
+    full-width alternating bands, product carousels. Non-home pages render inside the `PageContainer` layout route.
```

</details>

<details><summary>✏️ Edit CLAUDE.md</summary>

```diff
- - **Homepage**: `GET /api/homepage` returns the ordered, enabled blocks from `homepage_blocks`. Each block type has
-   its own backend package + endpoint (`/api/blocks/hero-banner`, `/api/blocks/best-sellers`, `/api/blocks/deals`, …).
-   The frontend has a registry type → component, fetches each block independently with its own skeleton and error
-   state, and skips unknown types.
+ - **Homepage**: `GET /api/homepage` returns the ordered, enabled blocks from `homepage_blocks` (`{id, type, title,
+   config}`, config passed through as raw JSON). Each block type has its own backend package under
+   `internal/blocks/<type>` + endpoint (`/api/blocks/hero-banner`, `/best-sellers`, `/deals`, `/new-releases`);
+   product rows answer `blocks.ProductRow` `{items, viewAllUrl}`, take `?limit=` from the block config, and select
+   `catalog.SummaryColumns` read with `catalog.CollectSummaries`. The frontend has a registry type → component
+   (`features/home/blockRegistry.ts`), fetches each block independently with its own skeleton, error state and
+   `ErrorBoundary`, skips unknown types, and hides blocks with no items.
```

</details>

<details><summary>✏️ Edit docs\GO_NOTES.md</summary>

```diff
- | **`t.Run(name, func)` for steps of one scenario** |
+ | **External test package** `package blocks_test` in `internal/blocks` | A separate test assembly without `InternalsVisibleTo`: it sees only exported names, and it may import packages that import `blocks` (the block subpackages), which the `blocks` package itself can't do without an import cycle. | `blocks/blocks_test.go` |
+ | **`slices.Equal(got, want)`** | `got.SequenceEqual(want)`: same length and same elements in the same order. | `homepage/homepage_test.go` |
+ | **`for range 3 { ... }`** (Go 1.22+) | `for (var i = 0; i < 3; i++)` when `i` isn't needed: `range` over an integer counts 0..n-1. | `TestHomepageBreaksPositionTiesByID` |
+ | **`t.Run(name, func)` for steps of one scenario** |
```

</details>

<details><summary>✏️ Edit docs\GO_NOTES.md</summary>

```diff
- | **`make_interval(secs => $4)`** with a `float64` argument |
+ | **Scanning `jsonb` into `json.RawMessage`** | Reading a `jsonb` column as a `JsonElement` you pass on untouched: the homepage returns each block's `config` as stored, because only that block type knows its shape. | `homepage/homepage.go` |
+ | **Exported SQL fragment + row collector** `catalog.SummaryColumns`, `catalog.CollectSummaries(rows)` | A shared Dapper column list + mapper: other packages write their own `WHERE`/`ORDER BY` but read product cards the one way. | `blocks/bestsellers/bestsellers.go` |
+ | **`make_interval(secs => $4)`** with a `float64` argument |
```

</details>

<details><summary>🔧 Bash: Commit documentation updates</summary>

```bash
git add README.md CLAUDE.md docs/GO_NOTES.md && git commit -q -F - <<'EOF'
docs: document homepage blocks, new Go idioms, mark phase 7 done

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git status --short; git log --oneline -4
```

**Output**

```
warning: in the working copy of 'CLAUDE.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'README.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'docs/GO_NOTES.md', LF will be replaced by CRLF the next time Git touches it
ed993d6 docs: document homepage blocks, new Go idioms, mark phase 7 done
e068e86 feat(frontend): block-based homepage at /
c526417 feat(backend): homepage layout endpoint and per-block endpoints
01028bc docs: document checkout and payments, new Go idioms, mark phase 6 done
```

</details>

Phase 7 is done: `/` is now the real homepage, built from blocks. It's in three commits on `main` and **not pushed yet**; pushing will auto-deploy both apps.

All Go tests pass, including 10 new ones that run against a real throwaway database. The frontend type-checks. I also ran it locally and took screenshots at desktop and phone widths. Your API on :8080 is an older build, so I left it running and used my own servers on other ports. **Restart it** to get the new routes and migration.

**Backend**
- `GET /api/homepage` returns the enabled rows of `homepage_blocks`, in `position` order. Blocks with the same position are ordered by `id`, so the answer never changes between requests. It returns only the layout (`id`, `type`, `title`, `config`), not the content.
- Each block type has its own package and endpoint with its own query:

  | Block | Endpoint | Source |
  |---|---|---|
  | Hero banner | `/api/blocks/hero-banner` | active rows of `banners` |
  | Best sellers | `/api/blocks/best-sellers?limit=` | units sold |
  | Hot deals | `/api/blocks/deals?limit=` | discounted cheapest offer, biggest % off first |
  | New releases | `/api/blocks/new-releases?limit=` | release date ≤ today, newest first |

- Migration `0005` adds the New releases block.
- Product rows send their own "View all" link (a store URL with the same ordering). For deals I added a **"Biggest discount" sort** to the store, so that link opens a page in the same order instead of a generic one. That's a small addition beyond what you listed.
- `catalog` now exports the card columns and a row reader, so every product card in the API has the same shape.
- **Tests** (`internal/homepage`): ordering by position, ties broken by id, disabled blocks left out, fields and config passed through, and an empty layout giving `[]`. There are also block tests for limits, the deals and new-releases ordering rules, and banners.

**Frontend**
- `blockRegistry.ts` maps each block type to a component. Unknown types are skipped.
- Each block fetches its own endpoint and has its own skeleton, its own "Try again" error state, and its own error boundary, so a crash while drawing it also stays contained. A block with nothing to show leaves its section out.
- The styling follows `landing-page.png`: full-width bands alternating light and dark, big section titles, 5 cards per row that scroll sideways with arrow buttons, and a centred outlined "View all". The hero has one large banner with the others stacked beside it.
- The other pages now sit inside a nested layout route that adds the old content width, so they look the same as before.

**Failure check:** I temporarily broke the deals block in the dev database and added an unknown block type, then restored both. Only the deals section showed its error and retry. The unknown type didn't appear, and the rest of the page loaded normally.

The README (API table and a homepage section), `CLAUDE.md` (phase 7 marked done) and `GO_NOTES.md` (new Go idioms) are updated.

**To run:** restart your Go API, then open http://localhost:5173/.
