ALTER TABLE payments ADD COLUMN source_invoice_id BIGINT;
ALTER TABLE payments ADD COLUMN source_payment_number VARCHAR(50);
ALTER TABLE payments ADD COLUMN collected_amount DECIMAL(15,2);

ALTER TABLE payments
    ADD CONSTRAINT fk_payment_source_invoice
    FOREIGN KEY (source_invoice_id) REFERENCES invoices(id);

CREATE INDEX idx_payment_source_invoice ON payments(source_invoice_id);
