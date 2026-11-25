package com.nbh.erp;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import java.sql.DriverManager;
import static org.junit.jupiter.api.Assertions.*;
class PrnStatusReasonMigrationTest {
 @Test void restoresLatestStatusReasonWithoutChangingReturnReason() throws Exception {
  String url="jdbc:h2:mem:prn-status-reason;MODE=MySQL;DB_CLOSE_DELAY=-1";
  try(var c=DriverManager.getConnection(url,"sa","");var sql=c.createStatement()) {
   sql.execute("create table prns(id bigint primary key,prn_number varchar(50),reason varchar(255))");
   sql.execute("insert into prns values(1,'PRN-001','Damaged packaging'),(2,'PRN-002','Wrong item')");
   sql.execute("create table audit_logs(id bigint primary key,action varchar(50),entity_name varchar(100),entity_id varchar(100),details varchar(2000))");
   sql.execute("insert into audit_logs values(1,'PRN_STATUS','PurchaseReturn','PRN-001','DRAFT -> PROCESSED: First reason'),(2,'PRN_STATUS','PurchaseReturn','PRN-001','PROCESSED -> CANCELLED: Duplicate: supplier confirmed'),(3,'OTHER','PurchaseReturn','PRN-001','Unrelated')");
  }
  var flyway=Flyway.configure().locations("classpath:db/migration").dataSource(url,"sa","").baselineOnMigrate(true).baselineVersion("82").target("83").load();
  assertEquals(1,flyway.migrate().migrationsExecuted);assertEquals(0,flyway.migrate().migrationsExecuted);
  try(var c=DriverManager.getConnection(url,"sa","");var sql=c.createStatement();var rows=sql.executeQuery("select status_reason,reason from prns order by id")) {
   assertTrue(rows.next());assertEquals("Duplicate: supplier confirmed",rows.getString(1));assertEquals("Damaged packaging",rows.getString(2));assertTrue(rows.next());assertNull(rows.getString(1));
  }
 }
}
