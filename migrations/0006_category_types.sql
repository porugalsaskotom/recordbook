ALTER TABLE categories
ADD COLUMN category_type TEXT NOT NULL DEFAULT 'mixed'
CHECK (category_type IN ('categories', 'objects', 'mixed'));

UPDATE categories SET category_type = 'categories' WHERE id = 1;
UPDATE categories SET category_type = 'objects' WHERE id IN (2, 3);
