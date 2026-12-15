package com.nbh.erp.sales.service;

import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.customerrange.repository.CustomerRangeConfigRepository;
import com.nbh.erp.customerrange.entity.CustomerRangeConfig;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customertarget.entity.CustomerTarget;
import com.nbh.erp.salesreturn.entity.SalesReturn;
import com.nbh.erp.salesreturn.repository.SalesReturnRepository;
import com.nbh.erp.customertarget.repository.CustomerTargetRepository;
import org.junit.jupiter.api.Test;
import java.math.*;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PosStaffPerformanceServiceTest {
    final InvoiceRepository invoices=mock(InvoiceRepository.class);
    final UserRepository users=mock(UserRepository.class);
    final CustomerRangeConfigRepository ranges=mock(CustomerRangeConfigRepository.class);
    final SalesReturnRepository credits=mock(SalesReturnRepository.class);
    final CustomerTargetRepository targets=mock(CustomerTargetRepository.class);
    final HeldOriginalsService originals=mock(HeldOriginalsService.class);
    final PosStaffPerformanceService service=new PosStaffPerformanceService(invoices,users,ranges,originals,
            Clock.fixed(Instant.parse("2026-11-20T12:00:00Z"),ZoneId.of("Asia/Colombo")),credits,targets);
    Invoice bill(long id,String author,long customer,int amount,String status) {
        var bill=Invoice.builder().id(id).customer(Customer.builder().id(customer).name("Customer "+customer).build())
                .invoiceDate(LocalDate.of(2026,11,20)).netTotal(BigDecimal.valueOf(amount)).originalHeldTotal(BigDecimal.valueOf(amount))
                .originalHeldSnapshot("saved").originalHeldCapturedAt(LocalDateTime.of(2026,11,20,9,0)).status(status).build();
        bill.setCreatedBy(author);bill.setCreatedAt(LocalDateTime.of(2026,11,20,9,0));
        if("STOCK_ADJUSTED".equals(status))bill.setFirstReviewedAt(LocalDateTime.of(2026,11,20,10,0));
        return bill;
    }
    void submitted(Invoice... bills) {when(invoices.findMonthlyPosStaffBills(any(),any())).thenReturn(List.of(bills));}
    void reviewed(Invoice... bills) {when(invoices.findRangeQualifiedBills(isNull(),any(),any())).thenReturn(List.of(bills));}
    void threshold(int value) {when(ranges.findByIsActiveTrueOrderByMinSpendAsc()).thenReturn(List.of(
            CustomerRangeConfig.builder().name("Standard").minSpend(BigDecimal.ZERO).build(),
            CustomerRangeConfig.builder().name("Range 1").minSpend(BigDecimal.valueOf(value)).build()));}
    CustomerTarget target(int value) {
        var target=CustomerTarget.builder().id(1L).name("Monthly goal").targetAmount(BigDecimal.valueOf(value))
                .startDate(LocalDate.of(2026,10,1)).endDate(LocalDate.of(2026,12,31)).build();
        when(targets.findAllWithTiers()).thenReturn(List.of(target));return target;
    }
    PosStaffPerformanceService.Staff row(String name) {return service.performance("2026-11").staff().stream().filter(s->s.username().equals(name)).findFirst().orElseThrow();}
    @Test void countsAllSubmittedBillsExcludesCancellationsAndNeverCountsGeneratedInvoicesTwice() {
        var pending=bill(1,"anna",1,100,"YET_TO_PRINT");var waiting=bill(2,"anna",2,200,"SENT_TO_WAREHOUSE");
        var reviewed=bill(3,"ben",1,50,"STOCK_ADJUSTED");var cancelled=bill(4,"ben",1,999,"CANCELLED");
        var merged=bill(5,"anna",1,500,"MERGED");merged.setMergedInvoiceId(50L);
        var parent=Invoice.builder().id(50L).status("CANCELLED").netTotal(BigDecimal.valueOf(500)).build();
        submitted(pending,waiting,reviewed,cancelled,merged);when(invoices.findAllById(List.of(50L))).thenReturn(List.of(parent));
        var result=service.performance("2026-11");assertEquals(3,result.teamBillCount());assertEquals(0,result.teamAmount().compareTo(BigDecimal.valueOf(350)));
        assertEquals("anna",result.staff().getFirst().username());assertEquals(2,result.staff().getFirst().billCount());assertEquals(2,result.staff().getFirst().pendingPrintCount());
        assertEquals(1,result.staff().getFirst().rank());assertEquals(2,result.staff().get(1).rank());
        verify(invoices).findMonthlyPosStaffBills(LocalDate.of(2026,11,1).atStartOfDay(),LocalDate.of(2026,12,1).atStartOfDay());
    }
    @Test void staffCannotUseAnotherCashiersBillsForTheSameCustomerOrPoolDifferentCustomers() {
        var anna=bill(1,"anna",1,60,"STOCK_ADJUSTED");var ben=bill(2,"ben",1,60,"STOCK_ADJUSTED");
        var other=bill(3,"anna",2,60,"STOCK_ADJUSTED");submitted(anna,ben,other);reviewed(anna,ben,other);threshold(100);target(100);
        var result=service.performance(null);for(var staff:result.staff()){assertEquals(0,staff.rangeMilestones());assertTrue(staff.targetAchievements().isEmpty());}
        assertEquals(2,row("anna").billCount());assertEquals(0,row("anna").originalAmount().compareTo(BigDecimal.valueOf(120)));
    }
    @Test void discountsAndReturnsApplyOnlyToTheOriginalAuthorAndCanRemoveAchievements() {
        var anna=bill(1,"anna",1,100000,"STOCK_ADJUSTED");var ben=bill(2,"ben",1,100000,"STOCK_ADJUSTED");
        submitted(anna,ben);reviewed(anna,ben);threshold(90000);target(90000);
        var credit=SalesReturn.builder().id(99L).invoice(anna).customer(anna.getCustomer()).returnDate(LocalDate.of(2026,11,21)).totalAmount(new BigDecimal("10000")).build();
        credit.setCreatedBy("warehouse-staff");when(credits.findCompletedForPerformance(any(),any())).thenReturn(List.of(credit));
        assertEquals(0,row("anna").rangeMilestones());assertTrue(row("anna").targetAchievements().isEmpty());
        assertEquals(1,row("ben").rangeMilestones());assertEquals(1,row("ben").targetAchievements().size());
        assertEquals(0,row("anna").confirmedAmount().compareTo(new BigDecimal("85000")));
        assertEquals(0,row("anna").originalAmount().compareTo(new BigDecimal("100000")),"Bill sales value remains separate from qualifying progress");
        assertEquals(new BigDecimal("100000"),anna.getNetTotal());verifyNoInteractions(originals);
    }
    @Test void targetsUseOnlyThisMonthAndRespectCustomerAndStaffAssignment() {
        var bill=bill(1,"anna",1,120,"STOCK_ADJUSTED");submitted(bill);reviewed(bill);var target=target(100);
        assertEquals(1,row("anna").targetAchievements().size());
        verify(invoices,never()).findReviewedRangeBillsInMonth(any(),any());
        verify(invoices).findRangeQualifiedBills(null,LocalDate.of(2026,11,1).atStartOfDay(),LocalDate.of(2026,12,1).atStartOfDay());
        target.setCustomer(Customer.builder().id(2L).build());assertTrue(row("anna").targetAchievements().isEmpty());
        target.setCustomer(null);target.setSalesman(com.nbh.erp.user.entity.User.builder().username("ben").build());assertTrue(row("anna").targetAchievements().isEmpty());
        target.setSalesman(null);target.setStartDate(LocalDate.of(2026,12,1));assertTrue(row("anna").targetAchievements().isEmpty());
    }
    @Test void mergedInvoiceUsesActualDiscountsAndAllocatesReturnsOnceAcrossSourceAuthors() {
        var anna=bill(1,"anna",1,300,"MERGED");var ben=bill(2,"ben",1,100,"MERGED");anna.setMergedInvoiceId(20L);ben.setMergedInvoiceId(20L);
        anna.setFirstReviewedAt(LocalDateTime.of(2026,11,20,10,0));ben.setFirstReviewedAt(anna.getFirstReviewedAt());
        var parent=Invoice.builder().id(20L).invoiceNumber("INV-20").status("COMPLETED").netTotal(new BigDecimal("360"))
                .cashDiscountAmount(new BigDecimal("20")).discountAmount(new BigDecimal("20")).customer(anna.getCustomer()).build();
        when(invoices.findAllById(List.of(20L))).thenReturn(List.of(parent));when(invoices.findByMergedInvoiceId(20L)).thenReturn(List.of(anna,ben));
        submitted(anna,ben);reviewed(anna,ben);threshold(200);target(200);
        var credit=SalesReturn.builder().id(99L).invoice(parent).customer(anna.getCustomer()).returnDate(LocalDate.of(2026,11,21)).totalAmount(new BigDecimal("40")).build();
        when(credits.findCompletedForPerformance(any(),any())).thenReturn(List.of(credit));
        assertEquals(0,row("anna").confirmedAmount().compareTo(new BigDecimal("240")));
        assertEquals(0,row("ben").confirmedAmount().compareTo(new BigDecimal("80")));
        assertEquals(1,row("anna").rangeMilestones());assertEquals(0,row("ben").rangeMilestones());assertEquals(2,service.performance(null).teamBillCount());
    }
    @Test void previousMonthReviewCanScoreThisMonthWithoutCountingAsANewSubmittedBill() {
        var bill=bill(1,"anna",1,120,"STOCK_ADJUSTED");bill.setOriginalHeldCapturedAt(LocalDate.of(2026,10,31).atStartOfDay());
        submitted();reviewed(bill);threshold(100);target(100);
        assertEquals(0,row("anna").billCount());assertEquals(1,row("anna").rangeMilestones());assertEquals(1,row("anna").targetAchievements().size());
    }
    @Test void tracksOnlyGoodAndDamagedSalesReturnsAndExcludesRejectedItems() {
        var anna=bill(1,"anna",1,10000,"STOCK_ADJUSTED");
        submitted(anna);reviewed(anna);
        var mixed=SalesReturn.builder().id(101L).invoice(anna).customer(anna.getCustomer()).status("GOOD_RETURN")
                .returnDate(LocalDate.of(2026,11,21)).totalAmount(new BigDecimal("2500")).items(new ArrayList<>()).build();
        mixed.getItems().add(com.nbh.erp.salesreturn.entity.SalesReturnItem.builder()
                .salesReturn(mixed).conditionType("RESTOCKABLE").quantity(BigDecimal.ONE).unitPrice(new BigDecimal("1500")).totalAmount(new BigDecimal("1500")).build());
        mixed.getItems().add(com.nbh.erp.salesreturn.entity.SalesReturnItem.builder()
                .salesReturn(mixed).conditionType("DAMAGED").quantity(BigDecimal.ONE).unitPrice(new BigDecimal("1000")).totalAmount(new BigDecimal("1000")).build());
        mixed.getItems().add(com.nbh.erp.salesreturn.entity.SalesReturnItem.builder()
                .salesReturn(mixed).conditionType("REJECTED").quantity(BigDecimal.ONE).unitPrice(new BigDecimal("900")).totalAmount(new BigDecimal("900")).build());
        var rejectedOnly=SalesReturn.builder().id(102L).invoice(anna).customer(anna.getCustomer()).status("REJECTED")
                .returnDate(LocalDate.of(2026,11,22)).totalAmount(new BigDecimal("700")).items(new ArrayList<>()).build();
        when(credits.findCompletedForPerformance(any(),any())).thenReturn(List.of(mixed,rejectedOnly));

        var result=service.performance("2026-11");
        var staff=result.staff().stream().filter(s->s.username().equals("anna")).findFirst().orElseThrow();
        assertEquals(0,new BigDecimal("1500").compareTo(staff.goodReturnAmount()));
        assertEquals(0,new BigDecimal("1000").compareTo(staff.damagedReturnAmount()));
        assertEquals(0,new BigDecimal("2500").compareTo(staff.salesReturnAmount()));
        assertEquals(0,new BigDecimal("2500").compareTo(result.teamSalesReturnAmount()));
        assertEquals(0,new BigDecimal("1500").compareTo(result.teamGoodReturnAmount()));
        assertEquals(0,new BigDecimal("1000").compareTo(result.teamDamagedReturnAmount()));
    }
    @Test void supportsExplicitFromAndToDateRangeFiltering() {
        var anna=bill(1,"anna",1,2500,"STOCK_ADJUSTED");
        submitted(anna);reviewed(anna);
        var result=service.performance(null,"2026-11-05","2026-11-18");
        assertEquals(LocalDate.of(2026,11,5),result.periodStart());
        assertEquals(LocalDate.of(2026,11,18),result.periodEnd());
        verify(invoices).findMonthlyPosStaffBills(LocalDate.of(2026,11,5).atStartOfDay(),LocalDate.of(2026,11,19).atStartOfDay());
        verify(credits).findCompletedForPerformance(LocalDate.of(2026,11,5),LocalDate.of(2026,11,18));
        assertThrows(com.nbh.erp.common.exception.BusinessException.class,()->service.performance(null,"2026-11-20","2026-11-10"));
    }
    @Test void rejectsInvalidMonth() {
        assertThrows(com.nbh.erp.common.exception.BusinessException.class,()->service.performance("2026-13"));
    }
}
