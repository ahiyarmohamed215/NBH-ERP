ALTER TABLE customer_range_configs ADD COLUMN draft BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE customer_range_configs MODIFY COLUMN name VARCHAR(100) NULL;
ALTER TABLE customer_range_configs MODIFY COLUMN min_spend DECIMAL(38,2) NULL;
