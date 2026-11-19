-- V74__quotation_customer_address.sql
-- Add customer_address column to quotations table for walk-in and customer address tracking
ALTER TABLE quotations ADD COLUMN customer_address VARCHAR(255) NULL;
