package com.nbh.erp;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import com.nbh.erp.pdf.service.PdfGenerationService;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.salesreturn.repository.CreditAllocationRepository;
import com.nbh.erp.customer.entity.Customer;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class InvoicePdfStatusTest {
 @ParameterizedTest @ValueSource(strings={"COMPLETED","PAID","PARTIAL","VOIDED","CANCELLED"})
 void generatedPdfShowsCustomerFacingInvoiceStatus(String status) throws Exception {
  var invoices=mock(InvoiceRepository.class);
  var service=new PdfGenerationService(invoices,mock(CreditAllocationRepository.class),null,null,null,null,null);
  org.springframework.test.util.ReflectionTestUtils.setField(service,"companyName","Test Company");
  org.springframework.test.util.ReflectionTestUtils.setField(service,"companyAddress","Test Address");
  org.springframework.test.util.ReflectionTestUtils.setField(service,"companyPhone","0770000000");
  org.springframework.test.util.ReflectionTestUtils.setField(service,"currencySymbol","LKR");
  var invoice=Invoice.builder().id(1L).invoiceNumber("INV-STATUS").status(status).invoiceDate(java.time.LocalDate.of(2026,11,5))
    .netTotal(new java.math.BigDecimal("100")).returnedAmount(new java.math.BigDecimal("30")).paidAmount(new java.math.BigDecimal("20")).balanceAmount(new java.math.BigDecimal("50"))
    .customer(Customer.builder().id(1L).customerCode("CUS1").name("Invoice customer").isActive(true).build()).items(new java.util.ArrayList<>()).build();
  when(invoices.findById(1L)).thenReturn(java.util.Optional.of(invoice));
  try(var reader=new PdfReader(service.generateInvoicePdf(1L))){
   var extractor=new PdfTextExtractor(reader);String text="";for(int page=1;page<=reader.getNumberOfPages();page++)text+=extractor.getTextFromPage(page);
   assertTrue(text.contains("STATUS: "+(status.equals("VOIDED") || status.equals("CANCELLED")?"CANCELLED":"CREATED")),text);
   assertTrue(text.contains("Returns deducted from this invoice"),text);
   assertTrue(text.contains("30.00"),text);
   assertFalse(text.contains("No sales returns applied"),text);
   assertFalse(text.contains("STATUS: COMPLETED"));assertFalse(text.contains("STATUS: VOIDED"));
  }
 }
}
