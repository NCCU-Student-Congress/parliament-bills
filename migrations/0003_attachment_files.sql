-- Uploaded files live in R2 under attachments/<key>. A row without a proposal_attachments
-- reference is either a fresh upload or awaiting removal.
CREATE TABLE attachment_files (
  key TEXT PRIMARY KEY,
  file_name TEXT NOT NULL CHECK (length(trim(file_name)) > 0),
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  uploaded_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX attachment_files_created_at_idx ON attachment_files (created_at);

-- SQLite cannot relax a NOT NULL column, so the table is rebuilt to hold either a URL or a file.
CREATE TABLE proposal_attachments_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_id INTEGER NOT NULL REFERENCES proposals (id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  url TEXT CHECK (url IS NULL OR length(trim(url)) > 0),
  file_key TEXT UNIQUE REFERENCES attachment_files (key),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((url IS NULL) <> (file_key IS NULL)),
  UNIQUE (proposal_id, url)
);

INSERT INTO proposal_attachments_new (id, proposal_id, name, url, created_at)
SELECT id, proposal_id, name, url, created_at FROM proposal_attachments;

DROP TABLE proposal_attachments;
ALTER TABLE proposal_attachments_new RENAME TO proposal_attachments;
