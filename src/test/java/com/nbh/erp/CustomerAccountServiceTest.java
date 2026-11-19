package com.nbh.erp;
import com.nbh.erp.customer.service.CustomerAccountService;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.payment.repository.*;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class CustomerAccountServiceTest {
 @Test void deliveredInvoiceIsNeverCountedTwiceAndOnlyUnallocatedAdvancesReducePayable(){
  var invoices=mock(InvoiceRepository.class);var payments=mock(PaymentRepository.class);var allocations=mock(PaymentAllocationRepository.class);
  when(invoices.outstandingForCustomer(1L)).thenReturn(new BigDecimal("130"));when(payments.totalAdvances(1L)).thenReturn(new BigDecimal("50"));when(allocations.usedAdvances(1L)).thenReturn(new BigDecimal("20"));
  var service=new CustomerAccountService(invoices,payments,allocations,org.mockito.Mockito.mock(com.nbh.erp.salesreturn.repository.CreditNoteRepository.class));
  var dto=InvoiceDto.builder().id(2L).customerId(1L).status("PARTIAL").deliveryStatus("DELIVERED").balanceAmount(new BigDecimal("80")).build();
  service.enrich(dto);assertEquals(0,new BigDecimal("50").compareTo(dto.getPreviousOutstandingBalance()));assertEquals(0,new BigDecimal("30").compareTo(dto.getCustomerAdvanceBalance()));assertEquals(0,new BigDecimal("100").compareTo(dto.getTotalAmountToPay()));
  dto.setDeliveryStatus("OUT_FOR_DELIVERY");service.enrich(dto);assertEquals(0,new BigDecimal("180").compareTo(dto.getTotalAmountToPay()));
  when(payments.totalAdvances(1L)).thenReturn(new BigDecimal("999"));service.enrich(dto);assertEquals(0,dto.getTotalAmountToPay().signum());
 }
}
