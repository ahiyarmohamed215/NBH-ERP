package com.nbh.erp;

import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.customerrange.service.CustomerRangeService;
import com.nbh.erp.common.exception.BusinessException;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.data.domain.PageRequest;
import java.math.BigDecimal;
import java.time.YearMonth;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest @Transactional
class CustomerRangeDashboardTest {
 @Autowired CustomerRangeService service;
 @Autowired EntityManager em;
 @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
 @Test void dashboardPersistsMonthlySummariesAndSynchronizationRecalculatesExistingTotals(){
  var month=YearMonth.parse(service.getCurrentYearMonth());
  var customer=Customer.builder().customerCode("RANGE-LOAD-TEST").name("Range dashboard customer").isActive(true).build();em.persist(customer);
  var warehouse=Warehouse.builder().code("RANGE-TEST-WH").name("Warehouse").build();em.persist(warehouse);
  var invoice=Invoice.builder().invoiceNumber("RANGE-COMPLETED").customer(customer).warehouse(warehouse).invoiceDate(month.atDay(1)).netTotal(new BigDecimal("100000")).originalHeldTotal(new BigDecimal("100000")).originalHeldSentAt(month.atDay(1).atStartOfDay()).reviewedAt(month.atDay(1).atStartOfDay()).status("STOCK_ADJUSTED").build();em.persist(invoice);
  em.persist(Invoice.builder().invoiceNumber("RANGE-HELD").customer(customer).warehouse(warehouse).invoiceDate(month.atDay(1)).netTotal(new BigDecimal("200000")).status("HELD").build());em.flush();
  var dashboard=service.getManagerDashboard(month.toString(),null,null,"RANGE-LOAD-TEST",PageRequest.of(0,25));em.flush();
  assertEquals(1,dashboard.getCustomers().size());
  var deletedSameName=Customer.builder().customerCode("RANGE-LOAD-DEL").name("Range dashboard customer").isActive(true).build();
  deletedSameName.setDeletedAt(java.time.LocalDateTime.now());
  deletedSameName.setIsActive(false);
  em.persist(deletedSameName);em.flush();
  assertEquals(1,service.getManagerDashboard(month.toString(),null,null,"Range dashboard customer",PageRequest.of(0,25)).getCustomers().size());
  var progress=dashboard.getCustomers().getFirst();assertEquals(customer.getId(),progress.getCustomerId());
  assertEquals(0,new BigDecimal("95000").compareTo(progress.getMonthlyPurchases()));assertEquals("RANGE_1",progress.getCurrentRangeCode());
  assertEquals(0,new BigDecimal("55000").compareTo(progress.getRemainingAmount()));
  invoice.setNetTotal(new BigDecimal("120000"));invoice.setOriginalHeldTotal(new BigDecimal("120000"));em.flush();service.synchronizeMonth(month.toString());em.flush();
  var refreshed=service.getManagerDashboard(month.toString(),null,null,"RANGE-LOAD-TEST",PageRequest.of(0,25)).getCustomers().getFirst();
  assertEquals(0,new BigDecimal("114000").compareTo(refreshed.getMonthlyPurchases()));assertEquals(0,new BigDecimal("36000").compareTo(refreshed.getRemainingAmount()));
  invoice.setStatus("CANCELLED");em.flush();service.synchronizeMonth(month.toString());em.flush();
  assertEquals("RANGE_0",service.getManagerDashboard(month.toString(),null,null,"RANGE-LOAD-TEST",PageRequest.of(0,25)).getCustomers().getFirst().getCurrentRangeCode());
 }
 @Test void reviewedBillsUseStageDiscountsThenFullMonthlyReturnsCountOnceAfterMerge() {
  var month=YearMonth.parse(service.getCurrentYearMonth());
  var customer=Customer.builder().customerCode("RANGE-FORMULA").name("Monthly formula").isActive(true).build();em.persist(customer);
  var warehouse=Warehouse.builder().code("RANGE-FORMULA-WH").name("Warehouse").build();em.persist(warehouse);
  var merged=Invoice.builder().invoiceNumber("FORMULA-MERGED").customer(customer).warehouse(warehouse).invoiceDate(month.atDay(2)).netTotal(new BigDecimal("10000")).status("COMPLETED").build();em.persist(merged);
  for(int i=0;i<10;i++) {
   var bill=Invoice.builder().invoiceNumber("FORMULA-"+i).heldNumber("H-FORMULA-"+i).customer(customer).warehouse(warehouse).invoiceDate(month.atDay(1)).netTotal(new BigDecimal("10000")).originalHeldTotal(new BigDecimal("15000")).reviewedAt(month.atDay(1).atStartOfDay()).status(i==0?"MERGED":"STOCK_ADJUSTED").build();
   if(i==0)bill.setMergedInvoiceId(merged.getId());em.persist(bill);
  }
  for(String status:java.util.List.of("HELD","YET_TO_PRINT","SENT_TO_WAREHOUSE","CANCELLED","VOIDED")) {
   var bill=Invoice.builder().invoiceNumber("FORMULA-EXCLUDE-"+status).customer(customer).warehouse(warehouse).invoiceDate(month.atDay(1)).netTotal(new BigDecimal("999999")).originalHeldTotal(new BigDecimal("999999")).originalHeldSentAt(month.atDay(1).atStartOfDay()).status(status).build();em.persist(bill);
  }
  var approved=com.nbh.erp.salesreturn.entity.SalesReturn.builder().returnNumber("FORMULA-RETURN").invoice(merged).warehouse(warehouse).customer(customer).returnDate(month.atDay(3)).status("APPROVED").totalAmount(new BigDecimal("6000")).build();em.persist(approved);
  em.persist(com.nbh.erp.salesreturn.entity.CreditNote.builder().creditNoteNumber("FORMULA-APPLIED").salesReturn(approved).customer(customer).issueDate(month.atDay(3)).amount(new BigDecimal("6000")).appliedAmount(new BigDecimal("6000")).status("APPLIED").build());
  em.persist(com.nbh.erp.salesreturn.entity.SalesReturn.builder().returnNumber("FORMULA-LEGACY-RETURN").invoice(merged).warehouse(warehouse).customer(customer).returnDate(month.atDay(3)).status("COMPLETED").totalAmount(new BigDecimal("4000")).build());
  em.persist(com.nbh.erp.salesreturn.entity.SalesReturn.builder().returnNumber("FORMULA-REJECTED-RETURN").invoice(merged).warehouse(warehouse).customer(customer).returnDate(month.atDay(3)).status("REJECTED").totalAmount(new BigDecimal("40000")).build());
  em.persist(com.nbh.erp.salesreturn.entity.SalesReturn.builder().returnNumber("FORMULA-DRAFT-RETURN").invoice(merged).warehouse(warehouse).customer(customer).returnDate(month.atDay(3)).status("DRAFT").totalAmount(new BigDecimal("40000")).build());
  em.persist(com.nbh.erp.salesreturn.entity.SalesReturn.builder().returnNumber("FORMULA-OLD-RETURN").invoice(merged).warehouse(warehouse).customer(customer).returnDate(month.minusMonths(1).atDay(3)).status("COMPLETED").totalAmount(new BigDecimal("40000")).build());em.flush();
  var result=service.getCustomerProgress(customer.getId(),null,month.toString());
  assertEquals(10,result.getInvoiceCount());assertEquals(10,result.getReviewedBills().size());
  assertEquals(new BigDecimal("100000.00"),result.getReviewedBillTotal());
  assertEquals(new BigDecimal("10000.00"),result.getSalesReturns());
  assertEquals(new BigDecimal("85500.00"),result.getAmountAfterReturns());
  assertEquals(new BigDecimal("4500.00"),result.getCashDiscountAmount());
  assertEquals(new BigDecimal("10000.00"),result.getInvoiceBillTotal());
  assertEquals(new BigDecimal("10000.00"),result.getInvoiceNetTotal());
  assertEquals(new BigDecimal("90000.00"),result.getWarehouseReviewBillTotal());
  assertEquals(new BigDecimal("85500.00"),result.getWarehouseReviewNetTotal());
  assertEquals(new BigDecimal("85500.00"),result.getMonthlyPurchases());
  assertEquals(new BigDecimal("64500.00"),result.getRemainingAmount());
  assertEquals(new BigDecimal("10000"),merged.getNetTotal(),"Range adjustments must not change invoice totals");
  var dashboard=service.getManagerDashboard(month.toString(),null,null,"RANGE-FORMULA",PageRequest.of(0,25));
  assertEquals(new BigDecimal("85500.00"),dashboard.getCustomers().getFirst().getMonthlyPurchases());
  merged.setStatus("VOIDED");em.flush();
  assertEquals(9,service.getCustomerProgress(customer.getId(),null,month.toString()).getInvoiceCount());
  em.persist(com.nbh.erp.salesreturn.entity.SalesReturn.builder().returnNumber("FORMULA-EXCESS-RETURN").invoice(merged).warehouse(warehouse).customer(customer).returnDate(month.atDay(3)).status("COMPLETED").totalAmount(new BigDecimal("200000")).build());em.flush();
  var zero=service.getCustomerProgress(customer.getId(),null,month.toString());
  assertEquals(new BigDecimal("0.00"),zero.getMonthlyPurchases());assertEquals(new BigDecimal("4500.00"),zero.getCashDiscountAmount());
  assertEquals(new BigDecimal("0.00"),service.getCustomerProgress(customer.getId(),null,month.plusMonths(1).toString()).getMonthlyPurchases());
 }
 @Test void invalidSyncMonthIsRejected(){assertThrows(BusinessException.class,()->service.synchronizeMonth("invalid-month"));}
 @Test @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
 void concurrentDashboardLoadsCreateOnlyOneSummary() throws Exception {
  var tx=new org.springframework.transaction.support.TransactionTemplate(transactions);
  Long customerId=tx.execute(status->{var c=Customer.builder().customerCode("RANGE-CONCURRENT").name("Concurrent dashboard customer").build();em.persist(c);service.getActiveRanges();em.flush();return c.getId();});
  var executor=java.util.concurrent.Executors.newFixedThreadPool(2);
  try {
   var start=new java.util.concurrent.CountDownLatch(1);
   java.util.concurrent.Callable<Long> load=()->{start.await();return service.getManagerDashboard(service.getCurrentYearMonth(),null,null,"RANGE-CONCURRENT",PageRequest.of(0,25)).getTotalElements();};
   var first=executor.submit(load);var second=executor.submit(load);start.countDown();
   assertEquals(1L,first.get(30,java.util.concurrent.TimeUnit.SECONDS));assertEquals(1L,second.get(30,java.util.concurrent.TimeUnit.SECONDS));
   Long count=tx.execute(status->em.createQuery("select count(s) from CustomerMonthlySummary s where s.customer.id = :id",Long.class).setParameter("id",customerId).getSingleResult());assertEquals(1L,count);
  } finally {executor.shutdownNow();tx.executeWithoutResult(status->{em.createQuery("delete from CustomerMonthlySummary s where s.customer.id = :id").setParameter("id",customerId).executeUpdate();em.remove(em.find(Customer.class,customerId));});}
 }
}
