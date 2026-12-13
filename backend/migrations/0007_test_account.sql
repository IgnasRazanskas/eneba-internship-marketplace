-- 0007: a shared test account, so reviewers can try checkout and order history without registering.
-- Its email and password are public on purpose: the sign-in page shows them (TEST_ACCOUNT in
-- frontend/src/config.ts). Payments run in Stripe test mode only, so nothing real can be bought with it.
--
--   email:    test@example.com   (example.com is reserved for documentation, nobody receives its mail)
--   password: keyhub-test
--
-- The hash is bcrypt (cost 10) of that password, the same format auth.HashPassword produces.
-- ON CONFLICT: if someone registered this email before the migration ran, leave that account alone.
INSERT INTO users (email, password_hash)
VALUES ('test@example.com', '$2a$10$oEOl4p1MZVlZzt5T2yKyMuCVbN7PS1TU0usDw6Y6NqXKrZoA.p4SW')
ON CONFLICT ((lower(email))) DO NOTHING;
