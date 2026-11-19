-- V67__quotation_valid_until_datetime.sql
-- Change valid_until column from DATE to DATETIME to support date and time for customer quotations

ALTER TABLE quotations MODIFY COLUMN valid_until DATETIME NULL;
