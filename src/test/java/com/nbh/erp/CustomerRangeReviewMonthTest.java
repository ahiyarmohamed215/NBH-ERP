package com.nbh.erp;

import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customerrange.service.CustomerRangeService;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.salesreturn.entity.SalesReturn;
import com.nbh.erp.warehouse.entity.Warehouse;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest @Transactional
class CustomerRangeReviewMonthTest {
    @Autowired EntityManager em;
    @Autowired CustomerRangeService ranges;
    private final LocalDateTime december=LocalDateTime.of(2026,12,1,0,0);
    private Customer customer;
    private Warehouse warehouse;

    private Invoice bill(String number,String amount,LocalDateTime review) {
        if(customer==null) {
            customer=Customer.builder().customerCode("REVIEW-MONTH").name("Monthly customer").isActive(true).build();em.persist(customer);
            warehouse=Warehouse.builder().code("REVIEW-MONTH").name("Warehouse").build();em.persist(warehouse);
        }
        var bill=Invoice.builder().heldNumber(number).customer(customer).warehouse(warehouse)
                .invoiceDate(LocalDate.of(2026,11,30)).netTotal(new BigDecimal(amount)).subtotal(new BigDecimal(amount))
                .firstReviewedAt(review).reviewedAt(review).status(review==null?"SENT_TO_WAREHOUSE":"STOCK_ADJUSTED").build();
        em.persist(bill);return bill;
    }
    private Invoice invoice(String number,String net,String overall,String cash,Invoice... sources) {
        var invoice=Invoice.builder().invoiceNumber(number).customer(customer).warehouse(warehouse)
                .invoiceDate(LocalDate.of(2027,1,3)).status("COMPLETED").netTotal(new BigDecimal(net))
                .discountAmount(new BigDecimal(overall)).cashDiscountAmount(new BigDecimal(cash)).build();em.persist(invoice);
        for(var bill:sources){bill.setMergedInvoiceId(invoice.getId());bill.setStatus("MERGED");}
        em.flush();ranges.onInvoiceFinalized(invoice);return invoice;
    }
    private void salesReturn(String number,String month,String amount,String status,Invoice invoice) {
        em.persist(SalesReturn.builder().returnNumber(number).customer(customer).warehouse(warehouse).invoice(invoice)
                .returnDate(LocalDate.parse(month+"-15")).totalAmount(new BigDecimal(amount)).status(status).build());em.flush();
    }
    private com.nbh.erp.customerrange.dto.CustomerMonthlyProgressDto progress(String month) {
        em.flush();return ranges.getCustomerProgress(customer.getId(),null,month);
    }
    private static void amount(String expected,BigDecimal actual) {assertEquals(0,new BigDecimal(expected).compareTo(actual));}

    @Test void firstReviewMonthSurvivesReviewEditsAndInvoicingInAnotherMonth() {
        var bill=bill("MONTH-BILL","100000",null);
        amount("0",progress("2026-11").getMonthlyPurchases());amount("0",progress("2026-12").getMonthlyPurchases());
        bill.setStatus("STOCK_ADJUSTED");bill.setReviewedAt(december);bill.setFirstReviewedAt(december);
        amount("95000",progress("2026-12").getMonthlyPurchases());amount("0",progress("2026-11").getMonthlyPurchases());
        bill.setReviewedAt(LocalDateTime.of(2027,1,2,12,0));
        amount("95000",progress("2026-12").getMonthlyPurchases());amount("0",progress("2027-01").getMonthlyPurchases());
        var invoice=invoice("MONTH-INVOICE","85500","10000","4500",bill);
        var result=progress("2026-12");amount("85500",result.getMonthlyPurchases());assertEquals(1,result.getInvoiceCount());
        amount("0",result.getProvisionalCashDiscount());amount("10000",result.getInvoiceOverallDiscount());amount("4500",result.getInvoiceCashDiscount());
        assertEquals(LocalDate.of(2026,12,1),result.getReviewedBills().getFirst().date());
        assertEquals("INVOICED",result.getReviewedBills().getFirst().stage());
        amount("0",progress("2027-01").getMonthlyPurchases());
        invoice.setStatus("VOIDED");ranges.onInvoiceVoided(invoice);amount("0",progress("2026-12").getMonthlyPurchases());
    }

    @Test void actualDiscountsReplaceProvisionalAndMonthlyReturnsAreSubtractedOnceInFull() {
        var billed=bill("RETURN-BILLED","80000",december);
        bill("RETURN-PENDING","40000",december.plusDays(2));
        var invoice=invoice("RETURN-INVOICE","70000","8000","2000",billed);
        invoice.setReturnedAmount(new BigDecimal("38000")); // Includes old credit already applied to invoice.
        salesReturn("DEC-APPROVED","2026-12","8000","APPROVED",invoice);
        salesReturn("NOV-APPLIED","2026-11","30000","APPROVED",invoice);
        salesReturn("DEC-DRAFT","2026-12","90000","DRAFT",invoice);
        salesReturn("DEC-REJECTED","2026-12","90000","REJECTED",invoice);
        var result=progress("2026-12");
        amount("120000",result.getReviewedBillTotal());amount("2000",result.getProvisionalCashDiscount());
        amount("108000",result.getAmountBeforeReturns());amount("8000",result.getSalesReturns());amount("100000",result.getMonthlyPurchases());
        assertEquals(1,result.getSalesReturnDocuments().size());assertEquals("DEC-APPROVED",result.getSalesReturnDocuments().getFirst().number());
        amount("50000",result.getRemainingAmount());assertEquals("RANGE_1",result.getCurrentRangeCode());
        amount("70000",invoice.getNetTotal());
        salesReturn("DEC-EXCESS","2026-12","200000","COMPLETED",invoice);
        amount("0",progress("2026-12").getMonthlyPurchases());
        amount("0",progress("2027-01").getSalesReturns());
    }

    @Test void mergedInvoiceSpanningReviewMonthsAllocatesActualDiscountsWithoutMovingBills() {
        var nov=bill("SPLIT-NOV","100000",december.minusSeconds(1));
        var dec=bill("SPLIT-DEC","200000",december);
        invoice("SPLIT-INVOICE","256500","30000","13500",nov,dec);
        var november=progress("2026-11");var decemberResult=progress("2026-12");
        amount("85500",november.getMonthlyPurchases());amount("171000",decemberResult.getMonthlyPurchases());
        amount("10000",november.getInvoiceOverallDiscount());amount("20000",decemberResult.getInvoiceOverallDiscount());
        amount("4500",november.getInvoiceCashDiscount());amount("9000",decemberResult.getInvoiceCashDiscount());
        amount("256500",november.getMonthlyPurchases().add(decemberResult.getMonthlyPurchases()));
        var history=ranges.getCustomerRangeHistory(customer.getId());
        assertTrue(history.stream().anyMatch(h->h.getYearMonth().equals("2026-12") && h.getQualifyingPurchases().compareTo(new BigDecimal("171000"))==0));
    }

    @Test void zeroActualCashDiscountDoesNotRetainProvisionalFivePercent() {
        var bill=bill("ZERO-CASH","100000",december);
        amount("95000",progress("2026-12").getMonthlyPurchases());
        invoice("ZERO-CASH-INVOICE","90000","10000","0",bill);
        var result=progress("2026-12");amount("90000",result.getMonthlyPurchases());amount("0",result.getCashDiscountAmount());
    }
}
