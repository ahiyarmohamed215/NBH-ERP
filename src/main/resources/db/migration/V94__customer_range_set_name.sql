ALTER TABLE customer_range_sets ADD COLUMN name VARCHAR(120) NULL;
UPDATE customer_range_sets SET name = set_code WHERE name IS NULL;
