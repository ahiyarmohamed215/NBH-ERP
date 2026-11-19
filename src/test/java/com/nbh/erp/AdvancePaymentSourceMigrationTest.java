package com.nbh.erp;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

import java.math.BigDecimal;
import java.sql.DriverManager;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AdvancePaymentSourceMigrationTest {
    @Test
    void migrationAddsFieldsThatStoreTheRealOverpaymentSource() throws Exception {
        try (var db = DriverManager.getConnection("jdbc:h2:mem:advance-source;MODE=MySQL", "sa", "");
             var sql = db.createStatement()) {
            sql.execute("create table invoices(id bigint primary key)");
            sql.execute("create table payments(id bigint primary key, invoice_id bigint, customer_id bigint, payment_number varchar(50), amount decimal(15,2), payment_method varchar(30), payment_date date, status varchar(30), payment_type varchar(30), notes varchar(500), constraint fk_payment_invoice foreign key(invoice_id) references invoices(id))");
            sql.execute("insert into invoices(id) values(7)");
            ScriptUtils.executeSqlScript(db, new ClassPathResource("db/migration/V71__advance_payment_source.sql"));
            sql.execute("insert into payments(id,invoice_id,customer_id,payment_number,amount,payment_method,payment_date,status,payment_type,notes,source_invoice_id,source_payment_number,collected_amount) values(11,null,3,'ADV-11',25,'CASH','2026-11-14','COMPLETED','ADVANCE','Excess collection retained as customer advance',7,'PAY-10',120)");

            try (var rows = sql.executeQuery("select source_invoice_id, source_payment_number, collected_amount from payments where id=11")) {
                rows.next();
                assertEquals(7L, rows.getLong(1));
                assertEquals("PAY-10", rows.getString(2));
                assertEquals(0, new BigDecimal("120.00").compareTo(rows.getBigDecimal(3)));
            }
        }
    }
}
