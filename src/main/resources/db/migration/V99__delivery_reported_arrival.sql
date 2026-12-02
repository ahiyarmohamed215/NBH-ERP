ALTER TABLE deliveries
    ADD COLUMN reported_arrival_time DATETIME(6) NULL,
    ADD COLUMN arrival_remarks VARCHAR(1000) NULL;
