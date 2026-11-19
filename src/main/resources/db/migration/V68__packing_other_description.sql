ALTER TABLE invoices ADD COLUMN packing_others_text VARCHAR(1000) NULL;
ALTER TABLE invoice_warehouse_packing ADD COLUMN others_text VARCHAR(1000) NULL;
