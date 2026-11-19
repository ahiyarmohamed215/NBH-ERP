package com.nbh.erp;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import java.sql.DriverManager;
import static org.junit.jupiter.api.Assertions.*;
class SalesReturnCancellationMigrationTest {
 @Test void migratesCarryForwardAndRetainedCreditWithoutLosingDeliveryReference() throws Exception {
  try(var db=DriverManager.getConnection("jdbc:h2:mem:return-cancellation-migration;MODE=MySQL","sa","");var sql=db.createStatement()) {
   sql.execute("create table deliveries(id bigint primary key)");sql.execute("insert into deliveries values(1)");
   sql.execute("create table invoices(id bigint primary key,deferred_return_credit_amount decimal(19,2))");sql.execute("insert into invoices values(1,20),(2,0)");
   sql.execute("create table sales_returns(id bigint primary key,invoice_id bigint,delivery_id bigint,return_type varchar(30))");sql.execute("insert into sales_returns values(1,1,null,'CREDIT_NOTE'),(2,2,1,'CREDIT_NOTE')");
   sql.execute("create table credit_notes(id bigint primary key,sales_return_id bigint,amount decimal(19,2))");sql.execute("insert into credit_notes values(1,1,20),(2,2,10)");
   ScriptUtils.executeSqlScript(db,new ClassPathResource("db/migration/V69__return_cancellation_and_rejected_delivery.sql"));
   try(var row=sql.executeQuery("select carry_forward_credit,retained_payment_credit from sales_returns where id=1")){assertTrue(row.next());assertTrue(row.getBoolean(1));assertEquals(0,row.getBigDecimal(2).signum());}
   try(var row=sql.executeQuery("select carry_forward_credit,retained_payment_credit,delivery_id from sales_returns where id=2")){assertTrue(row.next());assertFalse(row.getBoolean(1));assertEquals(0,new java.math.BigDecimal("10").compareTo(row.getBigDecimal(2)));assertEquals(1,row.getLong(3));}
   sql.execute("update sales_returns set rejected_delivery_id=1 where id=2");
   assertThrows(java.sql.SQLException.class,()->sql.execute("update sales_returns set rejected_delivery_id=999 where id=2"));
  }
 }
}
