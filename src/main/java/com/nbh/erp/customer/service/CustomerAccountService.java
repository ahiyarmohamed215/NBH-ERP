package com.nbh.erp.customer.service;

import com.nbh.erp.customer.dto.CustomerDto;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.payment.repository.PaymentRepository;
import com.nbh.erp.payment.repository.PaymentAllocationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.*;

@Service @RequiredArgsConstructor
public class CustomerAccountService {
 private final InvoiceRepository invoices;
 private final PaymentRepository payments;
 private final PaymentAllocationRepository allocations;
 private final com.nbh.erp.salesreturn.repository.CreditNoteRepository returnCredits;
 public record Account(BigDecimal outstandingBalance,BigDecimal advanceBalance) {}
 private static BigDecimal money(BigDecimal n){return (n==null?BigDecimal.ZERO:n).setScale(2,RoundingMode.HALF_UP);}
 @Transactional(readOnly=true) public Account account(Long customerId){
  return new Account(money(invoices.outstandingForCustomer(customerId)),money(payments.totalAdvances(customerId)).subtract(money(allocations.usedAdvances(customerId))).max(BigDecimal.ZERO).add(money(returnCredits.availableForCustomer(customerId))));
 }
 @Transactional(readOnly=true) public CustomerDto enrich(CustomerDto dto){
  var a=account(dto.getId());dto.setCurrentBalance(a.outstandingBalance());dto.setAdvanceBalance(a.advanceBalance());return dto;
 }
 @Transactional(readOnly=true) public InvoiceDto enrich(InvoiceDto dto){
  var a=account(dto.getCustomerId());
  boolean counted="DELIVERED".equals(dto.getDeliveryStatus()) && java.util.Set.of("COMPLETED","PARTIAL","PAID").contains(dto.getStatus());
  BigDecimal due=money(dto.getBalanceAmount());
  BigDecimal previous=a.outstandingBalance().subtract(counted?due:BigDecimal.ZERO).max(BigDecimal.ZERO);
  dto.setAdvanceAppliedAmount(money(allocations.advanceAppliedToInvoice(dto.getId())));
  dto.setCustomerOutstandingBalance(a.outstandingBalance());dto.setPreviousOutstandingBalance(previous);dto.setCustomerAdvanceBalance(a.advanceBalance());
  dto.setTotalAmountToPay(previous.add(due).subtract(a.advanceBalance()).max(BigDecimal.ZERO));
  return dto;
 }
}
