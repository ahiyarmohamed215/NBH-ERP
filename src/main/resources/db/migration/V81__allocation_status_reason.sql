ALTER TABLE product_staff_quotas ADD COLUMN status_reason VARCHAR(1000) NULL;

-- Restore the most recent reason already recorded by allocation status changes.
UPDATE product_staff_quotas q
SET status_reason = (
    SELECT LEFT(SUBSTRING(a.details, LOCATE(': ', a.details) + 2), 1000)
    FROM audit_logs a
    WHERE a.id = (
        SELECT MAX(history.id) FROM audit_logs history
        WHERE history.action = 'ALLOCATION_STATUS'
          AND history.entity_name = 'ProductStaffQuota'
          AND history.entity_id = CONCAT('', q.id)
    )
    AND LOCATE(': ', a.details) > 0
);
