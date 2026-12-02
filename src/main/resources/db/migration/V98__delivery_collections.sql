CREATE TABLE delivery_collections (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    delivery_id BIGINT NOT NULL,
    invoice_id BIGINT NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    method VARCHAR(30) NOT NULL,
    reference VARCHAR(100),
    recorded_at DATETIME(6) NOT NULL,
    record_version BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6),
    created_by VARCHAR(50),
    updated_by VARCHAR(50),
    CONSTRAINT fk_collection_delivery FOREIGN KEY (delivery_id) REFERENCES deliveries(id),
    CONSTRAINT fk_collection_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id),
    INDEX idx_collection_delivery (delivery_id, id)
);
