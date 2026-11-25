ALTER TABLE prns ADD COLUMN status_reason VARCHAR(1000) NULL;

-- Restore the latest reason already recorded for each purchase return.
UPDATE prns p
SET status_reason = (
    SELECT LEFT(SUBSTRING(a.details, LOCATE(': ', a.details) + 2), 1000)
    FROM audit_logs a
    WHERE a.id = (
        SELECT MAX(history.id) FROM audit_logs history
        WHERE history.action = 'PRN_STATUS'
          AND history.entity_name = 'PurchaseReturn'
          AND history.entity_id = p.prn_number
    )
    AND LOCATE(': ', a.details) > 0
);
