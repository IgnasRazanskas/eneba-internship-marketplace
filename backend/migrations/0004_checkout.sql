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
) stock ON true
LEFT JOIN LATERAL (
    SELECT sum(oi.quantity) AS units_sold
    FROM order_items oi
    JOIN offers o  ON o.id = oi.offer_id
    JOIN orders od ON od.id = oi.order_id
    WHERE o.product_id = p.id
      AND od.status = 'paid'
) sales ON true;

-- Orders: pending → paid, or pending → cancelled (buyer left the payment page, or it expired)
-- or failed (the payment couldn't be started, or the keys sold out before a late payment arrived).
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
    CHECK (status IN ('pending', 'paid', 'cancelled', 'failed'));

-- The Stripe Checkout session paying for the order, and its hosted payment page (to resume paying).
ALTER TABLE orders ADD COLUMN stripe_session_id text UNIQUE;
ALTER TABLE orders ADD COLUMN checkout_url text;
