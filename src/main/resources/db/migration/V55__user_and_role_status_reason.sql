-- Add status_reason column to users and roles tables for audit and popup tracking
ALTER TABLE users ADD COLUMN status_reason VARCHAR(1000) NULL;
ALTER TABLE roles ADD COLUMN status_reason VARCHAR(1000) NULL;
