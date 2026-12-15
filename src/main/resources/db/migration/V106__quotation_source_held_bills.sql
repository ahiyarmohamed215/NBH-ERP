ALTER TABLE quotations
    ADD COLUMN source_held_bill_ids VARCHAR(2000) NULL,
    ADD COLUMN source_held_numbers TEXT NULL,
    ADD COLUMN discount_percent DECIMAL(5,2) NULL;

ALTER TABLE quotation_items
    MODIFY COLUMN quantity DECIMAL(15,2) NOT NULL,
    ADD COLUMN warehouse_id BIGINT NULL,
    ADD COLUMN warehouse_name VARCHAR(100) NULL,
    ADD COLUMN source_held_number VARCHAR(50) NULL,
    ADD CONSTRAINT fk_quotation_item_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouses (id);
