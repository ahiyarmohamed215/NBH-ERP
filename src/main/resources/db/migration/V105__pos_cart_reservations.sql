CREATE TABLE pos_cart_reservations (
    id BIGINT NOT NULL AUTO_INCREMENT,
    session_id VARCHAR(64) NOT NULL,
    user_id BIGINT NOT NULL,
    username VARCHAR(50) NOT NULL,
    warehouse_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    quantity DECIMAL(38,2) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_pos_cart_res_session_wh_prod UNIQUE (session_id, warehouse_id, product_id),
    CONSTRAINT fk_pos_cart_res_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_pos_cart_res_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouses (id),
    CONSTRAINT fk_pos_cart_res_product FOREIGN KEY (product_id) REFERENCES products (id)
) ENGINE=InnoDB;

CREATE INDEX idx_pos_cart_res_expires ON pos_cart_reservations (expires_at);
CREATE INDEX idx_pos_cart_res_user ON pos_cart_reservations (user_id);
CREATE INDEX idx_pos_cart_res_wh_prod ON pos_cart_reservations (warehouse_id, product_id);
