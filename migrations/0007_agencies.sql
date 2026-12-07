-- Agencies submit proposals in their own name; each agency user belongs to exactly one agency.
CREATE TABLE agencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users ADD COLUMN agency_id INTEGER REFERENCES agencies (id) ON DELETE RESTRICT;
CREATE INDEX users_agency_idx ON users (agency_id);

-- Rebuilding users would drop the table, and that cascades into cosponsors and memberships. The
-- role column carries only its own CHECK, so it is replaced in place with the wider one instead.
ALTER TABLE users ADD COLUMN permission_role_old TEXT;
UPDATE users SET permission_role_old = permission_role;
ALTER TABLE users DROP COLUMN permission_role;
ALTER TABLE users ADD COLUMN permission_role TEXT NOT NULL DEFAULT 'legislator'
  CHECK (
    permission_role IN ('legislator', 'secretariat_admin', 'agency')
    AND (permission_role = 'agency') = (agency_id IS NOT NULL)
  );
UPDATE users SET permission_role = permission_role_old;
ALTER TABLE users DROP COLUMN permission_role_old;

-- The agency is recorded when the proposal is submitted, so it stays if its submitter moves on.
ALTER TABLE proposals ADD COLUMN agency_id INTEGER REFERENCES agencies (id) ON DELETE RESTRICT;
CREATE INDEX proposals_agency_idx ON proposals (agency_id);
