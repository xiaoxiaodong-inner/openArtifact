-- Temporary objects have a separate lifetime. Keep their cleanup rows even if a token or workspace disappears.
CREATE TABLE direct_uploads (
  id TEXT PRIMARY KEY,
  ticket_hash TEXT NOT NULL,
  user_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  artifact_id TEXT,
  base_version INTEGER,
  format TEXT NOT NULL CHECK (format IN ('html', 'directory')),
  state TEXT NOT NULL CHECK (state IN ('pending', 'receiving', 'ready', 'finishing')),
  expires_at INTEGER NOT NULL
);
CREATE INDEX direct_uploads_owner ON direct_uploads(user_id, expires_at);
CREATE INDEX direct_uploads_expiry ON direct_uploads(expires_at);
