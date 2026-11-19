ALTER TABLE sales_returns ADD COLUMN carry_forward_credit BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sales_returns ADD COLUMN retained_payment_credit DECIMAL(19,2) NOT NULL DEFAULT 0;
ALTER TABLE sales_returns ADD COLUMN rejected_delivery_id BIGINT NULL;
ALTER TABLE sales_returns ADD CONSTRAINT fk_sr_rejected_delivery FOREIGN KEY (rejected_delivery_id) REFERENCES deliveries(id);
CREATE INDEX ix_sr_rejected_delivery ON sales_returns(rejected_delivery_id);
UPDATE sales_returns SET carry_forward_credit = TRUE WHERE delivery_id IS NULL AND invoice_id IN (SELECT id FROM invoices WHERE deferred_return_credit_amount > 0);
UPDATE sales_returns SET retained_payment_credit = COALESCE((SELECT n.amount FROM credit_notes n WHERE n.sales_return_id=sales_returns.id),0) WHERE carry_forward_credit=FALSE AND return_type='CREDIT_NOTE';
