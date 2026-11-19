ALTER TABLE sales_returns ADD COLUMN delivery_id BIGINT NULL;
ALTER TABLE sales_returns ADD CONSTRAINT fk_sales_return_delivery FOREIGN KEY (delivery_id) REFERENCES deliveries(id);
CREATE INDEX idx_sales_return_delivery ON sales_returns(delivery_id,invoice_id);

CREATE TABLE delivery_return_drafts (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 delivery_id BIGINT NOT NULL,
 customer_id BIGINT NOT NULL,
 submitted_version BIGINT NULL,
 batch_reference VARCHAR(36) NULL,
 record_version BIGINT NOT NULL DEFAULT 0,
 created_at DATETIME(6) NOT NULL,
 updated_at DATETIME(6) NULL,
 created_by VARCHAR(50) NULL,
 updated_by VARCHAR(50) NULL,
 CONSTRAINT uk_delivery_return_customer UNIQUE(delivery_id,customer_id),
 CONSTRAINT fk_return_draft_delivery FOREIGN KEY(delivery_id) REFERENCES deliveries(id),
 CONSTRAINT fk_return_draft_customer FOREIGN KEY(customer_id) REFERENCES customers(id)
);
CREATE TABLE delivery_return_draft_lines (
 draft_id BIGINT NOT NULL,
 line_order INT NOT NULL,
 invoice_item_id BIGINT NOT NULL,
 quantity DECIMAL(19,3) NOT NULL,
 condition_type VARCHAR(20) NOT NULL,
 reason VARCHAR(200) NOT NULL,
 PRIMARY KEY(draft_id,line_order),
 CONSTRAINT fk_return_draft_line FOREIGN KEY(draft_id) REFERENCES delivery_return_drafts(id)
);
