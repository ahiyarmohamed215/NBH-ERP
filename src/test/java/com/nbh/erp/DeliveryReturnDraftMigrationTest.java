package com.nbh.erp;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import java.sql.DriverManager;
import static org.junit.jupiter.api.Assertions.*;
class DeliveryReturnDraftMigrationTest {
 @Test void createsDeliveryReferencesAndOneSharedDraftPerCustomerTrip() throws Exception {
  try(var db=DriverManager.getConnection("jdbc:h2:mem:delivery-return-migration;MODE=MySQL","sa","");var sql=db.createStatement()) {
   sql.execute("create table deliveries(id bigint primary key)");sql.execute("create table customers(id bigint primary key)");sql.execute("create table products(id bigint primary key)");
   sql.execute("create table sales_returns(id bigint primary key,invoice_id bigint)");
   ScriptUtils.executeSqlScript(db,new ClassPathResource("db/migration/V66__delivery_linked_sales_return_drafts.sql"));
   ScriptUtils.executeSqlScript(db,new ClassPathResource("db/migration/V70__rejected_return_products.sql"));
   sql.execute("insert into deliveries values(1)");sql.execute("insert into customers values(1)");sql.execute("insert into products values(42)");
   sql.execute("insert into delivery_return_drafts(delivery_id,customer_id,created_at) values(1,1,current_timestamp)");
   assertThrows(java.sql.SQLException.class,()->sql.execute("insert into delivery_return_drafts(delivery_id,customer_id,created_at) values(1,1,current_timestamp)"));
   sql.execute("insert into delivery_return_draft_lines(draft_id,line_order,invoice_item_id,quantity,condition_type,reason) values(1,0,10,2.500,'DAMAGED','Broken')");
   sql.execute("insert into delivery_return_draft_lines(draft_id,line_order,invoice_item_id,product_id,quantity,condition_type,reason) values(1,1,null,42,1.000,'REJECTED','No invoice')");
   sql.execute("insert into sales_returns(id,invoice_id,delivery_id) values(1,20,1)");
  }
 }
}
