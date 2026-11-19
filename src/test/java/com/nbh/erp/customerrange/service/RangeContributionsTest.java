package com.nbh.erp.customerrange.service;

import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RangeContributionsTest {
    @Test void sourceSharesConserveEveryCentIncludingTaxAndPreviouslyDiscountedBills() {
        var repository=mock(InvoiceRepository.class);
        var a=Invoice.builder().id(1L).mergedInvoiceId(9L).netTotal(new BigDecimal("1.18")).discountAmount(new BigDecimal("0.10")).build();
        var b=Invoice.builder().id(2L).mergedInvoiceId(9L).netTotal(new BigDecimal("1.18")).discountAmount(new BigDecimal("0.10")).build();
        var c=Invoice.builder().id(3L).mergedInvoiceId(9L).netTotal(new BigDecimal("1.18")).discountAmount(new BigDecimal("0.10")).build();
        var parent=Invoice.builder().id(9L).netTotal(new BigDecimal("3.50")).discountAmount(new BigDecimal("0.32")).cashDiscountAmount(new BigDecimal("0.01")).status("PAID").build();
        when(repository.findAllById(List.of(9L))).thenReturn(List.of(parent));
        when(repository.findByMergedInvoiceId(9L)).thenReturn(List.of(c,a,b));
        var rows=RangeContributions.calculate(List.of(a,b,c),repository);
        assertEquals(new BigDecimal("3.50"),rows.stream().map(RangeContributions.Contribution::amount).reduce(BigDecimal.ZERO,BigDecimal::add));
        assertEquals(new BigDecimal("0.02"),rows.stream().map(RangeContributions.Contribution::overallDiscount).reduce(BigDecimal.ZERO,BigDecimal::add));
        assertEquals(new BigDecimal("0.01"),rows.stream().map(RangeContributions.Contribution::cashDiscount).reduce(BigDecimal.ZERO,BigDecimal::add));
        for(var row:rows)assertEquals(row.amount(),row.reviewedAmount().subtract(row.overallDiscount()).subtract(row.cashDiscount()).add(row.taxAdjustment()));
        assertEquals(rows.get(1).amount(),RangeContributions.calculate(List.of(b),repository).getFirst().amount(),"A month's share must not depend on which other review months are selected");
    }
}
