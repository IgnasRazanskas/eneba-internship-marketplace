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

CREATE TABLE offers (
    id              bigserial PRIMARY KEY,
    product_id      bigint NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    seller_id       bigint NOT NULL REFERENCES sellers (id) ON DELETE CASCADE,
    price_cents     bigint NOT NULL CHECK (price_cents > 0),
    old_price_cents bigint CHECK (old_price_cents IS NULL OR old_price_cents > price_cents), -- set = "deal"
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (product_id, seller_id)               -- one offer per seller per product
);
CREATE INDEX offers_seller_idx ON offers (seller_id);

CREATE TABLE orders (
    id          bigserial PRIMARY KEY,
    user_id     bigint      NOT NULL REFERENCES users (id),
    status      text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
    total_cents bigint      NOT NULL CHECK (total_cents >= 0),
    created_at  timestamptz NOT NULL DEFAULT now(),
    paid_at     timestamptz
);
CREATE INDEX orders_user_idx ON orders (user_id, created_at DESC);

CREATE TABLE order_items (
    id               bigserial PRIMARY KEY,
    order_id         bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    offer_id         bigint NOT NULL REFERENCES offers (id),
    unit_price_cents bigint NOT NULL CHECK (unit_price_cents > 0), -- price snapshot at purchase time
    quantity         int    NOT NULL CHECK (quantity > 0)
);
CREATE INDEX order_items_order_idx ON order_items (order_id);
CREATE INDEX order_items_offer_idx ON order_items (offer_id);

CREATE TABLE product_keys (
    id            bigserial PRIMARY KEY,
    offer_id      bigint NOT NULL REFERENCES offers (id) ON DELETE CASCADE,
    code          text   NOT NULL UNIQUE,
    status        text   NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'sold')),
    order_item_id bigint REFERENCES order_items (id),
    -- a sold key must belong to an order item, an available one must not
    CHECK ((status = 'sold') = (order_item_id IS NOT NULL))
);
-- Partial index: "available keys of offer X" is the hot query (stock counts, checkout).
CREATE INDEX product_keys_available_idx ON product_keys (offer_id) WHERE status = 'available';
CREATE INDEX product_keys_order_item_idx ON product_keys (order_item_id);

CREATE TABLE banners (
    id        bigserial PRIMARY KEY,
    title     text    NOT NULL,
    subtitle  text    NOT NULL DEFAULT '',
    cta_label text    NOT NULL,
    link_url  text    NOT NULL,                  -- internal app path, e.g. /store?type=gift_card
    image_url text,                              -- NULL = gradient background
    position  int     NOT NULL,
    active    boolean NOT NULL DEFAULT true
);

CREATE TABLE homepage_blocks (
    id       bigserial PRIMARY KEY,
    position int     NOT NULL,
    type     text    NOT NULL,                   -- e.g. hero_banner, best_sellers, deals
    title    text    NOT NULL DEFAULT '',
    config   jsonb   NOT NULL DEFAULT '{}',      -- per-type settings, e.g. {"limit": 10}
    enabled  boolean NOT NULL DEFAULT true
);

-- One row per product with the numbers every listing needs:
-- the cheapest offer that still has keys, how many offers have stock, and units sold in paid orders.
-- Out-of-stock products have NULL min_price_cents.
CREATE VIEW product_listing AS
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
      AND EXISTS (SELECT 1 FROM product_keys k WHERE k.offer_id = o.id AND k.status = 'available')
    ORDER BY o.price_cents, o.id
    LIMIT 1
) cheapest ON true
LEFT JOIN LATERAL (
    SELECT count(*) AS offer_count
    FROM offers o
    WHERE o.product_id = p.id
      AND EXISTS (SELECT 1 FROM product_keys k WHERE k.offer_id = o.id AND k.status = 'available')
) stock ON true
LEFT JOIN LATERAL (
    SELECT sum(oi.quantity) AS units_sold
    FROM order_items oi
    JOIN offers o  ON o.id = oi.offer_id
    JOIN orders od ON od.id = oi.order_id
    WHERE o.product_id = p.id
      AND od.status = 'paid'
) sales ON true;
