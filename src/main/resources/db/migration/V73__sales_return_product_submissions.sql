ALTER TABLE sales_returns ADD COLUMN submission_reference VARCHAR(36) NULL;
CREATE INDEX idx_sales_return_submission ON sales_returns(submission_reference);
