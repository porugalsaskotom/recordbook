CREATE TABLE IF NOT EXISTS telegram_updates (
  update_id INTEGER PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('processing', 'processed')),
  lease_until INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE INDEX IF NOT EXISTS telegram_updates_completed_at
  ON telegram_updates (completed_at)
  WHERE state = 'processed';
