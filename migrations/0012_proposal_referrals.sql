-- A proposal is referred (付委) by scheduling it into committee meetings, and the same proposal
-- may also be in 大會 meetings, so it no longer carries a committee of its own.
DROP INDEX proposals_committee_session_idx;
ALTER TABLE proposals DROP COLUMN committee_id;
