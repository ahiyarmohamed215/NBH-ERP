-- Add status_reason column to products, warehouses, brands, and categories tables for status audit and popup view tracking
ALTER TABLE products ADD COLUMN status_reason VARCHAR(1000) NULL;
ALTER TABLE warehouses ADD COLUMN status_reason VARCHAR(1000) NULL;
ALTER TABLE brands ADD COLUMN status_reason VARCHAR(1000) NULL;
ALTER TABLE categories ADD COLUMN status_reason VARCHAR(1000) NULL;
