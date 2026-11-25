ALTER TABLE suppliers ADD COLUMN status_reason VARCHAR(1000) NULL;

-- Restore the latest supplier status reason from existing audit history.
UPDATE suppliers s
SET status_reason = (
    SELECT LEFT(SUBSTRING(a.details, LOCATE(': ', a.details) + 2), 1000)
    FROM audit_logs a
    WHERE a.id = (
        SELECT MAX(history.id) FROM audit_logs history
        WHERE history.action = 'SUPPLIER_STATUS'
          AND history.entity_name = 'Supplier'
          AND history.entity_id = s.supplier_code
    )
    AND LOCATE(': ', a.details) > 0
);
