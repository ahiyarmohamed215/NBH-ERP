CREATE TABLE password_reset_history (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    reset_status VARCHAR(20) NOT NULL,
    notes VARCHAR(255),
    occurred_at DATETIME(6) NOT NULL,
    CONSTRAINT fk_password_reset_history_user FOREIGN KEY (user_id) REFERENCES users(id),
    INDEX idx_password_reset_history_user (user_id, occurred_at)
);
