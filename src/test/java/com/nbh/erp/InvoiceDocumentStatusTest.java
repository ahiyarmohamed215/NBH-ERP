package com.nbh.erp;
import com.nbh.erp.sales.service.InvoiceDocumentStatus;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class InvoiceDocumentStatusTest {
 @Test void printedInvoicesUseCreatedAndCancelledWithoutExposingAccountingCodes(){
  for(String value:new String[]{"COMPLETED","PAID","PARTIAL","CREATED","INVOICE_CREATED"," completed ",""})assertEquals("CREATED",InvoiceDocumentStatus.label(value));
  for(String value:new String[]{"VOIDED","CANCELLED","CANCELED","INVOICE_CANCELLED"})assertEquals("CANCELLED",InvoiceDocumentStatus.label(value));
  assertEquals("CREATED",InvoiceDocumentStatus.label(null));assertEquals("STOCK ADJUSTED",InvoiceDocumentStatus.label("STOCK_ADJUSTED"));
 }
}
