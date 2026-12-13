-- 0005: homepage layout. Adds the "New releases" block (its data comes from products.release_date,
-- see internal/blocks/newreleases) after the blocks seeded in 0002.
--
-- The layout is data: reorder blocks by changing position, hide one with enabled = false, all without
-- a deploy. Each block's config is read by that block type only; product rows take {"limit": n}.

INSERT INTO homepage_blocks (position, type, title, config) VALUES
(4, 'new_releases', 'New releases', '{"limit": 10}');
