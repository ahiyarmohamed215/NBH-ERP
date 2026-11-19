-- V64__add_pilot_public_id_columns.sql
-- Step 3.2: Expand phase for pilot entities (invoices, products, customers)
-- Adds nullable public_id columns with unique constraints.
-- Existing records have NULL initially, which is permitted in a UNIQUE index under MySQL InnoDB and H2.

ALTER TABLE invoices ADD COLUMN public_id VARCHAR(32) NULL AFTER id;
CREATE UNIQUE INDEX uk_invoices_public_id ON invoices (public_id);

ALTER TABLE products ADD COLUMN public_id VARCHAR(32) NULL AFTER id;
CREATE UNIQUE INDEX uk_products_public_id ON products (public_id);

ALTER TABLE customers ADD COLUMN public_id VARCHAR(32) NULL AFTER id;
CREATE UNIQUE INDEX uk_customers_public_id ON customers (public_id);
