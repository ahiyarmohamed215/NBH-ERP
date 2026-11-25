ALTER TABLE users ADD COLUMN reset_temporary_password_ciphertext VARCHAR(1024) NULL;
ALTER TABLE password_reset_history ADD COLUMN temporary_password_ciphertext VARCHAR(1024) NULL;
