CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  parent_id INTEGER REFERENCES categories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS categories_parent_id ON categories(parent_id);

CREATE TABLE IF NOT EXISTS objects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  category_id INTEGER REFERENCES categories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS objects_category_id ON objects(category_id);

CREATE TABLE IF NOT EXISTS bot_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  chat_id TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  current_category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  pending_action TEXT,
  pending_target_id INTEGER
);
