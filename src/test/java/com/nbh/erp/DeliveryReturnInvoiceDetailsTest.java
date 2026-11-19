package com.nbh.erp;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.salesreturn.repository.*;
import com.nbh.erp.salesreturn.service.*;
import org.junit.jupiter.api.Test;
import java.time.Clock;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DeliveryReturnInvoiceDetailsTest {
    @Test void sourceInvoiceCanComeFromEarlierTripButMustBelongToCustomer() {
        var deliveries = mock(DeliveryRepository.class);
        var invoiceService = mock(com.nbh.erp.sales.service.InvoiceService.class);
        var service = new DeliveryReturnService(deliveries, mock(DeliveryReturnDraftRepository.class), mock(SalesReturnRepository.class), mock(SalesReturnService.class), Clock.systemUTC(), mock(com.nbh.erp.common.service.IdempotencyService.class), new com.nbh.erp.customer.service.CustomerAccountService(mock(com.nbh.erp.sales.repository.InvoiceRepository.class),mock(com.nbh.erp.payment.repository.PaymentRepository.class),mock(com.nbh.erp.payment.repository.PaymentAllocationRepository.class),mock(com.nbh.erp.salesreturn.repository.CreditNoteRepository.class)), invoiceService);
        var customer = Customer.builder().id(1L).customerCode("CUS1").name("Customer 1").isActive(true).build();
        var otherCustomer = Customer.builder().id(2L).customerCode("CUS2").name("Customer 2").isActive(true).build();
        var warehouse = com.nbh.erp.warehouse.entity.Warehouse.builder().id(1L).code("WH1").name("Main").build();
        var invoice = Invoice.builder().id(10L).invoiceNumber("INV10").warehouse(warehouse).customer(customer).items(List.of()).build();
        var otherInvoice = Invoice.builder().id(11L).invoiceNumber("INV11").customer(otherCustomer).items(List.of()).build();
        var trip = Delivery.builder().id(3L).status("IN_TRANSIT").invoices(List.of(invoice,otherInvoice)).build();
        when(deliveries.findById(3L)).thenReturn(Optional.of(trip));
        when(invoiceService.getInvoiceById(10L)).thenReturn(com.nbh.erp.sales.dto.InvoiceDto.builder().invoiceNumber("INV10").customerId(1L).status("COMPLETED").build());
        assertEquals("INV10", service.invoiceDetails(3L,1L,10L).getInvoiceNumber());
        assertThrows(BusinessException.class, () -> service.invoiceDetails(3L,1L,11L));
        when(invoiceService.getInvoiceById(99L)).thenReturn(com.nbh.erp.sales.dto.InvoiceDto.builder().invoiceNumber("INV-OLD").customerId(1L).status("PAID").build());
        assertEquals("INV-OLD",service.invoiceDetails(3L,1L,99L).getInvoiceNumber());
        assertThrows(BusinessException.class, () -> service.invoiceDetails(3L,9L,10L));
        assertEquals("INV-OLD",service.invoiceDetails(null,1L,99L).getInvoiceNumber());
        assertThrows(BusinessException.class,()->service.invoiceDetails(null,2L,99L));
        trip.setStatus("DELIVERED");
        assertThrows(BusinessException.class, () -> service.invoiceDetails(3L,1L,10L));
    }
}
