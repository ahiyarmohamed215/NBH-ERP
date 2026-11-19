package com.nbh.erp;
import com.nbh.erp.sales.dto.*;
import com.nbh.erp.sales.entity.*;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.pdf.service.PdfGenerationService;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.Test;
import java.util.*;
import java.math.BigDecimal;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class InvoiceWarehouseBreakdownTest {
 static BigDecimal n(String value){return new BigDecimal(value);}
 static Warehouse wh(long id){return Warehouse.builder().id(id).code("WH-"+id).name("Warehouse "+id).build();}
 static Invoice bill(long id,String number){return Invoice.builder().id(id).heldNumber(number).status("MERGED").warehouse(wh(1)).customer(Customer.builder().id(1L).name("Auto House").customerCode("CUS-01").address("Main Street").isActive(true).build()).invoiceDate(java.time.LocalDate.of(2026,11,1)).items(new ArrayList<>()).warehousePacking(new HashMap<>()).build();}
 static void line(Invoice bill,long id,long warehouse,String name,String quantity,String price,String total){bill.getItems().add(InvoiceItem.builder().id(id).invoice(bill).warehouse(wh(warehouse)).product(Product.builder().id(id).name(name).sku("SKU-"+id).build()).quantity(n(quantity)).unitPrice(n(price)).discountRate(n("10")).discountAmount(BigDecimal.ZERO).totalPrice(n(total)).build());}
 static List<Invoice> sources(){
  var a=bill(10,"HLD-A");line(a,1,1,"Product Alpha","2","10","18");line(a,2,2,"Product Beta","1","10","9");a.setSubtotal(n("27"));a.setDiscountAmount(n("3"));a.setNetTotal(n("24"));a.getWarehousePacking().put(1L,new WarehousePacking(2,1,0,0));a.getWarehousePacking().put(2L,new WarehousePacking(1,0,0,0));new InvoicePacking(3,1,0,0).applyTo(a);
  var b=bill(11,"HLD-B");line(b,3,1,"Product Gamma","1","10","10");b.setSubtotal(n("10"));b.setNetTotal(n("10"));b.getWarehousePacking().put(1L,new WarehousePacking(3,0,0,0));new InvoicePacking(3,0,0,0).applyTo(b);
  return List.of(a,b);
 }
 @Test void groupsEachSourceBillByWarehouseWithoutLosingDiscountsOrPacking(){
  var rows=InvoiceWarehouseSection.from(sources());assertEquals(3,rows.size());assertEquals(java.time.LocalDate.of(2026,11,1),rows.getFirst().billDate());assertEquals(List.of(1L,1L,2L),rows.stream().map(InvoiceWarehouseSection::warehouseId).toList());assertEquals(List.of("HLD-A","HLD-B","HLD-A"),rows.stream().map(InvoiceWarehouseSection::billNumber).toList());
  assertEquals(0,n("34").compareTo(rows.stream().map(InvoiceWarehouseSection::total).reduce(BigDecimal.ZERO,BigDecimal::add)));assertEquals(0,n("3").compareTo(rows.stream().map(InvoiceWarehouseSection::billDiscount).reduce(BigDecimal.ZERO,BigDecimal::add)));
  assertEquals(new InvoicePacking(6,1,0,0),InvoicePacking.sum(rows.stream().map(InvoiceWarehouseSection::packing).toList()));assertEquals(0,n("10").compareTo(rows.getFirst().items().getFirst().getDiscountRate()));
 }
 @Test void olderMultiWarehouseBillDoesNotInventPackingSplits(){var bill=sources().getFirst();bill.getWarehousePacking().clear();for(var row:InvoiceWarehouseSection.from(List.of(bill))){assertNull(row.packing());assertEquals(new InvoicePacking(3,1,0,0),row.billPacking());}}
 @Test void printedInvoiceHasWarehouseBillDiscountAndPackingBreakdown() throws Exception {
  var sources=sources();var invoice=bill(99,"unused");invoice.setHeldNumber(null);invoice.setInvoiceNumber("INV-WAREHOUSE");invoice.setStatus("COMPLETED");invoice.setSubtotal(n("37"));invoice.setDiscountAmount(n("6"));invoice.setCashDiscountAmount(n("0.78"));invoice.setNetTotal(n("30.22"));invoice.setBalanceAmount(n("30.22"));new InvoicePacking(6,1,0,0).applyTo(invoice);
  var repository=mock(InvoiceRepository.class);when(repository.findById(99L)).thenReturn(Optional.of(invoice));when(repository.findByMergedInvoiceId(99L)).thenReturn(sources);
  var credits=mock(com.nbh.erp.salesreturn.repository.CreditAllocationRepository.class);
  var service=new PdfGenerationService(repository,credits,null,null,null,null,null);
  for(var entry:Map.of("companyName","NBH Warehouse & Distribution","companyAddress","Colombo","companyPhone","0111234567","currencySymbol","LKR").entrySet())org.springframework.test.util.ReflectionTestUtils.setField(service,entry.getKey(),entry.getValue());
  invoice.setDiscountAmount(n("3"));invoice.setCashDiscountAmount(BigDecimal.ZERO);
  try(var zeroReader=new PdfReader(service.generateInvoicePdf(99L))){var text=new StringBuilder();var extractor=new PdfTextExtractor(zeroReader);for(int page=1;page<=zeroReader.getNumberOfPages();page++)text.append(extractor.getTextFromPage(page));assertTrue(text.toString().contains("No sales returns applied"));assertTrue(text.toString().contains("Sales Return Deduction:"));assertTrue(text.toString().contains("Overall invoice discount:"));assertTrue(text.toString().contains("Cash Discount:"));assertTrue(text.toString().contains("0.00"));}
  invoice.setDiscountAmount(n("6"));invoice.setCashDiscountAmount(n("0.78"));
  var sourceReturn=com.nbh.erp.salesreturn.entity.SalesReturn.builder().returnNumber("SR-PRINT").build();
  var note=com.nbh.erp.salesreturn.entity.CreditNote.builder().creditNoteNumber("CN-PRINT").salesReturn(sourceReturn).build();
  var allocation=new com.nbh.erp.salesreturn.entity.CreditAllocation();allocation.setCreditNote(note);allocation.setAmount(n("10"));
  when(credits.findByInvoiceIdAndReversedFalseOrderByIdAsc(99L)).thenReturn(List.of(allocation));
  byte[] pdf=service.generateInvoicePdf(99L);
  String directory=System.getProperty("invoice.print.previewDir");if(directory!=null){var path=java.nio.file.Path.of(directory);java.nio.file.Files.createDirectories(path);java.nio.file.Files.write(path.resolve("merged-warehouse-invoice.pdf"),pdf);}
  try(var reader=new PdfReader(pdf)){var text=new StringBuilder();var extractor=new PdfTextExtractor(reader);for(int page=1;page<=reader.getNumberOfPages();page++)text.append(extractor.getTextFromPage(page));var value=text.toString();for(var expected:List.of("INV-WAREHOUSE","Warehouse 1","Warehouse 2","HLD-A","HLD-B","Product Alpha","Product Beta","Product Gamma","Line Subtotal","Billed Date: 2026-11-01","Line Discount","Overall invoice discount","Cash Discount:","OVERALL PACKING COUNT","30.22","SALES RETURNS","SR-PRINT","CN-PRINT","Sales Return Deduction:","Total After Sales Returns:","20.22"))assertTrue(value.contains(expected),expected);assertTrue(value.indexOf("Warehouse 1")<value.indexOf("Warehouse 2"));assertTrue(value.indexOf("OVERALL PACKING COUNT")>value.indexOf("Warehouse 2"));}
 }
}
