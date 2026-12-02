CREATE TABLE delivery_invoice_outcomes (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    delivery_id BIGINT NOT NULL,
    invoice_id BIGINT NOT NULL,
    outcome VARCHAR(20) NOT NULL,
    record_version BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6),
    created_by VARCHAR(50),
    updated_by VARCHAR(50),
    CONSTRAINT uq_delivery_invoice_outcome UNIQUE (delivery_id, invoice_id),
    CONSTRAINT fk_outcome_delivery FOREIGN KEY (delivery_id) REFERENCES deliveries(id),
    CONSTRAINT fk_outcome_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id)
);
