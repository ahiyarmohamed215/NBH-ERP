ALTER TABLE users ADD COLUMN password_reset_requested_at DATETIME(6) NULL;
ALTER TABLE password_reset_history ADD COLUMN requested_at DATETIME(6) NULL;
