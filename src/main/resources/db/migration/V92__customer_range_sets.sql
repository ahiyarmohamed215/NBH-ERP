CREATE TABLE IF NOT EXISTS customer_range_sets (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    set_code VARCHAR(30) NOT NULL UNIQUE,
    is_active BIT NOT NULL DEFAULT 0,
    status_reason VARCHAR(1000) NULL,
    deleted_at DATETIME NULL,
    purged_at DATETIME NULL,
    status_before_delete VARCHAR(20) NULL,
    active_before_delete BOOLEAN NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    created_by VARCHAR(50) NULL,
    updated_at DATETIME(6) NULL,
    updated_by VARCHAR(50) NULL,
    record_version BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

ALTER TABLE customer_range_configs ADD COLUMN range_set_id BIGINT NULL;
ALTER TABLE customer_range_configs ADD CONSTRAINT fk_crc_range_set FOREIGN KEY (range_set_id) REFERENCES customer_range_sets(id);

ALTER TABLE customer_range_configs DROP INDEX range_code;
ALTER TABLE customer_range_configs DROP INDEX uk_range_min_spend;

ALTER TABLE customer_range_configs ADD CONSTRAINT uk_crc_set_code UNIQUE (range_set_id, range_code);
ALTER TABLE customer_range_configs ADD CONSTRAINT uk_crc_set_spend UNIQUE (range_set_id, min_spend);

INSERT INTO customer_range_sets (set_code, is_active, created_at, created_by, record_version)
SELECT CONCAT('RNG-', YEAR(CURRENT_DATE), '-000001'), 1, CURRENT_TIMESTAMP(6), 'SYSTEM', 0
FROM DUAL
WHERE EXISTS (
    SELECT 1 FROM customer_range_configs
    WHERE range_code <> 'RANGE_0' AND deleted_at IS NULL AND draft = 0 AND is_active = 1
);

UPDATE customer_range_configs
SET range_set_id = (
    SELECT id FROM customer_range_sets
    WHERE set_code = CONCAT('RNG-', YEAR(CURRENT_DATE), '-000001')
    LIMIT 1
)
WHERE range_code <> 'RANGE_0' AND deleted_at IS NULL AND draft = 0 AND is_active = 1;

INSERT INTO document_sequences (year, current_sequence, prefix, document_type, created_at)
SELECT YEAR(CURRENT_DATE), 1, CONCAT('RNG-', YEAR(CURRENT_DATE), '-'), 'RNG', CURRENT_TIMESTAMP(6)
FROM DUAL
WHERE EXISTS (SELECT 1 FROM customer_range_sets)
  AND NOT EXISTS (
      SELECT 1 FROM document_sequences
      WHERE document_type = 'RNG' AND year = YEAR(CURRENT_DATE)
  );
