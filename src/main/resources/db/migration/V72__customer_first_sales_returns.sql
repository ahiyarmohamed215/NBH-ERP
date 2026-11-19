-- Rejected goods can be registered for a customer without inventing an invoice or warehouse.
-- Monetary returns continue to require an original invoice in SalesReturnService.
ALTER TABLE sales_returns MODIFY COLUMN invoice_id BIGINT NULL;
ALTER TABLE sales_returns MODIFY COLUMN warehouse_id BIGINT NULL;
