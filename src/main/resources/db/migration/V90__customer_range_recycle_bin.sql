ALTER TABLE customer_range_configs ADD COLUMN status_reason VARCHAR(1000) NULL;
ALTER TABLE customer_range_configs ADD COLUMN deleted_at DATETIME NULL;
ALTER TABLE customer_range_configs ADD COLUMN purged_at DATETIME NULL;
ALTER TABLE customer_range_configs ADD COLUMN status_before_delete VARCHAR(20) NULL;
ALTER TABLE customer_range_configs ADD COLUMN active_before_delete BOOLEAN NULL;
