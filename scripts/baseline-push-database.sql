-- Run ONCE, only on a database whose tables were created by the old `drizzle-kit push`.
-- It records 0000_init as already applied, so `pnpm db:migrate` does not try to create the tables again.
-- First check that the database matches the schema: `pnpm exec drizzle-kit push` (without --force)
-- must report "No changes detected". See README, "Database changes".
BEGIN;
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);
INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
SELECT '03817f954a32fc6860978f53f2d34f55f8fd2f3c1271e0bde736d089a2d88e17', 1798555207486
WHERE NOT EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations);
COMMIT;
