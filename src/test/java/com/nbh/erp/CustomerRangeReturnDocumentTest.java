package com.nbh.erp;

import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customerrange.dto.CustomerMonthlyProgressDto;
import com.nbh.erp.customerrange.service.CustomerRangeService;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.salesreturn.entity.CreditNote;
import com.nbh.erp.salesreturn.entity.SalesReturn;
import com.nbh.erp.salesreturn.entity.SalesReturnItem;
import com.nbh.erp.salesreturn.repository.CreditNoteRepository;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CustomerRangeReturnDocumentTest {
    @Test void combinesInvoiceAllocationsAndKeepsConditionAndSettlementStatus() {
        var notes=mock(CreditNoteRepository.class);
        var service=new CustomerRangeService(null,null,null,null,null,null,notes,null);
        var customer=Customer.builder().id(1L).name("Range Customer").build();
        var first=record(10L,"SR-10","INV-10",customer,new BigDecimal("40"));
        var second=record(11L,"SR-11","INV-11",customer,new BigDecimal("60"));
        when(notes.findBySalesReturnId(10L)).thenReturn(Optional.of(CreditNote.builder().amount(new BigDecimal("40")).appliedAmount(new BigDecimal("40")).status("ISSUED").build()));
        when(notes.findBySalesReturnId(11L)).thenReturn(Optional.of(CreditNote.builder().amount(new BigDecimal("60")).appliedAmount(new BigDecimal("20")).status("ISSUED").build()));

        @SuppressWarnings("unchecked")
        List<CustomerMonthlyProgressDto.ReturnDocument> rows=ReflectionTestUtils.invokeMethod(service,"returnDocuments",List.of(first,second));

        assertNotNull(rows);assertEquals(1,rows.size());
        var row=rows.getFirst();
        assertEquals("SR-10",row.number());assertEquals("Range Customer",row.customerName());
        assertEquals("INV-10 / INV-11",row.invoiceNumber());assertEquals(new BigDecimal("100"),row.amount());
        assertEquals("GOOD_RETURN",row.condition());assertEquals("DEDUCTED_IN_INVOICE",row.status());
    }

    private SalesReturn record(Long id,String number,String invoiceNumber,Customer customer,BigDecimal amount) {
        var invoice=Invoice.builder().id(id).invoiceNumber(invoiceNumber).customer(customer).build();
        var record=SalesReturn.builder().id(id).returnNumber(number).batchReference("range-batch").customer(customer)
                .invoice(invoice).returnDate(LocalDate.of(2026,11,4)).returnType("CREDIT_NOTE")
                .status("GOOD_RETURN").totalAmount(amount).build();
        record.setItems(List.of(SalesReturnItem.builder().salesReturn(record).quantity(BigDecimal.ONE)
                .conditionType("RESTOCKABLE").totalAmount(amount).build()));
        return record;
    }
}
