-- Passkeys a user has bound to their account, one row per authenticator. Better Auth's passkey
-- plugin reads and writes this table; the credential's public key is all it needs to check a
-- sign-in, so nothing secret is stored here.
CREATE TABLE auth_passkeys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT,
  public_key TEXT NOT NULL,
  credential_id TEXT NOT NULL UNIQUE,
  counter INTEGER NOT NULL,
  device_type TEXT NOT NULL,
  backed_up INTEGER NOT NULL,
  transports TEXT,
  aaguid TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX auth_passkeys_user_idx ON auth_passkeys (user_id);
