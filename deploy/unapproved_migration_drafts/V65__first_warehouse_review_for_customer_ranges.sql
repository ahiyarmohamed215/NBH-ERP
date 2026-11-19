ALTER TABLE invoices ADD COLUMN first_reviewed_at DATETIME(6) NULL;

-- Preserve the available review timestamp for existing records. Older reviewed
-- records without a review timestamp can only be dated using their bill date.
UPDATE invoices SET first_reviewed_at = reviewed_at WHERE reviewed_at IS NOT NULL;
UPDATE invoices SET first_reviewed_at = CAST(invoice_date AS DATETIME)
WHERE first_reviewed_at IS NULL AND status IN ('STOCK_ADJUSTED', 'MERGED');

CREATE INDEX idx_inv_first_review_customer ON invoices (first_reviewed_at, customer_id);
