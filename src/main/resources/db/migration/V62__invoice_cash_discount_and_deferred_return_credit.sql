ALTER TABLE invoices ADD COLUMN cash_discount_amount DECIMAL(19,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN deferred_return_credit_amount DECIMAL(19,2) NOT NULL DEFAULT 0;
