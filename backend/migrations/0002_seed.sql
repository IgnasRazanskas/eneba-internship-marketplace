-- 0002: demo data. Deterministic thanks to setseed(), so every fresh database looks the same.
-- All keys are fake random strings. Prices are euro cents.

SELECT setseed(0.42);

-- ---------------------------------------------------------------------------------------------
-- Products (written by hand), plus two helper columns used only by this seed:
--   base_cents  = typical retail price, offers are priced around it
--   popularity  = 0..10, drives how many fake past sales a product gets (for "best sellers")
-- ---------------------------------------------------------------------------------------------
CREATE TEMP TABLE seed_products (
    name         text,
    platform     text,
    region       text,
    type         text,
    genre        text,
    release_date date,
    base_cents   int,
    popularity   int
) ON COMMIT DROP;

INSERT INTO seed_products VALUES
-- games
('Elden Ring',                                   'steam',           'global',        'game', 'RPG',        '2022-02-25', 3999, 9),
('Elden Ring Nightreign',                        'steam',           'europe',        'game', 'RPG',        '2025-05-30', 3499, 7),
('Cyberpunk 2077',                               'steam',           'global',        'game', 'RPG',        '2020-12-10', 2999, 8),
('Baldur''s Gate 3',                             'steam',           'global',        'game', 'RPG',        '2023-08-03', 4999, 9),
('Red Dead Redemption 2',                        'steam',           'global',        'game', 'Action',     '2019-12-05', 2499, 8),
('Grand Theft Auto V Enhanced',                  'steam',           'global',        'game', 'Action',     '2025-03-04', 1499, 10),
('Hogwarts Legacy',                              'steam',           'europe',        'game', 'Adventure',  '2023-02-10', 3499, 6),
('The Witcher 3: Wild Hunt Complete Edition',    'steam',           'global',        'game', 'RPG',        '2016-08-30', 1299, 6),
('Stardew Valley',                               'steam',           'global',        'game', 'Simulation', '2016-02-26',  799, 7),
('Hades II',                                     'steam',           'global',        'game', 'Action',     '2025-09-25', 2499, 6),
('Counter-Strike 2 Prime Status Upgrade',        'steam',           'global',        'game', 'Shooter',    '2023-09-27', 1299, 7),
('Helldivers 2',                                 'steam',           'global',        'game', 'Shooter',    '2024-02-08', 2999, 7),
('Palworld',                                     'steam',           'global',        'game', 'Survival',   '2024-01-19', 2299, 5),
('Black Myth: Wukong',                           'steam',           'global',        'game', 'Action',     '2024-08-20', 4999, 6),
('Hollow Knight: Silksong',                      'steam',           'global',        'game', 'Platformer', '2025-09-04', 1999, 7),
('Minecraft: Java & Bedrock Edition',            'xbox',            'global',        'game', 'Survival',   '2011-11-18', 2999, 9),
('Sea of Thieves',                               'xbox',            'global',        'game', 'Adventure',  '2018-03-20', 2999, 4),
('Forza Horizon 5',                              'xbox',            'global',        'game', 'Racing',     '2021-11-09', 3999, 6),
('Halo Infinite Campaign',                       'xbox',            'north_america', 'game', 'Shooter',    '2021-12-08', 2999, 3),
('Starfield',                                    'xbox',            'europe',        'game', 'RPG',        '2023-09-06', 4999, 4),
('Microsoft Flight Simulator 2024',              'xbox',            'global',        'game', 'Simulation', '2024-11-19', 5999, 3),
('Indiana Jones and the Great Circle',           'xbox',            'europe',        'game', 'Adventure',  '2024-12-09', 5499, 4),
('God of War Ragnarök',                          'playstation',     'europe',        'game', 'Action',     '2022-11-09', 4999, 6),
('Marvel''s Spider-Man 2',                       'playstation',     'north_america', 'game', 'Action',     '2023-10-20', 5999, 5),
('Gran Turismo 7',                               'playstation',     'europe',        'game', 'Racing',     '2022-03-04', 3999, 4),
('Ghost of Tsushima Director''s Cut',            'playstation',     'global',        'game', 'Action',     '2021-08-20', 3499, 5),
('Astro Bot',                                    'playstation',     'europe',        'game', 'Platformer', '2024-09-06', 4999, 4),
('The Legend of Zelda: Tears of the Kingdom',    'nintendo',        'europe',        'game', 'Adventure',  '2023-05-12', 5999, 7),
('Mario Kart 8 Deluxe',                          'nintendo',        'europe',        'game', 'Racing',     '2017-04-28', 4999, 8),
('Super Mario Bros. Wonder',                     'nintendo',        'north_america', 'game', 'Platformer', '2023-10-20', 5499, 5),
('Animal Crossing: New Horizons',                'nintendo',        'europe',        'game', 'Simulation', '2020-03-20', 4999, 6),
('Pokémon Scarlet',                              'nintendo',        'global',        'game', 'RPG',        '2022-11-18', 5499, 5),
('EA SPORTS FC 26',                              'ea_app',          'global',        'game', 'Sports',     '2025-09-26', 5999, 8),
('Battlefield 6',                                'ea_app',          'global',        'game', 'Shooter',    '2025-10-10', 6999, 8),
('The Sims 4 Deluxe Party Edition',              'ea_app',          'global',        'game', 'Simulation', '2014-09-02', 1999, 4),
('Dead Space',                                   'ea_app',          'europe',        'game', 'Horror',     '2023-01-27', 3999, 3),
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
UPDATE seed_products SET offer_count = 2 + floor(random() * 4)::int;

INSERT INTO offers (product_id, seller_id, price_cents, old_price_cents)
SELECT product_id, seller_id, price_cents,
       CASE WHEN random() < 0.3
            THEN greatest(price_cents + 100, round(price_cents * (1.25 + random()) / 100) * 100 - 1)::bigint
       END
FROM (
    SELECT p.id AS product_id,
           s.id AS seller_id,
           greatest(99, round(sp.base_cents *
               CASE WHEN sp.type = 'gift_card' THEN 0.92 + random() * 0.16
                    ELSE 0.70 + random() * 0.45 END / 10) * 10 - 1)::bigint AS price_cents
    FROM seed_products sp
    JOIN products p ON p.slug = sp.slug
    CROSS JOIN LATERAL (
        SELECT id FROM sellers
        WHERE sp.offer_count > 0           -- references sp, so the random order is re-drawn per product
        ORDER BY random()
        LIMIT sp.offer_count
    ) s
) priced;

-- ---------------------------------------------------------------------------------------------
-- Key pool: 3-22 available keys per offer; ~8% of offers are sold out (0 keys).
-- ---------------------------------------------------------------------------------------------
INSERT INTO product_keys (offer_id, code)
SELECT o.id,
       upper(format('%s-%s-%s',
             substr(md5(o.id || '-' || n || '-a'), 1, 5),
             substr(md5(o.id || '-' || n || '-b'), 1, 5),
             substr(md5(o.id || '-' || n || '-c'), 1, 5)))
FROM offers o
CROSS JOIN LATERAL generate_series(1,
    CASE WHEN random() < 0.08 THEN 0 ELSE 3 + floor(random() * 20)::int END
    + (o.id * 0)                           -- references o, so the count is re-drawn per offer
) AS n;

-- ---------------------------------------------------------------------------------------------
-- Fake purchase history (so "best sellers" has data). Bought by a seed account that can never
-- log in: '!' is not a valid bcrypt hash, so no password matches it.
-- Ids are taken from the sequences up front so orders, items and sold keys can reference each other.
-- ---------------------------------------------------------------------------------------------
INSERT INTO users (email, password_hash) VALUES ('seed-buyer@example.invalid', '!no-login');

CREATE TEMP TABLE seed_sales ON COMMIT DROP AS
SELECT nextval(pg_get_serial_sequence('orders', 'id'))      AS order_id,
       nextval(pg_get_serial_sequence('order_items', 'id')) AS order_item_id,
       o.id                                                 AS offer_id,
       o.price_cents,
       CASE WHEN random() < 0.2 THEN 2 ELSE 1 END           AS quantity,
       now() - random() * interval '60 days'                AS created_at
FROM offers o
JOIN products p       ON p.id = o.product_id
JOIN seed_products sp ON sp.slug = p.slug
CROSS JOIN LATERAL generate_series(1, floor(random() * sp.popularity * 1.5)::int + (o.id * 0)) AS g;

INSERT INTO orders (id, user_id, status, total_cents, created_at, paid_at)
SELECT s.order_id, u.id, 'paid', s.price_cents * s.quantity, s.created_at, s.created_at
FROM seed_sales s
CROSS JOIN (SELECT id FROM users WHERE email = 'seed-buyer@example.invalid') u;

INSERT INTO order_items (id, order_id, offer_id, unit_price_cents, quantity)
SELECT order_item_id, order_id, offer_id, price_cents, quantity
FROM seed_sales;

INSERT INTO product_keys (offer_id, code, status, order_item_id)
SELECT s.offer_id,
       upper(format('%s-%s-%s',
             substr(md5(s.order_item_id || '-' || n || '-sold-a'), 1, 5),
             substr(md5(s.order_item_id || '-' || n || '-sold-b'), 1, 5),
             substr(md5(s.order_item_id || '-' || n || '-sold-c'), 1, 5))),
       'sold',
       s.order_item_id
FROM seed_sales s
CROSS JOIN LATERAL generate_series(1, s.quantity) AS n;

-- ---------------------------------------------------------------------------------------------
-- Homepage content: banners for the hero block, and the block layout itself.
-- ---------------------------------------------------------------------------------------------
INSERT INTO banners (title, subtitle, cta_label, link_url, position) VALUES
('Top games, lower prices',        'Compare offers from verified sellers and get your key instantly.', 'Browse games',        '/store?type=game',         1),
('Gift cards for every platform',  'Steam, PlayStation, Xbox and Nintendo wallets, topped up in seconds.', 'Browse gift cards', '/store?type=gift_card',    2),
('Game Pass, PS Plus and more',    'Subscriptions at the best prices on the market.',                   'Browse subscriptions', '/store?type=subscription', 3);

INSERT INTO homepage_blocks (position, type, title, config) VALUES
(1, 'hero_banner',  '',             '{}'),
(2, 'best_sellers', 'Best sellers', '{"limit": 10}'),
(3, 'deals',        'Hot deals',    '{"limit": 10}');
