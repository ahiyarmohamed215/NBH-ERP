ALTER TABLE delivery_collections
    ADD COLUMN settle_previous_outstanding BOOLEAN NOT NULL DEFAULT FALSE;
