-- Personal accounts are always legislators. Every agency, the secretariat included, signs in with
-- exactly one shared account, and the secretariat's account is the only administrator.
-- Existing secretariat or agency rows that break these rules are not converted; this migration
-- expects them to have been removed beforehand.

-- users cannot be rebuilt without cascading into its children, so the role column is replaced in
-- place as in 0007.
ALTER TABLE users ADD COLUMN permission_role_old TEXT;
UPDATE users SET permission_role_old = permission_role;
ALTER TABLE users DROP COLUMN permission_role;
ALTER TABLE users ADD COLUMN permission_role TEXT NOT NULL DEFAULT 'legislator'
  CHECK (
    permission_role IN ('legislator', 'secretariat_admin', 'agency')
    AND (permission_role = 'legislator') = (agency_id IS NULL)
  );
UPDATE users SET permission_role = permission_role_old;
ALTER TABLE users DROP COLUMN permission_role_old;

DROP INDEX users_agency_idx;
CREATE UNIQUE INDEX users_agency_account_idx ON users (agency_id) WHERE agency_id IS NOT NULL;
CREATE UNIQUE INDEX users_single_secretariat_idx ON users (permission_role)
  WHERE permission_role = 'secretariat_admin';
