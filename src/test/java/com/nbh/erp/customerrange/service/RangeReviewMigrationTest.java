package com.nbh.erp.customerrange.service;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import java.sql.DriverManager;
import static org.junit.jupiter.api.Assertions.*;

class RangeReviewMigrationTest {
    @Test void existingReviewedBillsKeepAvailableDatesAndUnreviewedBillsRemainUnqualified() throws Exception {
        try(var connection=DriverManager.getConnection("jdbc:h2:mem:range-review-migration;MODE=MySQL","sa","");var sql=connection.createStatement()) {
            sql.execute("create table invoices(id bigint primary key,customer_id bigint,invoice_date date,status varchar(30),reviewed_at datetime(6))");
            sql.execute("insert into invoices values(1,1,'2026-11-30','STOCK_ADJUSTED','2026-12-01 00:00:00'),(2,1,'2026-11-30','MERGED',null),(3,1,'2026-11-30','SENT_TO_WAREHOUSE',null)");
            ScriptUtils.executeSqlScript(connection,new ClassPathResource("db/migration/V65__first_warehouse_review_for_customer_ranges.sql"));
            try(var rows=sql.executeQuery("select first_reviewed_at from invoices order by id")) {
                assertTrue(rows.next());assertEquals("2026-12-01T00:00",rows.getTimestamp(1).toLocalDateTime().toString());
                assertTrue(rows.next());assertEquals("2026-11-30T00:00",rows.getTimestamp(1).toLocalDateTime().toString());
                assertTrue(rows.next());assertNull(rows.getTimestamp(1));
            }
        }
    }
}
