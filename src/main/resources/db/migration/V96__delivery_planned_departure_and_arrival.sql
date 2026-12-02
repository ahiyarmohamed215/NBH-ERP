ALTER TABLE deliveries
    ADD COLUMN planned_departure DATETIME NULL,
    ADD COLUMN planned_arrival DATETIME NULL;
