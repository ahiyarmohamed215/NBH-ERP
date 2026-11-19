ALTER TABLE sales_returns ADD COLUMN batch_reference VARCHAR(36);
CREATE INDEX idx_sales_return_batch ON sales_returns(batch_reference);
