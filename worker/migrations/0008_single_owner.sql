-- Single owner guard (owner decision 7 Dec 2026).
--
-- The product has exactly one OWNER account. The API already refuses to create
-- a second one, and this partial unique index is the database-level backstop so
-- a manual D1 console edit cannot create a second owner either.

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_single_owner
  ON admin(role) WHERE role = 'OWNER';
