package com.nbh.erp;

import com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto;
import com.nbh.erp.salesreturn.service.DeliveryReturnService;
import com.nbh.erp.salesreturn.service.SalesReturnService;
import com.nbh.erp.common.exception.BusinessException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import java.math.BigDecimal;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RejectedProductReturnTest {
    @Test void repeatedRejectedSubmissionAppendsToExistingReturn() {
        var sales=mock(SalesReturnService.class);
        var deliveries=mock(com.nbh.erp.delivery.repository.DeliveryRepository.class);
        var drafts=mock(com.nbh.erp.salesreturn.repository.DeliveryReturnDraftRepository.class);
        var returns=mock(com.nbh.erp.salesreturn.repository.SalesReturnRepository.class);
        var idempotency=mock(com.nbh.erp.common.service.IdempotencyService.class);
        var service=new DeliveryReturnService(deliveries,drafts,returns,sales,java.time.Clock.systemUTC(),idempotency,null,null);
        var customer=com.nbh.erp.customer.entity.Customer.builder().id(2L).isActive(true).build();
        var invoice=com.nbh.erp.sales.entity.Invoice.builder().id(10L).customer(customer).build();
        var trip=com.nbh.erp.delivery.entity.Delivery.builder().id(1L).status("IN_TRANSIT").invoices(List.of(invoice)).build();
        var product=com.nbh.erp.product.entity.Product.builder().id(42L).build();
        var record=com.nbh.erp.salesreturn.entity.SalesReturn.builder().id(7L).invoice(invoice).customer(customer).status("REJECTED").build();
        record.setItems(new java.util.ArrayList<>(List.of(com.nbh.erp.salesreturn.entity.SalesReturnItem.builder()
                .product(product).quantity(BigDecimal.ONE).conditionType("REJECTED").reason("No invoice").build())));
        when(deliveries.findByIdForUpdate(1L)).thenReturn(java.util.Optional.of(trip));
        when(drafts.findByDeliveryIdAndCustomerId(1L,2L)).thenReturn(java.util.Optional.empty());
        when(returns.findByDeliveryIdOrderByIdAsc(1L)).thenReturn(List.of(record));
        when(returns.findById(7L)).thenReturn(java.util.Optional.of(record));
        var dto=com.nbh.erp.salesreturn.dto.SalesReturnDto.builder().id(7L).build();
        when(sales.updateSalesReturn(eq(7L),any())).thenReturn(dto);
        when(sales.getSalesReturnById(7L)).thenReturn(dto);
        when(sales.getReturnDocument(7L)).thenReturn(dto);
        try(var security=mockStatic(com.nbh.erp.security.SecurityUtils.class)) {
            service.create(1L,2L,new DeliveryReturnDraftDto.Create(null,List.of(new DeliveryReturnDraftDto.Line(null,new BigDecimal("2"),"REJECTED","No invoice",42L))));
        }
        var update=org.mockito.ArgumentCaptor.forClass(com.nbh.erp.salesreturn.dto.UpdateSalesReturnRequest.class);
        verify(sales).updateSalesReturn(eq(7L),update.capture());
        assertEquals(new BigDecimal("3"),update.getValue().getLines().getFirst().getQuantity());
        verify(sales,never()).createForDelivery(any());
        verify(sales,never()).eligibleLines(any(),any());
    }
    @Test void rejectedProductDoesNotRequireOrConsumeAnInvoiceAllocation() {
        var sales=mock(SalesReturnService.class);
        var service=new DeliveryReturnService(null,null,null,sales,null,null,null,null);
        var line=new DeliveryReturnDraftDto.Line(null,new BigDecimal("999"),"REJECTED","No invoice",42L);
        assertDoesNotThrow(()->ReflectionTestUtils.invokeMethod(service,"validateLines",1L,2L,List.of(line)));
        verify(sales).requireRejectedProduct(42L);
        verifyNoMoreInteractions(sales);
    }
    @Test void rejectedQuantityStillMustBePositive() {
        var sales=mock(SalesReturnService.class);
        var service=new DeliveryReturnService(null,null,null,sales,null,null,null,null);
        var line=new DeliveryReturnDraftDto.Line(null,BigDecimal.ZERO,"REJECTED","No invoice",42L);
        assertThrows(BusinessException.class,()->ReflectionTestUtils.invokeMethod(service,"validateLines",1L,2L,List.of(line)));
    }

    @Test void invoiceAllocationsArePresentedAsOneCustomerReturn() {
        var first=com.nbh.erp.salesreturn.dto.SalesReturnDto.builder()
                .id(7L).returnNumber("SR-7").batchReference("batch-1").invoiceNumber("INV-1")
                .totalAmount(new BigDecimal("400")).availableCredit(new BigDecimal("400"))
                .items(List.of(com.nbh.erp.salesreturn.dto.SalesReturnDto.SalesReturnItemDto.builder().invoiceItemId(11L).productId(42L).quantity(new BigDecimal("4")).conditionType("RESTOCKABLE").build()))
                .build();
        var second=com.nbh.erp.salesreturn.dto.SalesReturnDto.builder()
                .id(8L).returnNumber("SR-8").batchReference("batch-1").invoiceNumber("INV-2")
                .totalAmount(new BigDecimal("570")).availableCredit(new BigDecimal("570"))
                .items(List.of(com.nbh.erp.salesreturn.dto.SalesReturnDto.SalesReturnItemDto.builder().invoiceItemId(22L).productId(42L).quantity(new BigDecimal("6")).conditionType("RESTOCKABLE").build()))
                .build();
        var combined=SalesReturnService.combineDocument(List.of(first,second));
        assertEquals("SR-7",combined.getReturnNumber());
        assertEquals("INV-1 / INV-2",combined.getInvoiceNumber());
        assertEquals(new BigDecimal("970"),combined.getTotalAmount());
        assertEquals(new BigDecimal("10"),combined.getItems().stream().map(com.nbh.erp.salesreturn.dto.SalesReturnDto.SalesReturnItemDto::getQuantity).reduce(BigDecimal.ZERO,BigDecimal::add));
        assertEquals(2,combined.getDocuments().size());
    }
}
