-- Only thread IDs are frozen. Deleting a comment still removes its text.
CREATE TABLE review_batches (
  id TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL,
  base_version INTEGER NOT NULL,
  comment_ids TEXT NOT NULL,
  instructions TEXT,
  state TEXT NOT NULL CHECK (state IN ('queued','running','ready','needs_input','failed','accepted','cancelled')),
  created_at INTEGER NOT NULL,
  claim_id TEXT,
  token_id TEXT,
  client TEXT,
  lease_until INTEGER,
  message TEXT,
  result_version INTEGER,
  closed_at INTEGER,
  closed_by TEXT
);
CREATE UNIQUE INDEX review_active ON review_batches(artifact_id) WHERE closed_at IS NULL;
CREATE UNIQUE INDEX review_result ON review_batches(artifact_id, result_version) WHERE result_version IS NOT NULL;
CREATE INDEX review_inbox ON review_batches(requested_by, created_at) WHERE closed_at IS NULL;
