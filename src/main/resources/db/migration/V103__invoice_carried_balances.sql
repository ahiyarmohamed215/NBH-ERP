ALTER TABLE invoices ADD COLUMN carried_to_invoice_id BIGINT NULL;
CREATE INDEX idx_inv_carried_to ON invoices(carried_to_invoice_id);

ALTER TABLE payments ADD COLUMN carried_to_invoice_id BIGINT NULL;
CREATE INDEX idx_pmt_carried_to ON payments(carried_to_invoice_id);

CREATE TABLE invoice_carried_balances (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    target_invoice_id BIGINT NOT NULL,
    entry_type VARCHAR(20) NOT NULL,
    source_invoice_id BIGINT NULL,
    source_payment_id BIGINT NULL,
    document_number VARCHAR(50) NOT NULL,
    document_date DATE NULL,
    source_invoice_number VARCHAR(50) NULL,
    source_invoice_date DATE NULL,
    amount DECIMAL(19, 2) NOT NULL,
    INDEX idx_icb_target (target_invoice_id),
    INDEX idx_icb_source_inv (source_invoice_id),
    INDEX idx_icb_source_pmt (source_payment_id)
);
