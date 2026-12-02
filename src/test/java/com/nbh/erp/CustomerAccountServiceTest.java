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
 @Test void deliveredInvoiceShowsItsOwnDueAndUnallocatedAdvanceReducesOnlyTheNextPayable(){
  var invoices=mock(InvoiceRepository.class);var payments=mock(PaymentRepository.class);var allocations=mock(PaymentAllocationRepository.class);
  when(invoices.outstandingForCustomer(1L)).thenReturn(new BigDecimal("130"));when(payments.totalAdvances(1L)).thenReturn(new BigDecimal("50"));when(allocations.usedAdvances(1L)).thenReturn(new BigDecimal("20"));
  var service=new CustomerAccountService(invoices,payments,allocations);
  var dto=InvoiceDto.builder().id(2L).customerId(1L).status("PARTIAL").deliveryStatus("DELIVERED").balanceAmount(new BigDecimal("80")).build();
  service.enrich(dto);
  assertEquals(0,dto.getPreviousOutstandingBalance().signum());
  assertEquals(0,dto.getPreviousAdvanceBalance().signum());
  assertEquals(0,new BigDecimal("30").compareTo(dto.getCustomerAdvanceBalance()));
  assertEquals(0,new BigDecimal("80").compareTo(dto.getTotalAmountToPay()));

  when(invoices.nextUndeliveredInvoiceId(1L)).thenReturn(2L);
  dto.setDeliveryStatus("OUT_FOR_DELIVERY");
  service.enrich(dto);
  assertEquals(0,new BigDecimal("180").compareTo(dto.getTotalAmountToPay()));
  when(payments.totalAdvances(1L)).thenReturn(new BigDecimal("999"));service.enrich(dto);assertEquals(0,dto.getTotalAmountToPay().signum());
 }
 @Test void deliveredInvoiceBalanceAddsToNextInvoiceAndOverpaymentReducesAsAdvance(){
  var invoices=mock(InvoiceRepository.class);var payments=mock(PaymentRepository.class);var allocations=mock(PaymentAllocationRepository.class);
  var service=new CustomerAccountService(invoices,payments,allocations);
  when(invoices.outstandingForCustomer(7L)).thenReturn(new BigDecimal("500.00"));
  when(payments.totalAdvances(7L)).thenReturn(BigDecimal.ZERO);
  when(allocations.usedAdvances(7L)).thenReturn(BigDecimal.ZERO);
  when(allocations.advanceAppliedToInvoice(20L)).thenReturn(BigDecimal.ZERO);
  when(invoices.nextUndeliveredInvoiceId(7L)).thenReturn(20L);
  var nextAfterUnderpaid=InvoiceDto.builder().id(20L).customerId(7L).status("COMPLETED").deliveryStatus("PENDING").netTotal(new BigDecimal("3000.00")).balanceAmount(new BigDecimal("3000.00")).build();
  service.enrich(nextAfterUnderpaid);
  assertEquals(0,new BigDecimal("500.00").compareTo(nextAfterUnderpaid.getPreviousOutstandingBalance()));
  assertEquals(0,BigDecimal.ZERO.compareTo(nextAfterUnderpaid.getCustomerAdvanceBalance()));
  assertEquals(0,new BigDecimal("3500.00").compareTo(nextAfterUnderpaid.getTotalAmountToPay()));

  when(invoices.outstandingForCustomer(7L)).thenReturn(BigDecimal.ZERO);
  when(payments.totalAdvances(7L)).thenReturn(new BigDecimal("1000.00"));
  service.enrich(nextAfterUnderpaid);
  assertEquals(0,BigDecimal.ZERO.compareTo(nextAfterUnderpaid.getPreviousOutstandingBalance()));
  assertEquals(0,new BigDecimal("1000.00").compareTo(nextAfterUnderpaid.getCustomerAdvanceBalance()));
  assertEquals(0,new BigDecimal("1000.00").compareTo(nextAfterUnderpaid.getPreviousAdvanceBalance()));
  assertEquals(0,new BigDecimal("2000.00").compareTo(nextAfterUnderpaid.getTotalAmountToPay()));
 }
}
