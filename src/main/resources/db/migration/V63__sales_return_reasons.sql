CREATE TABLE sales_return_reasons (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(120) NOT NULL,
 normalized_name VARCHAR(120) NOT NULL UNIQUE,
 record_version BIGINT NOT NULL DEFAULT 0,
 created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 updated_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
 created_by VARCHAR(50),
 updated_by VARCHAR(50)
);
INSERT INTO sales_return_reasons (name,normalized_name) VALUES
 ('Damaged Product','damaged product'),
 ('Incorrect Item','incorrect item'),
 ('Excess Quantity','excess quantity'),
 ('Quality Issue','quality issue'),
 ('Other','other');
ALTER TABLE sales_return_items ADD COLUMN reason VARCHAR(200) NULL;
