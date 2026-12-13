# Session 3: CLAUDE.md phase 4 plan

2026-12-13 17:50 – 17:57 (UTC+2) · Claude Code session `5d81a482-487d-4b5e-b614-f99320a17233` · 1 prompts, 22 replies, 70 tool calls

[← all sessions](README.md)

---

### 🧑 User · 17:50

> read claude.md and do phase 4  

### 🤖 Claude · 17:50

I'll start by getting oriented in the codebase.

<details><summary>🔧 Bash: List tracked files and read assignment</summary>

```bash
git ls-files | grep -v '^frontend/public' && cat docs/ASSIGNMENT.md | head -80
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
backend/internal/catalog/filters.go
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
frontend/package-lock.json
frontend/package.json
frontend/src/App.tsx
frontend/src/api/catalog.ts
frontend/src/api/client.ts
frontend/src/components/ProductCover.tsx
frontend/src/components/layout/Footer.tsx
frontend/src/components/layout/Header.tsx
frontend/src/components/layout/Layout.tsx
… (92 more lines)
```

</details>

<details><summary>🔧 Bash: Read user memory and list design refs</summary>

```bash
cat "C:/Users/Ignas/.claude/projects/e--projects-eneba-internship-marketplace/memory/user-background.md"; ls design-ref 2>/dev/null
```

**Output**

```
---
name: user-background
description: "User is new to Go but experienced in C# (and some Java); explain Go via C# analogies"
metadata:
  node_type: memory
  type: user
  originSessionId: 922444f0-8bb4-482b-b919-5d64aba89283
  modified: 2026-12-13T14:36:57.622Z
---

The user has a lot of C# experience and some Java, and has never used Go. This project (Eneba internship marketplace) uses a Go backend + PostgreSQL + React/TS frontend.

**How to apply:** When writing or explaining Go, map idioms to C# equivalents (interfaces are implicit, errors as values vs exceptions, goroutines vs Tasks, structs vs classes, no DI container by default). The assignment requires the user to be able to explain all code, so keep Go code idiomatic but readable and explain non-obvious patterns. See [[project-assignment]].
added-to-cart-modal.png
adding-to-cart-modal-loader.png
cart-page.png
checking-out-loading-screen.png
empty-cart-dropbox.png
header-cart-dropbox-loggedin.png
header-cart-dropbox-loggedout.png
header-user-dropbox.png
hovering-product-card.png
landing-page.png
logging-in-loading-screen.png
login-page.png
product-category-page.png
product-page.png
register-page.png
search-box.png
search-result-page.png
```

</details>

<details><summary>🔧 Bash: Read catalog backend model, handler, repo</summary>

```bash
cat backend/internal/catalog/model.go backend/internal/catalog/handler.go backend/internal/catalog/repo.go
```

**Output**

```
// Package catalog serves the product catalog: the store listing (filters, sort, pagination, search),
// the header search suggestions, and single product pages with their seller offers.
package catalog

// Option is a machine value plus the human label the UI shows, e.g. {"steam", "Steam"}.
type Option struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// FacetValue is one filter checkbox: an option and how many products match it.
type FacetValue struct {
	Value string `json:"value"`
	Label string `json:"label"`
	Count int    `json:"count"`
}

// Facets holds the filter options for the store sidebar, with counts for the current filters.
type Facets struct {
	Platform []FacetValue `json:"platform"`
	Region   []FacetValue `json:"region"`
	Type     []FacetValue `json:"type"`
}

// ProductSummary is a product as shown on a store card.
// Pointer fields are nullable: nil becomes null in JSON.
type ProductSummary struct {
	ID               int64   `json:"id"`
	Slug             string  `json:"slug"`
	Name             string  `json:"name"`
	Platform         Option  `json:"platform"`
	Region           Option  `json:"region"`
	Type             Option  `json:"type"`
	Genre            *string `json:"genre"`
	CoverURL         *string `json:"coverUrl"`
	ReleaseDate      *string `json:"releaseDate"`      // YYYY-MM-DD
	MinPriceCents    *int64  `json:"minPriceCents"`    // cheapest offer with stock; nil = out of stock
	MinOldPriceCents *int64  `json:"minOldPriceCents"` // that offer's old price, if it's a deal
	OfferCount       int     `json:"offerCount"`       // offers that have stock
}
… (339 more lines)
```

</details>

<details><summary>🔧 Bash: Read schema and seed migrations</summary>

```bash
cat backend/migrations/0001_schema.sql && head -c 6000 backend/migrations/0002_seed.sql && wc -l backend/migrations/*.sql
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

… (170 more lines)
```

</details>

<details><summary>🔧 Bash: Read frontend product page, API, app, styles</summary>

```bash
cat frontend/src/features/product/ProductPage.tsx frontend/src/api/catalog.ts frontend/src/api/client.ts frontend/src/App.tsx frontend/src/styles/index.css
```

**Output**

```
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";

import { fetchProduct } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { ProductCover } from "../../components/ProductCover";
import { discountPercent, formatPrice } from "../../lib/money";
import { NotFoundPage } from "../NotFoundPage";

/**
 * Basic product page: details + seller offers. The full design and the buying flow come
 * in later phases; for now it exists so store cards don't link to a dead page.
 */
export function ProductPage() {
  const { slug = "" } = useParams();
  const query = useQuery({
    queryKey: ["product", slug],
    queryFn: ({ signal }) => fetchProduct(slug, signal),
  });

  if (query.isPending) {
    return <div className="h-96 animate-pulse rounded-card bg-card" />;
  }
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundPage />;
    return <p className="rounded-card bg-card p-8 text-center">Couldn't load product: {query.error.message}</p>;
  }

  const product = query.data;

  return (
    <div>
      <Link to="/store" className="text-sm font-semibold text-text-muted hover:text-text">
        ← Back to store
      </Link>

      <div className="mt-4 grid gap-8 md:grid-cols-[280px_1fr]">
        <ProductCover product={product} className="rounded-card" />

        <div>
… (256 more lines)
```

</details>

Let me look at the product page design reference and the rest of the frontend pieces.

<details><summary>📄 Read design-ref\product-page.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>🔧 Bash: Read shared components, labels, header</summary>

```bash
cat frontend/src/components/ProductCover.tsx frontend/src/features/store/ProductCard.tsx frontend/src/lib/money.ts frontend/src/components/layout/Header.tsx frontend/src/features/NotFoundPage.tsx backend/internal/catalog/labels.go
```

**Output**

```
import type { ProductSummary } from "../api/catalog";

type Props = {
  product: Pick<ProductSummary, "name" | "slug" | "coverUrl" | "platform">;
  className?: string;
  /** Draw the product name on generated covers. Turn off for small thumbnails, where it can't be read. */
  showName?: boolean;
};

/**
 * Product cover image. Seed products have no artwork (coverUrl is null), so we draw a
 * deterministic gradient from the slug with the product name on it instead.
 */
export function ProductCover({ product, className = "", showName = true }: Props) {
  if (product.coverUrl) {
    return (
      <img
        src={product.coverUrl}
        alt=""
        loading="lazy"
        className={`aspect-[3/4] w-full object-cover ${className}`}
      />
    );
  }

  const hue = hashToHue(product.slug);
  return (
    <div
      className={`flex aspect-[3/4] w-full items-start p-3 ${className}`}
      style={{
        background: `linear-gradient(150deg, hsl(${hue} 70% 45%), hsl(${(hue + 60) % 360} 65% 22%))`,
      }}
      aria-hidden="true"
    >
      {showName && (
        <span className="line-clamp-3 text-lg leading-tight font-extrabold text-text uppercase drop-shadow">
          {product.name}
        </span>
      )}
    </div>
… (221 more lines)
```

</details>

<details><summary>🔧 Bash: Read rest of seed and search migration</summary>

```bash
sed -n 60,228p backend/migrations/0002_seed.sql; cat backend/migrations/0003_search.sql; grep -rn "document.title\|useTitle" frontend/src | head
```

**Output**

```
('Assassin''s Creed Shadows',                    'ubisoft_connect', 'europe',        'game', 'Action',     '2025-03-20', 5999, 6),
('Far Cry 6',                                    'ubisoft_connect', 'global',        'game', 'Shooter',    '2021-10-07', 1999, 3),
('Anno 117: Pax Romana',                         'ubisoft_connect', 'europe',        'game', 'Strategy',   '2025-11-13', 5999, 4),
('Prince of Persia: The Lost Crown',             'ubisoft_connect', 'global',        'game', 'Platformer', '2024-01-18', 2999, 3),
-- DLC
('Cyberpunk 2077: Phantom Liberty',              'steam',           'global',        'dlc',  'RPG',        '2023-09-26', 2999, 5),
('Elden Ring: Shadow of the Erdtree',            'steam',           'global',        'dlc',  'RPG',        '2024-06-21', 3999, 6),
('Baldur''s Gate 3 Digital Deluxe Upgrade',      'steam',           'global',        'dlc',  'RPG',        '2023-08-03', 1499, 2),
('Hogwarts Legacy: Dark Arts Pack',              'steam',           'global',        'dlc',  'Adventure',  '2023-02-10',  799, 2),
('Forza Horizon 5 Premium Add-Ons Bundle',       'xbox',            'global',        'dlc',  'Racing',     '2021-11-09', 3499, 2),
('The Sims 4 Cottage Living',                    'ea_app',          'global',        'dlc',  'Simulation', '2021-07-22', 3999, 3),
('Mario Kart 8 Deluxe Booster Course Pass',      'nintendo',        'europe',        'dlc',  'Racing',     '2022-03-18', 2499, 4),
('Assassin''s Creed Shadows: Claws of Awaji',    'ubisoft_connect', 'global',        'dlc',  'Action',     '2025-09-16', 2499, 2),
-- gift cards
('Steam Gift Card 20 EUR',                       'steam',           'europe',        'gift_card', NULL, NULL, 2000, 9),
('Steam Gift Card 50 EUR',                       'steam',           'europe',        'gift_card', NULL, NULL, 5000, 6),
('Steam Gift Card 20 USD',                       'steam',           'north_america', 'gift_card', NULL, NULL, 1850, 4),
('Xbox Gift Card 25 EUR',                        'xbox',            'europe',        'gift_card', NULL, NULL, 2500, 5),
('PlayStation Store Gift Card 50 EUR',           'playstation',     'europe',        'gift_card', NULL, NULL, 5000, 6),
('PlayStation Store Gift Card 25 USD',           'playstation',     'north_america', 'gift_card', NULL, NULL, 2300, 3),
('Nintendo eShop Card 25 EUR',                   'nintendo',        'europe',        'gift_card', NULL, NULL, 2500, 4),
('Nintendo eShop Card 50 USD',                   'nintendo',        'north_america', 'gift_card', NULL, NULL, 4600, 2),
-- subscriptions
('Xbox Game Pass Ultimate 1 Month',              'xbox',            'global',        'subscription', NULL, NULL, 1999, 9),
('Xbox Game Pass Ultimate 3 Months',             'xbox',            'europe',        'subscription', NULL, NULL, 5499, 6),
('PlayStation Plus Essential 12 Months',         'playstation',     'europe',        'subscription', NULL, NULL, 7199, 5),
('Nintendo Switch Online 12 Months',             'nintendo',        'europe',        'subscription', NULL, NULL, 1999, 4),
('EA Play 12 Months',                            'ea_app',          'global',        'subscription', NULL, NULL, 2999, 3),
('Ubisoft+ Premium 1 Month',                     'ubisoft_connect', 'global',        'subscription', NULL, NULL, 1799, 2);

-- Slug: lowercase, accents flattened, every run of non-alphanumerics becomes one dash.
ALTER TABLE seed_products ADD COLUMN slug text;
UPDATE seed_products
SET slug = trim(BOTH '-' FROM regexp_replace(translate(lower(name), 'éöü', 'eou'), '[^a-z0-9]+', '-', 'g'));

INSERT INTO products (slug, name, description, platform, region, type, genre, release_date)
SELECT
    sp.slug,
    sp.name,
    CASE sp.type
… (142 more lines)
```

</details>

<details><summary>🔧 Bash: Crop design reference sections for detail ⚠️ error</summary>

```bash
python -c "
from PIL import Image
im=Image.open('design-ref/product-page.png')
im.crop((0,140,1315,1400)).save(r'C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/top.png')
im.crop((0,3600,1315,4600)).save(r'C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/info.png')
print('ok')"
```

**Output**

```
Exit code 49
Python was not found; run without arguments to install from the Microsoft Store, or disable this shortcut from Settings > Apps > Advanced app settings > App execution aliases.
```

</details>

<details><summary>🔧 PowerShell: Crop design reference sections with System.Drawing</summary>

```powershell
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile("e:\projects\eneba-internship-marketplace\design-ref\product-page.png")
$out = "C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad"
function Save-Crop($x,$y,$w,$h,$name){ $bmp = New-Object System.Drawing.Bitmap $w,$h; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.DrawImage($src,(New-Object System.Drawing.Rectangle 0,0,$w,$h),(New-Object System.Drawing.Rectangle $x,$y,$w,$h),[System.Drawing.GraphicsUnit]::Pixel); $bmp.Save("$out\$name"); $g.Dispose(); $bmp.Dispose() }
Save-Crop 0 150 1315 1050 "top.png"
Save-Crop 0 1000 1315 900 "offers.png"
Save-Crop 0 3700 1315 1000 "info.png"
$src.Dispose()
```

**Output**

```
(PowerShell completed with no output)
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad\top.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad\offers.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad\info.png</summary>

**Output**

```
[image]
```

</details>

Now I have a clear picture of the reference. Let me check the remaining backend bits, GO_NOTES, and whether the local DB is up.

<details><summary>🔧 Bash: Read main.go, GO_NOTES headings, search.go, check docker/go</summary>

```bash
cat backend/cmd/api/main.go | head -80; grep -n "^#" docs/GO_NOTES.md; cat backend/internal/catalog/search.go | head -60; docker ps --format '{{.Names}} {{.Status}}' 2>&1; go version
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
	defer stop()
… (112 more lines)
```

</details>

DB is running. Let me prototype the "similar products" ranking against the real seed data before writing Go.

<details><summary>🔧 Bash: Prototype related-products ranking query in Postgres</summary>

```bash
grep -n "POSTGRES" docker-compose.yml; for s in elden-ring-shadow-of-the-erdtree steam-gift-card-20-eur the-sims-4-cottage-living hades-ii; do echo "== $s"; docker exec eneba-internship-marketplace-db-1 psql -U marketplace -d marketplace -At -c "
SELECT l.name, l.type, l.genre, l.platform,
  round(greatest(word_similarity(search_normalize(t.name), search_normalize(l.name)), word_similarity(search_normalize(l.name), search_normalize(t.name)))::numeric,2) AS fam,
  (l.type = t.type)::int + (l.genre IS NOT DISTINCT FROM t.genre)::int + (l.platform = t.platform)::int AS attrs, l.units_sold
FROM product_listing t JOIN product_listing l ON l.id <> t.id AND l.min_price_cents IS NOT NULL
WHERE t.slug = '$s'
ORDER BY greatest(word_similarity(search_normalize(t.name), search_normalize(l.name)), word_similarity(search_normalize(l.name), search_normalize(t.name))) >= 0.6 DESC,
  (l.type = t.type)::int + (l.genre IS NOT DISTINCT FROM t.genre)::int + (l.platform = t.platform)::int DESC, l.units_sold DESC, l.id LIMIT 8" 2>&1; done
```

**Output**

```
7:      POSTGRES_USER: marketplace
8:      POSTGRES_PASSWORD: marketplace
9:      POSTGRES_DB: marketplace
== elden-ring-shadow-of-the-erdtree
Elden Ring|game|RPG|steam|1.00|2|41
Cyberpunk 2077: Phantom Liberty|dlc|RPG|steam|0.00|3|17
Baldur's Gate 3 Digital Deluxe Upgrade|dlc|RPG|steam|0.03|3|6
Cyberpunk 2077|game|RPG|steam|0.00|2|39
Elden Ring Nightreign|game|RPG|steam|0.50|2|27
The Witcher 3: Wild Hunt Complete Edition|game|RPG|steam|0.13|2|24
Baldur's Gate 3|game|RPG|steam|0.06|2|14
Hogwarts Legacy: Dark Arts Pack|dlc|Adventure|steam|0.00|2|4
== steam-gift-card-20-eur
Steam Gift Card 20 USD|gift_card||steam|0.83|3|7
Steam Gift Card 50 EUR|gift_card||steam|0.77|3|5
Xbox Gift Card 25 EUR|gift_card||xbox|0.63|2|30
PlayStation Store Gift Card 25 USD|gift_card||playstation|0.48|2|9
Nintendo eShop Card 25 EUR|gift_card||nintendo|0.40|2|8
PlayStation Store Gift Card 50 EUR|gift_card||playstation|0.54|2|5
Nintendo eShop Card 50 USD|gift_card||nintendo|0.22|2|2
Elden Ring|game|RPG|steam|0.09|1|41
== the-sims-4-cottage-living
The Sims 4 Deluxe Party Edition|game|Simulation|ea_app|0.42|2|13
Stardew Valley|game|Simulation|steam|0.07|1|27
Cyberpunk 2077: Phantom Liberty|dlc|RPG|steam|0.08|1|17
EA SPORTS FC 26|game|Sports|ea_app|0.06|1|16
Animal Crossing: New Horizons|game|Simulation|nintendo|0.09|1|12
Microsoft Flight Simulator 2024|game|Simulation|xbox|0.12|1|11
Mario Kart 8 Deluxe Booster Course Pass|dlc|Racing|nintendo|0.08|1|8
Baldur's Gate 3 Digital Deluxe Upgrade|dlc|RPG|steam|0.04|1|6
== hades-ii
Black Myth: Wukong|game|Action|steam|0.00|3|26
Red Dead Redemption 2|game|Action|steam|0.00|3|20
Grand Theft Auto V Enhanced|game|Action|steam|0.00|3|15
Elden Ring|game|RPG|steam|0.00|2|41
Cyberpunk 2077|game|RPG|steam|0.00|2|39
Helldivers 2|game|Shooter|steam|0.11|2|31
Elden Ring Nightreign|game|RPG|steam|0.00|2|27
Stardew Valley|game|Simulation|steam|0.00|2|27
```

</details>

<details><summary>💭 Thinking</summary>

The franchise bucket at 0.6 gives a false positive and misses Nightreign, so I'm switching to a simpler score: matching attributes plus name similarity. I'll verify it with plain similarity() next.

</details>

<details><summary>🔧 Bash: Test score = attribute matches + name similarity</summary>

```bash
for s in elden-ring-shadow-of-the-erdtree elden-ring steam-gift-card-20-eur xbox-game-pass-ultimate-1-month; do echo "== $s"; docker exec eneba-internship-marketplace-db-1 psql -U marketplace -d marketplace -At -c "
SELECT name, round(score::numeric,2), units_sold FROM (
 SELECT l.*, (l.type = t.type)::int + (l.genre IS NOT DISTINCT FROM t.genre)::int + (l.platform = t.platform)::int
   + similarity(search_normalize(l.name), search_normalize(t.name)) AS score
 FROM product_listing l JOIN products t ON t.slug = '$s' AND l.id <> t.id WHERE l.min_price_cents IS NOT NULL) r
ORDER BY score DESC, units_sold DESC, id LIMIT 8" 2>&1; done
```

**Output**

```
== elden-ring-shadow-of-the-erdtree
Baldur's Gate 3 Digital Deluxe Upgrade|3.01|6
Cyberpunk 2077: Phantom Liberty|3.00|17
Elden Ring|2.34|41
Elden Ring Nightreign|2.29|27
The Witcher 3: Wild Hunt Complete Edition|2.08|24
Baldur's Gate 3|2.02|14
Cyberpunk 2077|2.00|39
Hogwarts Legacy: Dark Arts Pack|2.00|4
== elden-ring
Elden Ring Nightreign|3.50|27
The Witcher 3: Wild Hunt Complete Edition|3.02|24
Cyberpunk 2077|3.00|39
Baldur's Gate 3|3.00|14
Elden Ring: Shadow of the Erdtree|2.34|4
Starfield|2.05|3
Black Myth: Wukong|2.04|26
Red Dead Redemption 2|2.03|20
== steam-gift-card-20-eur
Steam Gift Card 50 EUR|3.77|5
Steam Gift Card 20 USD|3.70|7
Xbox Gift Card 25 EUR|2.50|30
PlayStation Store Gift Card 50 EUR|2.38|5
PlayStation Store Gift Card 25 USD|2.29|9
Nintendo eShop Card 25 EUR|2.26|8
Nintendo eShop Card 50 USD|2.14|2
Cyberpunk 2077|1.09|39
== xbox-game-pass-ultimate-1-month
Xbox Game Pass Ultimate 3 Months|3.81|20
Ubisoft+ Premium 1 Month|2.22|5
EA Play 12 Months|2.16|2
Xbox Gift Card 25 EUR|2.13|30
PlayStation Plus Essential 12 Months|2.12|24
Nintendo Switch Online 12 Months|2.10|3
PlayStation Store Gift Card 25 USD|1.05|9
Steam Gift Card 20 USD|1.04|7
```

</details>

Good results — sensible and easy to explain. Now the backend: activation guides + region notes (copy lives in the backend, per the conventions), and the related-products endpoint.

<details><summary>✏️ Write backend\internal\catalog\guides.go (88 lines)</summary>

```
package catalog

// Product page copy that depends only on a product's platform, region and type: where the key works and
// how to redeem it. It lives here, next to the filter labels, so the frontend renders it instead of
// hardcoding it. Keys must match the CHECK constraints in migrations/0001_schema.sql.

// regionNotes explain each region in one sentence, shown under the region on the product page.
var regionNotes = map[string]string{
	"global":        "Can be activated in any country.",
	"europe":        "Can be activated in European countries only.",
	"north_america": "Can be activated in the United States and Canada only.",
}

// activationGuides are the steps to redeem a code on each platform.
var activationGuides = map[string]Activation{
	"steam": {
		Summary: "Activate on Steam",
		Steps: []string{
			"Install the Steam client and sign in, or create a free account.",
			"Open the Games menu and choose \"Activate a Product on Steam…\".",
			"Enter your key and follow the prompts. The game appears in your library.",
		},
	},
	"xbox": {
		Summary: "Redeem on Xbox / Microsoft Store",
		Steps: []string{
			"Go to redeem.microsoft.com and sign in with your Microsoft account.",
			"Enter the 25-character code and select Next.",
			"Confirm. Games and add-ons appear in your library, subscriptions and balance are added to your account.",
		},
	},
	"playstation": {
		Summary: "Redeem on PlayStation Store",
		Steps: []string{
			"Sign in to your PlayStation Network account on your console or at store.playstation.com.",
			"Open your profile menu and choose \"Redeem Codes\".",
			"Enter the code and confirm.",
		},
	},
	"nintendo": {
		Summary: "Redeem on Nintendo eShop",
		Steps: []string{
			"Open Nintendo eShop on your console and select the account to use.",
			"Choose \"Enter Code\" on the left side of the screen.",
			"Enter the 16-character code and confirm.",
		},
	},
	"ea_app": {
		Summary: "Activate in the EA app",
		Steps: []string{
			"Install the EA app and sign in with your EA account.",
			"Open the menu in the top-left corner and choose \"Redeem code\".",
			"Enter your key and confirm.",
		},
	},
	"ubisoft_connect": {
		Summary: "Activate in Ubisoft Connect",
		Steps: []string{
			"Install Ubisoft Connect and sign in with your Ubisoft account.",
			"Open the menu in the top-left corner and choose \"Activate a key\".",
… (27 more lines)
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\model.go</summary>

```diff
- type ProductDetail struct {
- 	ProductSummary
- 	Description string  `json:"description"`
- 	Offers      []Offer `json:"offers"`
- }
- 
- // Offer is one seller's listing of a product. Only offers with stock are returned.
+ type ProductDetail struct {
+ 	ProductSummary
+ 	Description string     `json:"description"`
+ 	RegionNote  string     `json:"regionNote"` // where the key can be activated, e.g. "Can be activated in any country."
+ 	Activation  Activation `json:"activation"`
+ 	Offers      []Offer    `json:"offers"` // cheapest first, so Offers[0] is the best price
+ }
+ 
+ // Activation tells the buyer how to redeem the code they receive.
+ type Activation struct {
+ 	Summary string   `json:"summary"` // one line, e.g. "Activate on Steam"
+ 	Steps   []string `json:"steps"`
+ }
+ 
+ // Offer is one seller's listing of a product. Only offers with stock are returned.
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- 	d.ProductSummary = summary
- 
- 	err = r.db.QueryRow(ctx, `SELECT description FROM products WHERE id = $1`, d.ID).Scan(&d.Description)
- 	if err != nil {
- 		return d, fmt.Errorf("get product description: %w", err)
- 	}
- 
- 	d.Offers, err = r.offersForProduct(ctx, d.ID)
- 	if err != nil {
- 		return d, err
- 	}
- 	return d, nil
- }
+ 	d.ProductSummary = summary
+ 
+ 	err = r.db.QueryRow(ctx, `SELECT description FROM products WHERE id = $1`, d.ID).Scan(&d.Description)
+ 	if err != nil {
+ 		return d, fmt.Errorf("get product description: %w", err)
+ 	}
+ 
+ 	d.RegionNote = regionNotes[summary.Region.Value]
+ 	d.Activation = activationGuideFor(summary.Platform.Value, summary.Type.Value)
+ 
+ 	d.Offers, err = r.offersForProduct(ctx, d.ID)
+ 	if err != nil {
+ 		return d, err
+ 	}
+ 	return d, nil
+ }
+ 
+ // RelatedProducts returns up to limit in-stock products similar to the one with the given slug, most similar first.
+ //
+ // Similarity is a score: one point for each of type, genre and platform that matches, plus pg_trgm's
+ // similarity of the two names (0 to 1). The name part lifts the same series to the top
+ // ("Elden Ring" for its DLC, "Steam Gift Card 50 EUR" for the 20 EUR card); ties go to the better seller.
+ func (r *Repo) RelatedProducts(ctx context.Context, slug string, limit int) ([]ProductSummary, error) {
+ 	var exists bool
+ 	err := r.db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM products WHERE slug = $1)`, slug).Scan(&exists)
+ 	if err != nil {
+ 		return nil, fmt.Errorf("check product: %w", err)
+ 	}
+ 	if !exists {
+ 		return nil, ErrNotFound
+ 	}
+ 
+ 	// The inner query computes the score; the outer one selects summaryColumns without the
+ 	// "ambiguous column" problem a self-join would have.
+ 	rows, err := r.db.Query(ctx, `
+ 		SELECT `+summaryColumns+`
+ 		FROM (
+ 			SELECT l.*,
+ 			       (l.type = t.type)::int
+ 			     + (l.genre IS NOT DISTINCT FROM t.genre)::int
+ 			     + (l.platform = t.platform)::int
+ 			     + similarity(search_normalize(l.name), search_normalize(t.name)) AS score
+ 			FROM product_listing l
+ 			JOIN products t ON t.slug = $1 AND l.id <> t.id
+ 			WHERE l.min_price_cents IS NOT NULL
+ 		) related
+ 		ORDER BY score DESC, units_sold DESC, id
… (19 more lines)
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\handler.go</summary>

```diff
- 	mux.HandleFunc("GET /api/products/{slug}", h.getProduct)
+ 	mux.HandleFunc("GET /api/products/{slug}", h.getProduct)
+ 	mux.HandleFunc("GET /api/products/{slug}/related", h.relatedProducts)
```

</details>

<details><summary>✏️ Edit backend\internal\catalog\handler.go</summary>

```diff
- 	httpx.WriteJSON(w, http.StatusOK, product)
- }
+ 	httpx.WriteJSON(w, http.StatusOK, product)
+ }
+ 
+ const relatedLimit = 8
+ 
+ type relatedResponse struct {
+ 	Items []ProductSummary `json:"items"`
+ }
+ 
+ // GET /api/products/{slug}/related — "You might also like" on the product page.
+ // A separate endpoint so the page shows the product first and loads these independently.
+ func (h *Handler) relatedProducts(w http.ResponseWriter, r *http.Request) {
+ 	items, err := h.repo.RelatedProducts(r.Context(), r.PathValue("slug"), relatedLimit)
+ 	if errors.Is(err, ErrNotFound) {
+ 		httpx.WriteError(w, http.StatusNotFound, "product not found")
+ 		return
+ 	}
+ 	if err != nil {
+ 		httpx.InternalError(w, r, err)
+ 		return
+ 	}
+ 
+ 	httpx.WriteJSON(w, http.StatusOK, relatedResponse{Items: items})
+ }
```

</details>

Fixing a comment wording, and adding a test that every platform/region in `labels.go` has its copy (catches drift when someone adds a platform).

<details><summary>✏️ Edit backend\internal\catalog\repo.go</summary>

```diff
- ties go to the better seller.
+ ties go to the best-selling product.
```

</details>

<details><summary>✏️ Write backend\internal\catalog\guides_test.go (35 lines)</summary>

```
package catalog

import "testing"

// Adding a platform or region to labels.go without its product page copy would show an empty section.
// These tests fail first, so the two files can't drift apart.

func TestEveryPlatformHasActivationGuide(t *testing.T) {
	for _, p := range platforms {
		for _, pt := range productTypes {
			guide := activationGuideFor(p.Value, pt.Value)
			if guide.Summary == "" || len(guide.Steps) == 0 {
				t.Errorf("no activation guide for platform %q, type %q", p.Value, pt.Value)
			}
		}
	}
}

func TestEveryRegionHasNote(t *testing.T) {
	for _, r := range regions {
		if regionNotes[r.Value] == "" {
			t.Errorf("no region note for %q", r.Value)
		}
	}
}

func TestSteamGiftCardUsesWalletGuide(t *testing.T) {
	if got := activationGuideFor("steam", "gift_card"); got.Summary != steamWalletGuide.Summary {
		t.Errorf("steam gift card guide = %q, want the wallet guide", got.Summary)
	}
	if got := activationGuideFor("steam", "game"); got.Summary != activationGuides["steam"].Summary {
		t.Errorf("steam game guide = %q, want the key guide", got.Summary)
	}
}
```

</details>

<details><summary>🔧 Bash: Format check, vet, and run Go tests</summary>

```bash
cd /e/projects/eneba-internship-marketplace/backend && gofmt -l . ; go vet ./... && go test ./... 2>&1 | tail -5
```

**Output**

```
ok  	marketplace/internal/catalog	0.593s
?   	marketplace/internal/config	[no test files]
?   	marketplace/internal/database	[no test files]
?   	marketplace/internal/httpx	[no test files]
?   	marketplace/migrations	[no test files]
```

</details>

Now let me run the API and hit the endpoints. First checking whether something's already on :8080.

<details><summary>🔧 Bash: Check if API is already running</summary>

```bash
curl -s -m 3 localhost:8080/api/health || echo "not running"
```

**Output**

```
{"status":"ok"}
```

</details>

An API is already running on :8080 (probably yours, with the old code) — I'll leave it alone and start mine on another port.

<details><summary>🔧 Bash: Check config env var names</summary>

```bash
grep -n "Getenv\|PORT" internal/config/config.go | head
```

**Output**

```
26:		Env:         os.Getenv("APP_ENV"),
27:		DatabaseURL: os.Getenv("DATABASE_URL"),
28:		Port:        os.Getenv("PORT"), // Render sets PORT itself
```

</details>

<details><summary>🔧 Bash: Build and run the API on port 8091</summary>

```bash
go build -o "C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/api.exe" ./cmd/api && PORT=8091 "C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/api.exe"
```

**Output**

```
Command running in background with ID: bono9ienw. Output is being written to: C:\Users\Ignas\AppData\Local\Temp\claude\acc282fa642be223\5d81a482-487d-4b5e-b614-f99320a17233\tasks\bono9ienw.output. You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a se …
```

</details>

<details><summary>🔧 Bash: Exercise product detail and related endpoints</summary>

```bash
for i in 1 2 3 4 5 6 7 8 9 10; do curl -s -m 2 localhost:8091/api/health >/dev/null && break; sleep 1; done
curl -s localhost:8091/api/products/steam-gift-card-20-eur | head -c 1500; echo
curl -s localhost:8091/api/products/elden-ring-shadow-of-the-erdtree/related | grep -o '"name":"[^"]*"'; 
curl -s -w ' %{http_code}\n' localhost:8091/api/products/nope/related
```

**Output**

```
{"id":51,"slug":"steam-gift-card-20-eur","name":"Steam Gift Card 20 EUR","platform":{"value":"steam","label":"Steam"},"region":{"value":"europe","label":"Europe"},"type":{"value":"gift_card","label":"Gift cards"},"genre":null,"coverUrl":null,"releaseDate":null,"minPriceCents":1969,"minOldPriceCents":null,"offerCount":3,"description":"Steam Gift Card 20 EUR adds funds to your Steam account wallet.  …

"name":"Baldur's Gate 3 Digital Deluxe Upgrade"
"name":"Cyberpunk 2077: Phantom Liberty"
"name":"Elden Ring"
"name":"Elden Ring Nightreign"
"name":"The Witcher 3: Wild Hunt Complete Edition"
"name":"Baldur's Gate 3"
"name":"Cyberpunk 2077"
"name":"Hogwarts Legacy: Dark Arts Pack"
{"error":"product not found"}
 404
```

</details>

Backend works: 404 for unknown slugs, gift cards get the Steam wallet guide, and related products rank as prototyped. Now the frontend. Quick look at the store page and layout for existing patterns.

<details><summary>🔧 Bash: Read layout, store page, package.json</summary>

```bash
cd /e/projects/eneba-internship-marketplace/frontend && cat src/components/layout/Layout.tsx src/features/store/StorePage.tsx | head -150; cat package.json
```

**Output**

```
import { Outlet } from "react-router";

import { Header } from "./Header";
import { Footer } from "./Footer";

/** Page shell shared by every route: header, page content, footer. */
export function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-page flex-1 px-4 py-6">
        <Outlet />
      </main>
      <Footer />
    </div>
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
… (138 more lines)
```

</details>

<details><summary>💭 Thinking</summary>

Next I'm splitting the product page into small components under `features/product/`, starting with shared helpers for hue hashing, date formatting, document title, and scroll-to-top on navigation.

</details>

<details><summary>🔧 Bash: Read index.html, config, main</summary>

```bash
cat index.html src/config.ts src/main.tsx | head -60; ls src/lib
```

**Output**

```
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#4618ac" />
    <title>keyhub</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
// App-wide constants. The logo is plain text with a neutral name on purpose:
// this is a homework project, not affiliated with Eneba, so it doesn't use Eneba's name or logo.
export const BRAND_NAME = "keyhub";

export const DISCLAIMER = "Homework assignment for the Eneba Software Engineer Internship. Not affiliated with Eneba.";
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
… (12 more lines)
```

</details>

<details><summary>✏️ Write frontend\src\lib\hashHue.ts (9 lines)</summary>

```
/** Same text → same hue (0-359), so generated covers and avatars always get the same colors. */
export function hashToHue(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) % 360;
  }
  return hash;
}
```

</details>

<details><summary>✏️ Write frontend\src\lib\date.ts (11 lines)</summary>

```
const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * "2022-02-25" → "25 February 2022".
 * The API sends plain dates; reading them as UTC midnight (and formatting in UTC) keeps the day from
 * shifting in timezones west of UTC.
 */
export function formatDate(isoDate: string): string {
  return longDate.format(new Date(`${isoDate}T00:00:00Z`));
}
```

</details>

<details><summary>✏️ Write frontend\src\lib\useDocumentTitle.ts (15 lines)</summary>

```
import { useEffect } from "react";

import { BRAND_NAME } from "../config";

/** Sets the browser tab title to "<title> | keyhub" while the calling page is shown. */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return;
    document.title = `${title} | ${BRAND_NAME}`;
    return () => {
      document.title = BRAND_NAME;
    };
  }, [title]);
}
```

</details>

<details><summary>✏️ Edit frontend\src\components\ProductCover.tsx</summary>

```diff
-   return hash;
- }
+   return hash;
+ }
+ REMOVE_MARKER
```

</details>

That last edit was a misstep — let me properly move `hashToHue` out of ProductCover.

<details><summary>✏️ Edit frontend\src\components\ProductCover.tsx</summary>

```diff
- 
- 
- /** Same slug → same hue, so a product always gets the same colors. */
- function hashToHue(text: string): number {
-   let hash = 0;
-   for (let i = 0; i < text.length; i++) {
-     hash = (hash * 31 + text.charCodeAt(i)) % 360;
-   }
-   return hash;
- }
- REMOVE_MARKER
+ 
```

</details>

<details><summary>✏️ Edit frontend\src\components\ProductCover.tsx</summary>

```diff
- import type { ProductSummary } from "../api/catalog";
+ import type { ProductSummary } from "../api/catalog";
+ import { hashToHue } from "../lib/hashHue";
```

</details>

<details><summary>✏️ Edit frontend\src\components\layout\Layout.tsx</summary>

```diff
- import { Outlet } from "react-router";
- 
- import { Header } from "./Header";
- import { Footer } from "./Footer";
- 
- /** Page shell shared by every route: header, page content, footer. */
- export function Layout() {
-   return (
+ import { useEffect } from "react";
+ import { Outlet, useLocation } from "react-router";
+ 
+ import { Header } from "./Header";
+ import { Footer } from "./Footer";
+ 
+ /** Page shell shared by every route: header, page content, footer. */
+ export function Layout() {
+   // Opening another page (e.g. a related product at the bottom of a product page) starts at the top.
+   // Only the path counts: changing store filters or the page number in the query string keeps the scroll.
+   const { pathname } = useLocation();
+   useEffect(() => {
+     window.scrollTo(0, 0);
+   }, [pathname]);
+ 
+   return (
```

</details>

Now the API types, the design token for the price panel, and the components.

<details><summary>✏️ Edit frontend\src\api\catalog.ts</summary>

```diff
- export type ProductDetail = ProductSummary & {
-   description: string;
-   offers: Offer[];
- };
+ export type Activation = {
+   summary: string; // e.g. "Activate on Steam"
+   steps: string[];
+ };
+ 
+ export type ProductDetail = ProductSummary & {
+   description: string;
+   regionNote: string; // e.g. "Can be activated in any country."
+   activation: Activation;
+   offers: Offer[]; // cheapest first, so offers[0] is the best price
+ };
+ 
+ export type RelatedProductsResponse = {
+   items: ProductSummary[];
+ };
```

</details>

<details><summary>✏️ Edit frontend\src\api\catalog.ts</summary>

```diff
-   return apiGet<ProductDetail>(`/products/${encodeURIComponent(slug)}`, signal);
- }
+   return apiGet<ProductDetail>(`/products/${encodeURIComponent(slug)}`, signal);
+ }
+ 
+ /** GET /api/products/{slug}/related — similar in-stock products, most similar first. */
+ export function fetchRelatedProducts(slug: string, signal?: AbortSignal) {
+   return apiGet<RelatedProductsResponse>(`/products/${encodeURIComponent(slug)}/related`, signal);
+ }
```

</details>

<details><summary>✏️ Edit frontend\src\styles\index.css</summary>

```diff
-   --color-card-hover: #2a1166;
+   --color-card-hover: #2a1166;
+   --color-panel: #5a2bd3;           /* raised panel on the page, e.g. the product page price box */
```

</details>

<details><summary>✏️ Write frontend\src\features\product\icons.tsx (74 lines)</summary>

```
// Line icons for the product page. Decorative only (aria-hidden): the text next to them says the same thing.

type IconProps = { className?: string };

function Svg({ className = "size-8", children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function CheckCircleIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="m7.5 12.5 3 3 6-6.5" />
    </Svg>
  );
}

export function MonitorIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="2.5" y="4" width="19" height="12.5" rx="1" />
      <path d="M8.5 20h7M12 16.5V20" />
    </Svg>
  );
}

export function KeyIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="16" cy="8" r="4.5" />
      <path d="m12.8 11.2-9.3 9.3M6.5 17.5l2.5 2.5M9 15l2 2" />
      <circle cx="17" cy="7" r="1" />
    </Svg>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v5.5M12 7.5v.5" />
    </Svg>
  );
}

export function StarIcon({ className = "size-3.5" }: IconProps) {
  return (
… (13 more lines)
```

</details>

<details><summary>🔧 Bash: Import ReactNode type in icons file</summary>

```bash
sed -i 's|^// Line icons for the product page.*|&\nimport type { ReactNode } from "react";\n|; s|children: React.ReactNode|children: ReactNode|' src/features/product/icons.tsx && head -5 src/features/product/icons.tsx
```

**Output**

```
// Line icons for the product page. Decorative only (aria-hidden): the text next to them says the same thing.
import type { ReactNode } from "react";


type IconProps = { className?: string };
[This command modified 1 file you've previously read: src\features\product\icons.tsx. Call Read before editing.]
```

</details>

<details><summary>✏️ Edit frontend\src\features\product\icons.tsx</summary>

```diff
- import type { ReactNode } from "react";
- 
- 
- type
+ import type { ReactNode } from "react";
+ 
+ type
```

</details>

Now the offer comparison list — the core of this phase.

<details><summary>✏️ Write frontend\src\features\product\OfferList.tsx (130 lines)</summary>

```
import type { Offer, Seller } from "../../api/catalog";
import { hashToHue } from "../../lib/hashHue";
import { discountPercent, formatPrice } from "../../lib/money";
import { StarIcon } from "./icons";

/** At or below this many keys an offer shows "Only N left" instead of the plain stock count. */
const LOW_STOCK = 5;

/**
 * All in-stock offers for a product, for comparing sellers. The API sends them cheapest first,
 * so the first one is pulled out as the best price and the rest show how much more they cost.
 */
export function OfferList({ offers }: { offers: Offer[] }) {
  if (offers.length === 0) {
    return (
      <section id="offers" className="scroll-mt-4">
        <h2 className="mb-4 text-xl font-extrabold">Offers</h2>
        <p className="bg-card p-6 text-text-muted">
          No seller has this product in stock right now. Check back later or browse similar products below.
        </p>
      </section>
    );
  }

  const [best, ...others] = offers;

  return (
    <section id="offers" className="scroll-mt-4" aria-label="Offers from sellers">
      <h2 className="mb-4 text-xl font-extrabold">Best price</h2>
      <OfferRow offer={best} isBest />

      {others.length > 0 && (
        <>
          <h2 className="mt-8 mb-4 text-xl font-extrabold">
            <span className="text-region">{others.length}</span> other {others.length === 1 ? "offer" : "offers"}
          </h2>
          <ul className="flex flex-col gap-2">
            {others.map((offer) => (
              <li key={offer.id}>
                <OfferRow offer={offer} priceAboveBest={offer.priceCents - best.priceCents} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

type OfferRowProps = {
  offer: Offer;
  isBest?: boolean;
  /** How many cents more than the best offer; shown so buyers don't have to do the math. */
  priceAboveBest?: number;
};

function OfferRow({ offer, isBest = false, priceAboveBest = 0 }: OfferRowProps) {
  return (
    <article
      className={`flex flex-wrap items-center gap-x-6 gap-y-3 bg-card px-5 py-5 ${isBest ? "border border-accent" : ""}`}
… (69 more lines)
```

</details>

Now the sidebar price box and the highlights list under the title.

<details><summary>✏️ Write frontend\src\features\product\PriceBox.tsx (56 lines)</summary>

```
import type { ProductDetail } from "../../api/catalog";
import { discountPercent, formatPrice } from "../../lib/money";

/** The price summary beside the product details: the best offer, and a jump to the full comparison. */
export function PriceBox({ product }: { product: ProductDetail }) {
  const best = product.offers[0];

  if (!best) {
    return (
      <div className="bg-panel p-5">
        <p className="text-xs font-bold text-accent uppercase">Offers</p>
        <p className="mt-2 text-2xl font-extrabold">Out of stock</p>
        <p className="mt-1 text-sm text-text-muted">No seller has keys for this product right now.</p>
      </div>
    );
  }

  const others = product.offers.length - 1;

  return (
    <div className="bg-panel">
      <div className="p-5">
        <p className="text-xs font-bold text-accent uppercase">Best price</p>

        {best.oldPriceCents !== null && (
          <p className="mt-3 text-sm font-semibold">
            <span className="text-text-subtle line-through">{formatPrice(best.oldPriceCents)}</span>{" "}
            <span className="text-discount">-{discountPercent(best.oldPriceCents, best.priceCents)}%</span>
          </p>
        )}
        <p className={`text-4xl font-extrabold ${best.oldPriceCents === null ? "mt-3" : ""}`}>
          {formatPrice(best.priceCents)}
        </p>
        {best.oldPriceCents !== null && (
          <p className="mt-1 text-sm font-semibold text-discount">
            You save {formatPrice(best.oldPriceCents - best.priceCents)}
          </p>
        )}

        <p className="mt-4 text-sm text-text-muted">
          Sold by <strong className="text-text">{best.seller.name}</strong> · {best.seller.rating.toFixed(1)}% positive
        </p>
      </div>

      {others > 0 && (
        <a
          href="#offers"
          className="block border-t border-border px-5 py-3 text-center text-sm font-semibold text-accent hover:underline"
        >
          Compare {product.offers.length} offers
        </a>
      )}
    </div>
  );
}
```

</details>

<details><summary>✏️ Write frontend\src\features\product\ProductHighlights.tsx (46 lines)</summary>

```
import type { ReactNode } from "react";

import type { ProductDetail } from "../../api/catalog";
import { CheckCircleIcon, KeyIcon, MonitorIcon } from "./icons";

type Props = {
  product: ProductDetail;
  /** Opens the "Activation guide" tab and scrolls to it. */
  onShowActivationGuide: () => void;
};

/** The three things a buyer checks before buying a key: where it works, where to redeem it, what they get. */
export function ProductHighlights({ product, onShowActivationGuide }: Props) {
  return (
    <ul className="flex flex-col gap-5">
      <Highlight icon={<CheckCircleIcon className="size-8 text-region" />} title={product.region.label}>
        <p>{product.regionNote}</p>
      </Highlight>

      <Highlight icon={<MonitorIcon />} title={product.platform.label}>
        <p>{product.activation.summary}</p>
        <button type="button" className="font-semibold text-accent hover:underline" onClick={onShowActivationGuide}>
          See the activation guide
        </button>
      </Highlight>

      <Highlight icon={<KeyIcon />} title="Digital key">
        <p>A digital code, not a physical copy.</p>
        <p className="font-semibold text-region">Delivered instantly after payment</p>
      </Highlight>
    </ul>
  );
}

function Highlight({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex size-10 shrink-0 items-start justify-center">{icon}</span>
      <div className="text-sm text-text-muted">
        <p className="text-base font-bold text-text">{title}</p>
        {children}
      </div>
    </li>
  );
}
```

</details>

Tabs (description / activation guide), the "other information" table, and related products:

<details><summary>✏️ Write frontend\src\features\product\ProductTabs.tsx (87 lines)</summary>

```
import { useRef, type KeyboardEvent } from "react";

import type { ProductDetail } from "../../api/catalog";

export type ProductTab = "description" | "activation";

const tabs: { id: ProductTab; label: string }[] = [
  { id: "description", label: "Description" },
  { id: "activation", label: "Activation guide" },
];

type Props = {
  product: ProductDetail;
  activeTab: ProductTab;
  onChange: (tab: ProductTab) => void;
};

/**
 * "Description" and "Activation guide" in one panel. The active tab is controlled by the page,
 * so the "See the activation guide" link near the title can open it.
 * Follows the WAI-ARIA tabs pattern: arrow keys move between tabs, only the active tab is in the tab order.
 */
export function ProductTabs({ product, activeTab, onChange }: Props) {
  const tabRefs = useRef<Record<ProductTab, HTMLButtonElement | null>>({ description: null, activation: null });

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const index = tabs.findIndex((t) => t.id === activeTab);
    const step = e.key === "ArrowRight" ? 1 : -1;
    const next = tabs[(index + step + tabs.length) % tabs.length].id;
    onChange(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className="bg-card">
      <div role="tablist" aria-label="Product information" className="flex bg-page-alt" onKeyDown={onKeyDown}>
        {tabs.map((tab) => {
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`px-5 py-4 text-sm font-bold ${selected ? "bg-card text-text" : "text-text-muted hover:text-text"}`}
              onClick={() => onChange(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
… (26 more lines)
```

</details>

<details><summary>✏️ Write frontend\src\features\product\RelatedProducts.tsx (44 lines)</summary>

```
import { useQuery } from "@tanstack/react-query";

import { fetchRelatedProducts } from "../../api/catalog";
import { ProductCard, ProductCardSkeleton } from "../store/ProductCard";

const gridClass = "grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4";

/**
 * "You might also like": similar products, loaded separately from the product itself so a slow or failed
 * request never holds up the rest of the page. On error the section quietly disappears; it's optional.
 */
export function RelatedProducts({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ["product", slug, "related"],
    queryFn: ({ signal }) => fetchRelatedProducts(slug, signal),
  });

  if (query.isError || query.data?.items.length === 0) return null;

  return (
    <section aria-labelledby="related-heading">
      <h2 id="related-heading" className="mb-4 text-xl font-extrabold">
        You might also like
      </h2>

      {query.isPending ? (
        <div className={gridClass}>
          {Array.from({ length: 4 }, (_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <ul className={gridClass}>
          {query.data.items.map((product) => (
            <li key={product.id} className="flex">
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
```

</details>

Now the page itself, tying it all together:

<details><summary>✏️ Write frontend\src\features\product\ProductPage.tsx (176 lines)</summary>

```
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";

import { fetchProduct, type ProductDetail } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { ProductCover } from "../../components/ProductCover";
import { formatDate } from "../../lib/date";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { NotFoundPage } from "../NotFoundPage";
import { ChevronRightIcon } from "./icons";
import { OfferList } from "./OfferList";
import { PriceBox } from "./PriceBox";
import { ProductHighlights } from "./ProductHighlights";
import { ProductTabs, type ProductTab } from "./ProductTabs";
import { RelatedProducts } from "./RelatedProducts";

/** /product/:slug — product details, the offers from every seller to compare, and similar products. */
export function ProductPage() {
  const { slug = "" } = useParams();
  const query = useQuery({
    queryKey: ["product", slug],
    queryFn: ({ signal }) => fetchProduct(slug, signal),
  });
  useDocumentTitle(query.data?.name);

  if (query.isPending) {
    return <ProductPageSkeleton />;
  }
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundPage />;
    return (
      <div className="bg-card p-8 text-center">
        <p className="font-semibold">Couldn't load this product: {query.error.message}</p>
        <button
          className="mt-4 rounded-button bg-accent px-5 py-2 font-bold text-on-accent hover:bg-accent-hover"
          onClick={() => query.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }

  // key: going from one product to another (e.g. via "You might also like") starts with fresh page state.
  return <ProductView key={query.data.slug} product={query.data} />;
}

function ProductView({ product }: { product: ProductDetail }) {
  const [activeTab, setActiveTab] = useState<ProductTab>("description");
  const tabsRef = useRef<HTMLDivElement>(null);

  function showActivationGuide() {
    setActiveTab("activation");
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div>
      <Breadcrumbs product={product} />
… (115 more lines)
```

</details>

Typecheck, and see how the Vite proxy target is configured:

<details><summary>🔧 Bash: Typecheck frontend and read vite config</summary>

```bash
npx tsc 2>&1 | head -30; cat vite.config.ts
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
```

</details>

Typecheck is clean. To see the page, I'll run Vite on a separate port pointed at my :8091 API (via a temporary config file I'll delete afterwards), then screenshot it with headless Edge.

<details><summary>🔧 Bash: Create temporary Vite config and locate a browser</summary>

```bash
cat > vite.tmp-check.config.ts <<'EOF'
import { defineConfig, mergeConfig } from "vite";
import base from "./vite.config";
export default mergeConfig(base, defineConfig({ server: { port: 5191, strictPort: true, proxy: { "/api": "http://localhost:8091" } } }));
EOF
ls "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" "/c/Program Files/Google/Chrome/Application/chrome.exe" 2>&1
```

**Output**

```
/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe
/c/Program Files/Google/Chrome/Application/chrome.exe
```

</details>

<details><summary>🔧 Bash: Run Vite dev server on port 5191</summary>

```bash
npx vite --config vite.tmp-check.config.ts
```

**Output**

```
Command running in background with ID: bk34uer4s. Output is being written to: C:\Users\Ignas\AppData\Local\Temp\claude\acc282fa642be223\5d81a482-487d-4b5e-b614-f99320a17233\tasks\bk34uer4s.output. You will be notified when it completes — do not poll that file or sleep while waiting. Read the file only if the user asks for progress, or if you need a line it prints before you can go on, such as a se …
```

</details>

<details><summary>🔧 Bash: Screenshot product page at desktop and mobile widths</summary>

```bash
for i in $(seq 1 20); do curl -s -m 2 -o /dev/null localhost:5191/api/products/elden-ring && break; sleep 1; done
S="C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
shot() { "$EDGE" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=6000 --user-data-dir="$S/edge-profile" --window-size=$2 --screenshot="$S/$3" "$1" 2>/dev/null; }
shot "http://localhost:5191/product/elden-ring-shadow-of-the-erdtree" 1400,2600 desktop.png
shot "http://localhost:5191/product/steam-gift-card-20-eur" 420,3400 mobile.png
ls -la "$S"/*.png
```

**Output**

```
-rw-r--r-- 1 Ignas 197121 678456 Dec 13 17:56 C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/desktop.png
-rw-r--r-- 1 Ignas 197121 114781 Dec 13 17:51 C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/info.png
-rw-r--r-- 1 Ignas 197121 431090 Dec 13 17:56 C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/mobile.png
-rw-r--r-- 1 Ignas 197121  82652 Dec 13 17:51 C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/offers.png
-rw-r--r-- 1 Ignas 197121 514032 Dec 13 17:51 C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/top.png
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad\desktop.png</summary>

**Output**

```
[image]
```

</details>

The cover is ignoring its width: `ProductCover` always adds `w-full`, which beats my `w-48`. I'll wrap it in a sized container instead.

<details><summary>✏️ Edit frontend\src\features\product\ProductPage.tsx</summary>

```diff
-           <ProductCover product={product} className="w-48 shrink-0 self-start" />
+           <div className="w-48 shrink-0 self-start">
+             <ProductCover product={product} />
+           </div>
```

</details>

<details><summary>🔧 Bash: Re-take desktop and mobile screenshots</summary>

```bash
S="C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
shot() { "$EDGE" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=6000 --user-data-dir="$S/edge-profile" --window-size=$2 --screenshot="$S/$3" "$1" 2>/dev/null; }
shot "http://localhost:5191/product/elden-ring-shadow-of-the-erdtree" 1400,1900 desktop.png
shot "http://localhost:5191/product/steam-gift-card-20-eur" 420,2600 mobile.png
```

**Output**

```
(Bash completed with no output)
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad\desktop.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad\mobile.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>💭 Thinking</summary>

On desktop the layout looks right, but on mobile the page overflows the viewport, and the header search is cut off too, so the cause may be in the header rather than this page. I'm checking the store page at the same width next.

</details>

<details><summary>🔧 Bash: Screenshot store page on mobile and inspect search box classes</summary>

```bash
S="C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad"
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=6000 --user-data-dir="$S/edge-profile" --window-size=420,900 --screenshot="$S/store-mobile.png" "http://localhost:5191/store" 2>/dev/null
cd /e/projects/eneba-internship-marketplace/frontend && grep -n "className" src/features/search/SearchBox.tsx | head -8
```

**Output**

```
107:    <form role="search" className="relative w-full max-w-xl" onSubmit={handleSubmit}>
132:        className="h-10 w-full rounded-field border border-border-strong bg-field pr-10 pl-10 text-sm font-semibold placeholder:text-text-subtle focus:border-text focus:bg-card focus:outline-none"
139:          className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center text-text-muted hover:text-text"
153:        <div className="absolute inset-x-0 top-full z-50 mt-1 max-h-[70vh] overflow-y-auto bg-popover shadow-2xl shadow-black/50">
158:              No results for <strong className="text-text">“{query}”</strong>. Check the spelling or try a
167:            className={isStale && data ? "opacity-60 transition-opacity" : ""}
175:                className={`border-b border-divider last:border-b-0 ${index === highlighted ? "bg-popover-hover" : ""}`}
188:                  className="flex items-center gap-3 px-4 py-2"
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad\store-mobile.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>💭 Thinking</summary>

The store page is cut off too, so my change probably didn't cause it; headless Edge may enforce a minimum window width near 500px. I'm retrying at 540px to tell the two apart.

</details>

<details><summary>🔧 Bash: Screenshot product page at 540px width</summary>

```bash
S="C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad"
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=6000 --user-data-dir="$S/edge-profile" --window-size=540,1500 --screenshot="$S/mobile540.png" "http://localhost:5191/product/steam-gift-card-20-eur" 2>/dev/null; echo done
```

**Output**

```
done
```

</details>

<details><summary>📄 Read C:\Users\Ignas\AppData\Local\Temp\claude\s\262256757760\scratchpad\mobile540.png</summary>

**Output**

```
[image]
```

</details>

<details><summary>💭 Thinking</summary>

The 420px cut-off comes from headless Edge's minimum window width, since the layout fits at 540px. I'll keep "positive feedback" on one line beside the rating for narrow phones.

</details>

<details><summary>✏️ Edit frontend\src\features\product\OfferList.tsx</summary>

```diff
-         <p className="flex items-center gap-1 text-xs text-text-muted">
+         <p className="flex items-center gap-1 text-xs whitespace-nowrap text-text-muted">
```

</details>

<details><summary>🔧 Bash: Remove temp config, production build, check docs</summary>

```bash
rm vite.tmp-check.config.ts && npm run build 2>&1 | tail -5; cd .. && git status --short; grep -n "api/products\|related\|## API" README.md | head; sed -n 17,36p docs/GO_NOTES.md
```

**Output**

```
dist/assets/metropolis-latin-700-normal-DkmpsX1S.woff    29.91 kB
dist/assets/index-DUXBznNV.css                           21.78 kB │ gzip:   5.29 kB
dist/assets/index-BgyWijJ3.js                           325.47 kB │ gzip: 100.67 kB

[32m✓ built in 244ms[39m
 M backend/internal/catalog/handler.go
 M backend/internal/catalog/model.go
 M backend/internal/catalog/repo.go
 M frontend/src/api/catalog.ts
 M frontend/src/components/ProductCover.tsx
 M frontend/src/components/layout/Layout.tsx
 M frontend/src/features/product/ProductPage.tsx
 M frontend/src/styles/index.css
?? backend/internal/catalog/guides.go
?? backend/internal/catalog/guides_test.go
?? frontend/src/features/product/OfferList.tsx
?? frontend/src/features/product/PriceBox.tsx
?? frontend/src/features/product/ProductHighlights.tsx
?? frontend/src/features/product/ProductTabs.tsx
?? frontend/src/features/product/RelatedProducts.tsx
?? frontend/src/features/product/icons.tsx
?? frontend/src/lib/date.ts
?? frontend/src/lib/hashHue.ts
?? frontend/src/lib/useDocumentTitle.ts
49:## API
54:| GET    | `/api/products`         | Paged product list with filters, sort and facet counts |
55:| GET    | `/api/products/{slug}`  | One product with its in-stock seller offers, cheapest first |
58:`GET /api/products` query parameters (all optional):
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
… (7 more lines)
```

</details>

Build passes. Now docs: README API table, GO_NOTES (two new idioms: the "comma ok" map lookup and elided types in composite literals), and mark phase 4 done in CLAUDE.md.

<details><summary>🔧 Bash: Check GO_NOTES coverage and README API section</summary>

```bash
grep -n ", ok\|comma\|elid\|literal" docs/GO_NOTES.md; sed -n 45,70p README.md; grep -n "Phase\|phase\|product page\|Product page" README.md
```

**Output**

````
docker compose down -v   # deletes the database volume
docker compose up -d     # the next API start re-applies migrations + seed
```

## API

| Method | Path                    | Description |
|--------|-------------------------|-------------|
| GET    | `/api/health`           | `{"status":"ok"}` when the API can reach the database |
| GET    | `/api/products`         | Paged product list with filters, sort and facet counts |
| GET    | `/api/products/{slug}`  | One product with its in-stock seller offers, cheapest first |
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
````

</details>

<details><summary>🔧 Bash: Update README, GO_NOTES and CLAUDE.md docs</summary>

```bash
cat > /tmp/edit.awk <<'EOF'
EOF
# README API rows
perl -0pi -e 's/\| GET    \| `\/api\/products\/\{slug\}`  \| One product with its in-stock seller offers, cheapest first \|\n/| GET    | `\/api\/products\/{slug}`  | One product with its in-stock seller offers (cheapest first), region note and activation guide |\n| GET    | `\/api\/products\/{slug}\/related` | Up to 8 similar in-stock products: `{"items"}`. Score = matching type + genre + platform …
# GO_NOTES rows after the Maps row
perl -0pi -e 's/(\| \*\*Maps\*\* `map\[string\]int\{\}` .*?\n)/$1| **"comma ok" lookup** `guide, ok := activationGuides[platform]` | `TryGetValue`: `ok` says whether the key was there, so a missing key and a zero value can be told apart. | `catalog\/guides.go` |\n| **Elided types in literals** `map[string]Activation{"steam": {Summary: ...}}` | Like target-typed `new()` in C#: inside a map or slice …
# CLAUDE.md phase 4
perl -0pi -e 's/4\. \*\*Product page\*\*: full details \+ seller offer comparison\./4. **Product page** ✅ (done 2026-12-13): details, region note + per-platform activation guide (copy in\n   `catalog\/guides.go`), seller offer comparison (best price + others with the difference), sticky price box,\n   description \/ activation tabs, `GET \/api\/products\/{slug}\/related` ("You might also like"). B …
git diff --stat -- README.md docs/GO_NOTES.md CLAUDE.md; grep -n "Product page" CLAUDE.md
```

**Output**

```
warning: in the working copy of 'CLAUDE.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'README.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'docs/GO_NOTES.md', LF will be replaced by CRLF the next time Git touches it
 CLAUDE.md        | 4 +++-
 README.md        | 3 ++-
 docs/GO_NOTES.md | 2 ++
 3 files changed, 7 insertions(+), 2 deletions(-)
15:- **Product page**: details + offers from several sellers to compare.
122:4. **Product page** ✅ (done 2026-12-13): details, region note + per-platform activation guide (copy in
```

</details>

Docs updated. Now I'll stop the two servers I started (my :8091 API and :5191 Vite), and leave your :8080 one running.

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
  "task_id": "bono9ienw"
}
```

**Output**

```
{"message":"Successfully stopped task: bono9ienw (go build -o \"C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/api.exe\" ./cmd/api && PORT=8091 \"C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/api.exe\")","task_id":"bono9ienw","task_type":"local_bash","command":"go build -o \"C:/Users/Ignas/AppData/Local/Temp/claude/s/262256757760/scratchpad/api.exe\" ./cmd/ …
```

</details>

<details><summary>🔧 TaskStop</summary>

```json
{
  "task_id": "bk34uer4s"
}
```

**Output**

```
{"message":"Successfully stopped task: bk34uer4s (npx vite --config vite.tmp-check.config.ts)","task_id":"bk34uer4s","task_type":"local_bash","command":"npx vite --config vite.tmp-check.config.ts"}
```

</details>

Now committing in three conventional steps, as CLAUDE.md asks.

<details><summary>🔧 Bash: Commit backend, frontend and docs changes</summary>

```bash
git add backend/internal/catalog && git commit -q -m "feat(backend): activation guides, region notes and related products for the product page

GET /api/products/{slug} now includes regionNote and an activation guide per platform
(Steam gift cards get the wallet steps). GET /api/products/{slug}/related ranks in-stock
products by matching type, genre and platform plus name similarity.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git add frontend && git commit -q -m "feat(frontend): full product page with seller offer comparison

Breadcrumbs, highlights (region, platform, digital key), sticky best-price box,
best offer + other offers with the price difference, description/activation tabs,
other information and \"You might also like\". Scroll to top on page change and
per-page document titles.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git add README.md docs/GO_NOTES.md CLAUDE.md && git commit -q -m "docs: document product page API, Go map idioms, mark phase 4 done

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git log --oneline -4 && git status --short
```

**Output**

```
warning: in the working copy of 'backend/internal/catalog/handler.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/catalog/model.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/catalog/repo.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/catalog/guides.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/internal/catalog/guides_test.go', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/api/catalog.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/components/ProductCover.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/components/layout/Layout.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/ProductPage.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/styles/index.css', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/OfferList.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/PriceBox.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/ProductHighlights.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/ProductTabs.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/RelatedProducts.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/features/product/icons.tsx', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/lib/date.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/lib/hashHue.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/src/lib/useDocumentTitle.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'CLAUDE.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'README.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'docs/GO_NOTES.md', LF will be replaced by CRLF the next time Git touches it
52f61df docs: document product page API, Go map idioms, mark phase 4 done
18a74c3 feat(frontend): full product page with seller offer comparison
cfa6465 feat(backend): activation guides, region notes and related products for the product page
4c6e85d docs: document search API and design, Go testing and string idioms, mark phase 3 done
```

</details>

Phase 4 (product page) is finished and committed in three commits on `main`. I haven't pushed: pushing to `main` deploys to the live site, so I'm leaving that to you.

**How I checked it:** Go tests and `go vet` pass, the TypeScript build passes, and I called both endpoints on a local API. I also looked at screenshots of the real page in a desktop and a phone-sized window. I didn't test clicking through the page (the tabs and the "See the activation guide" link), so that's worth a quick look.

### What's on the page now (laid out like the Eneba reference)
- **Breadcrumbs:** Store › type › product name. The type link opens the store already filtered to that type.
- **Top section:** the cover, the title, and three short points:
  - **Region:** where the key can be activated.
  - **Platform:** where to redeem it, with a link that opens the activation guide tab and scrolls to it.
  - **Digital key:** what the buyer receives.
- **Price box:** the best price, the discount and how much you save, who sells it, and a "Compare N offers" link down to the offer list. It stays in view while you scroll on desktop and sits under the title on phones.
- **Offer comparison:** the cheapest offer is shown first and highlighted. Each other seller shows how much more it costs than the best price ("+€0.90 vs best price"). Every row has the seller's rating and stock, with "Only N left" when stock is 5 or fewer. Sellers have no logos, so they get a coloured circle with their initials.
- **Tabs:** Description and Activation guide (the guide is a numbered list of steps). They work with the keyboard as well as the mouse.
- **Other information:** platform, region, type, genre and release date.
- **"You might also like":** loads separately from the rest of the page, so a slow or failed request doesn't hold anything up.

### Backend
- **Product details** now also return a one-line region note and the activation steps for the product's platform. The wording lives in the backend (new file [guides.go](backend/internal/catalog/guides.go)), so the frontend doesn't hard-code any text about platforms or regions.
  - Steam gift cards get their own steps, because Steam redeems wallet codes in a different place than game keys.
  - A test fails if someone adds a platform or region without this text.
- **New endpoint `GET /api/products/{slug}/related`** returns up to 8 similar products that are in stock.
  - Each product scores one point for each of type, genre and platform that matches, plus how similar the names are (0 to 1). Ties go to the better-selling product.
  - I tried it against the seed data before writing it. For example, the Elden Ring expansion page shows Elden Ring and Elden Ring Nightreign, and the Steam €20 gift card page shows the other Steam gift cards first.

### Decisions to note
- **No buy or add-to-cart buttons yet.** The cart arrives in phase 6, and the rule is no buttons that don't work. The price box and offer rows have room for them.
- **Left out:** image galleries, reviews and payment-method logos. The seed has no images, reviews are out of scope, and the logos would just be marketing.
- **Two small changes outside the page:**
  - Opening a new page now starts at the top. Before, clicking a related product at the bottom left you at the bottom of the next product.
  - The browser tab shows the product name.

### Running it
Nothing new to set up: run `go run ./cmd/api` and `npm run dev`, then open any product from the store. There's already an API running on :8080, which I think is yours. It's still running the old code, so restart it to get the new endpoints.

Should I push `main` now, which deploys phase 4 to Vercel and Render?
