-- Removing an account archives it instead: it can no longer sign in, but everything it proposed
-- or signed stays. Accounts with records are never deleted, because the foreign keys from
-- proposals and signatures cannot be relaxed without rebuilding proposals, whose drop would
-- cascade into every child table.
ALTER TABLE users ADD COLUMN archived_at TEXT;

-- Records keep the name shown when they were made, so renaming or archiving an account does not
-- rewrite history.
ALTER TABLE proposals ADD COLUMN proposer_name TEXT NOT NULL DEFAULT '';
UPDATE proposals
SET proposer_name = COALESCE(
  (SELECT name FROM agencies WHERE agencies.id = proposals.agency_id),
  (SELECT name FROM users WHERE users.id = proposals.proposer_id)
);

ALTER TABLE proposal_cosponsors ADD COLUMN cosponsor_name TEXT NOT NULL DEFAULT '';
UPDATE proposal_cosponsors
SET cosponsor_name = (SELECT name FROM users WHERE users.id = proposal_cosponsors.user_id);
