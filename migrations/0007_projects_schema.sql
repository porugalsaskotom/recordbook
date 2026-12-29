-- 0007_projects_schema.sql
-- Migration from the original single-tree schema to projects + per-chat state.
-- This migration is specific to the existing Recordbook data model:
-- category 1 ("карты") becomes project 1; categories 2 and 3 become project roots.
-- Existing object IDs, names, category IDs and quantities are preserved.
-- Pending actions are intentionally cleared because the UI returns to the projects screen.

CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
  project_type TEXT NOT NULL CHECK(project_type IN ('collection', 'database')),
  UNIQUE(id, project_type)
);

INSERT INTO projects(id, name, project_type)
VALUES (1, 'карты', 'collection');

CREATE TABLE categories_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  parent_id INTEGER,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
  category_type TEXT NOT NULL CHECK(category_type IN ('categories', 'objects')),
  UNIQUE(id, project_id),
  FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY(parent_id, project_id) REFERENCES categories_new(id, project_id) ON DELETE CASCADE
);

INSERT INTO categories_new(id, project_id, parent_id, name, category_type)
SELECT id, 1, NULL, name, category_type
FROM categories
WHERE id IN (2, 3);

CREATE TABLE objects_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
  quantity INTEGER CHECK(quantity IS NULL OR quantity >= 1),
  UNIQUE(id, project_id),
  FOREIGN KEY(category_id, project_id) REFERENCES categories_new(id, project_id) ON DELETE CASCADE
);

INSERT INTO objects_new(id, project_id, category_id, name, quantity)
SELECT id, 1, category_id, name, quantity
FROM objects;

DROP TABLE objects;
DROP TABLE categories;

ALTER TABLE categories_new RENAME TO categories;
ALTER TABLE objects_new RENAME TO objects;

CREATE TABLE characteristics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
  selection_type TEXT NOT NULL CHECK(selection_type IN ('single', 'multiple')),
  UNIQUE(id, project_id),
  FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE characteristic_values (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  characteristic_id INTEGER NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
  UNIQUE(id, characteristic_id, project_id),
  FOREIGN KEY(characteristic_id, project_id)
    REFERENCES characteristics(id, project_id) ON DELETE CASCADE
);

CREATE TABLE object_characteristic_values (
  object_id INTEGER NOT NULL,
  characteristic_value_id INTEGER NOT NULL,
  characteristic_id INTEGER NOT NULL,
  project_id INTEGER NOT NULL,
  PRIMARY KEY(object_id, characteristic_value_id),
  FOREIGN KEY(object_id, project_id)
    REFERENCES objects(id, project_id) ON DELETE CASCADE,
  FOREIGN KEY(characteristic_value_id, characteristic_id, project_id)
    REFERENCES characteristic_values(id, characteristic_id, project_id) ON DELETE CASCADE
);

CREATE TABLE user_state (
  chat_id TEXT PRIMARY KEY,
  main_message_id INTEGER,
  actions_message_id INTEGER,
  current_project_id INTEGER,
  current_category_id INTEGER,
  current_object_id INTEGER,
  screen TEXT NOT NULL,
  selected_characteristic_id INTEGER,
  selected_value_id INTEGER,
  pending_action TEXT,
  pending_target_type TEXT,
  pending_target_id INTEGER
);

INSERT INTO user_state(chat_id, main_message_id, actions_message_id, screen)
SELECT chat_id, message_id, actions_message_id, 'projects'
FROM bot_state;

DROP TABLE bot_state;

CREATE TABLE navigation_history (
  chat_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  screen TEXT NOT NULL,
  project_id INTEGER,
  category_id INTEGER,
  object_id INTEGER,
  characteristic_id INTEGER,
  value_id INTEGER,
  PRIMARY KEY(chat_id, position),
  FOREIGN KEY(chat_id) REFERENCES user_state(chat_id) ON DELETE CASCADE
);

CREATE INDEX categories_project_parent_id
  ON categories(project_id, parent_id, id);
CREATE INDEX objects_category_quantity_name
  ON objects(category_id, quantity DESC, name COLLATE NOCASE, id);
CREATE INDEX characteristics_project_id
  ON characteristics(project_id, id);
CREATE INDEX characteristic_values_characteristic_id
  ON characteristic_values(characteristic_id, id);
CREATE INDEX ocv_characteristic_value_object
  ON object_characteristic_values(characteristic_id, characteristic_value_id, object_id);
CREATE INDEX ocv_object_characteristic
  ON object_characteristic_values(object_id, characteristic_id);
CREATE INDEX navigation_history_chat_position
  ON navigation_history(chat_id, position DESC);

CREATE TRIGGER projects_type_immutable
BEFORE UPDATE OF project_type ON projects
BEGIN
  SELECT RAISE(ABORT, 'project_type is immutable');
END;

CREATE TRIGGER categories_type_immutable
BEFORE UPDATE OF category_type ON categories
BEGIN
  SELECT RAISE(ABORT, 'category_type is immutable');
END;

CREATE TRIGGER categories_location_immutable
BEFORE UPDATE OF project_id, parent_id ON categories
WHEN NEW.project_id IS NOT OLD.project_id OR NEW.parent_id IS NOT OLD.parent_id
BEGIN
  SELECT RAISE(ABORT, 'category location is immutable');
END;

CREATE TRIGGER categories_parent_type_insert
BEFORE INSERT ON categories
WHEN NEW.parent_id IS NOT NULL
  AND (SELECT category_type FROM categories WHERE id = NEW.parent_id) <> 'categories'
BEGIN
  SELECT RAISE(ABORT, 'parent category must accept categories');
END;

CREATE TRIGGER categories_no_cycle
BEFORE UPDATE OF parent_id ON categories
WHEN NEW.parent_id IS NOT NULL
  AND (
    NEW.parent_id = NEW.id
    OR EXISTS (
      WITH RECURSIVE descendants(id) AS (
        SELECT id FROM categories WHERE parent_id = NEW.id
        UNION ALL
        SELECT c.id FROM categories c JOIN descendants d ON c.parent_id = d.id
      )
      SELECT 1 FROM descendants WHERE id = NEW.parent_id
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'category cycle is not allowed');
END;

CREATE TRIGGER objects_category_type_insert
BEFORE INSERT ON objects
WHEN (SELECT category_type FROM categories WHERE id = NEW.category_id) <> 'objects'
BEGIN
  SELECT RAISE(ABORT, 'category must accept objects');
END;

CREATE TRIGGER objects_category_type_update
BEFORE UPDATE OF category_id ON objects
WHEN (SELECT category_type FROM categories WHERE id = NEW.category_id) <> 'objects'
BEGIN
  SELECT RAISE(ABORT, 'category must accept objects');
END;

CREATE TRIGGER objects_location_immutable
BEFORE UPDATE OF project_id, category_id ON objects
WHEN NEW.project_id IS NOT OLD.project_id OR NEW.category_id IS NOT OLD.category_id
BEGIN
  SELECT RAISE(ABORT, 'object location is immutable');
END;

CREATE TRIGGER objects_project_type_insert
BEFORE INSERT ON objects
WHEN (
  (SELECT project_type FROM projects WHERE id = NEW.project_id) = 'collection'
  AND (NEW.quantity IS NULL OR NEW.quantity < 1)
) OR (
  (SELECT project_type FROM projects WHERE id = NEW.project_id) = 'database'
  AND NEW.quantity IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'quantity must match project type');
END;

CREATE TRIGGER objects_project_type_update
BEFORE UPDATE OF project_id, quantity ON objects
WHEN (
  (SELECT project_type FROM projects WHERE id = NEW.project_id) = 'collection'
  AND (NEW.quantity IS NULL OR NEW.quantity < 1)
) OR (
  (SELECT project_type FROM projects WHERE id = NEW.project_id) = 'database'
  AND NEW.quantity IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'quantity must match project type');
END;

CREATE TRIGGER characteristics_database_only
BEFORE INSERT ON characteristics
WHEN (SELECT project_type FROM projects WHERE id = NEW.project_id) <> 'database'
BEGIN
  SELECT RAISE(ABORT, 'characteristics require database project');
END;

CREATE TRIGGER characteristics_project_immutable
BEFORE UPDATE OF project_id ON characteristics
WHEN NEW.project_id IS NOT OLD.project_id
BEGIN
  SELECT RAISE(ABORT, 'characteristic project is immutable');
END;

CREATE TRIGGER characteristics_type_immutable
BEFORE UPDATE OF selection_type ON characteristics
BEGIN
  SELECT RAISE(ABORT, 'selection_type is immutable');
END;

CREATE TRIGGER characteristic_values_location_immutable
BEFORE UPDATE OF project_id, characteristic_id ON characteristic_values
WHEN NEW.project_id IS NOT OLD.project_id
  OR NEW.characteristic_id IS NOT OLD.characteristic_id
BEGIN
  SELECT RAISE(ABORT, 'characteristic value location is immutable');
END;

CREATE TRIGGER ocv_single_insert
BEFORE INSERT ON object_characteristic_values
WHEN (SELECT selection_type FROM characteristics WHERE id = NEW.characteristic_id) = 'single'
  AND EXISTS (
    SELECT 1 FROM object_characteristic_values
    WHERE object_id = NEW.object_id AND characteristic_id = NEW.characteristic_id
  )
BEGIN
  SELECT RAISE(ABORT, 'single characteristic accepts one value');
END;

CREATE TRIGGER ocv_single_update
BEFORE UPDATE OF object_id, characteristic_id, characteristic_value_id
ON object_characteristic_values
WHEN (SELECT selection_type FROM characteristics WHERE id = NEW.characteristic_id) = 'single'
  AND EXISTS (
    SELECT 1 FROM object_characteristic_values
    WHERE object_id = NEW.object_id
      AND characteristic_id = NEW.characteristic_id
      AND NOT (
        object_id = OLD.object_id
        AND characteristic_value_id = OLD.characteristic_value_id
      )
  )
BEGIN
  SELECT RAISE(ABORT, 'single characteristic accepts one value');
END;

INSERT INTO d1_migrations(name) VALUES ('0007_projects_schema.sql');
