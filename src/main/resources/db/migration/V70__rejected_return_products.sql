ALTER TABLE delivery_return_draft_lines MODIFY COLUMN invoice_item_id BIGINT NULL;
ALTER TABLE delivery_return_draft_lines ADD COLUMN product_id BIGINT NULL;
ALTER TABLE delivery_return_draft_lines ADD CONSTRAINT fk_return_draft_product FOREIGN KEY (product_id) REFERENCES products(id);
