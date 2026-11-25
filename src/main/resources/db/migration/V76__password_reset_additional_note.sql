ALTER TABLE users ADD COLUMN password_reset_additional_note VARCHAR(200) NULL;
ALTER TABLE password_reset_history ADD COLUMN additional_note VARCHAR(200) NULL;
