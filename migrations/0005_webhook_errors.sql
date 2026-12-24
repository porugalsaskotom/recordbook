CREATE TABLE webhook_errors (
  update_id INTEGER PRIMARY KEY,
  update_type TEXT NOT NULL,
  callback_data TEXT,
  error_message TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX webhook_errors_created_at_idx ON webhook_errors(created_at);
