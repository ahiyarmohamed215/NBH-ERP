ALTER TABLE customer_groups ADD COLUMN status VARCHAR(20) NULL;
UPDATE customer_groups SET status = CASE WHEN is_active = FALSE THEN 'INACTIVE' ELSE 'ACTIVE' END WHERE status IS NULL;
