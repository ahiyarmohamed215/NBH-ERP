package com.nbh.erp;
import com.nbh.erp.sales.dto.InvoicePacking;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.WarehousePacking;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class InvoicePackingTextTest {
 @Test void descriptionsSurviveWarehouseAndInvoiceRoundTrips(){
  var packing=new InvoicePacking(2,0,0,0,"Wrapped in foam");packing.validate();
  assertEquals(packing,WarehousePacking.from(packing).toDto());
  var invoice=new Invoice();packing.applyTo(invoice);assertEquals(packing,InvoicePacking.from(invoice));
  var total=InvoicePacking.sum(java.util.List.of(packing,new InvoicePacking(1,0,0,0,"Wooden crate")));
  assertEquals(3,total.boxes());assertEquals("Wrapped in foam; Wooden crate",total.othersText());
 }
}
