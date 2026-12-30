-- Personal stars an account places on artifacts across any workspace.
-- Permanent artifact purge cascades here via FOREIGN KEY (artifact_id) REFERENCES artifacts(id) ON DELETE CASCADE.
CREATE TABLE artifact_stars (
  user_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  starred_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, artifact_id)
);

CREATE INDEX artifact_stars_by_user ON artifact_stars(user_id, starred_at DESC, artifact_id);
