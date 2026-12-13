-- 0006: product cards get an "Add to cart" button, which adds one key of the cheapest in-stock offer.
-- The listing view now also says which offer that is and how many keys it has.
-- Same view as in 0004; CREATE OR REPLACE VIEW may only add columns at the end, so they go after units_sold.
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
    COALESCE(sales.units_sold, 0)  AS units_sold,
    cheapest.id                  AS best_offer_id,     -- NULL when out of stock
    cheapest.stock               AS best_offer_stock
FROM products p
LEFT JOIN LATERAL (
    SELECT o.id, o.price_cents, o.old_price_cents, sellable.stock
    FROM offers o
    JOIN LATERAL (SELECT count(*) AS stock FROM sellable_keys k WHERE k.offer_id = o.id) sellable ON true
    WHERE o.product_id = p.id
      AND sellable.stock > 0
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
