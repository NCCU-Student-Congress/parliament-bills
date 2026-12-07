-- Minutes record an optional discussion next to each decision.
ALTER TABLE meeting_proposal_decisions ADD COLUMN discussion TEXT NOT NULL DEFAULT '';
ALTER TABLE meeting_agenda_entries ADD COLUMN discussion TEXT;
