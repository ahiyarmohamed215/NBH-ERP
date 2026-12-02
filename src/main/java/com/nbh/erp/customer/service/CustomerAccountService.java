package com.nbh.erp.customer.service;

import com.nbh.erp.customer.dto.CustomerDto;
import com.nbh.erp.payment.entity.Payment;
import com.nbh.erp.payment.entity.PaymentAllocation;
import com.nbh.erp.payment.repository.PaymentAllocationRepository;
import com.nbh.erp.payment.repository.PaymentRepository;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.InvoiceCarriedBalance;
import com.nbh.erp.sales.repository.InvoiceCarriedBalanceRepository;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.service.InvoiceBalances;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class CustomerAccountService {
 private final InvoiceRepository invoices;
 private final PaymentRepository payments;
 private final PaymentAllocationRepository allocations;

 @Autowired(required = false)
 private InvoiceCarriedBalanceRepository carriedBalances;

 public record Account(BigDecimal outstandingBalance, BigDecimal advanceBalance) {}

 public record CarryPreview(
         List<InvoiceDto.CarriedBalanceEntry> outstandings,
         List<InvoiceDto.CarriedBalanceEntry> advances,
         BigDecimal previousOutstandingBalance,
         BigDecimal previousAdvanceBalance) {}

 private static BigDecimal money(BigDecimal n) {
  return (n == null ? BigDecimal.ZERO : n).setScale(2, RoundingMode.HALF_UP);
 }

 private BigDecimal availableAdvance(Payment payment) {
  if (payment == null || !"COMPLETED".equals(payment.getStatus())) {
   return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
  }
  BigDecimal used = allocations.findByPaymentIdAndReversedFalse(payment.getId()).stream()
          .map(PaymentAllocation::getAmount)
          .reduce(BigDecimal.ZERO, BigDecimal::add);
  return money(payment.getAmount()).subtract(money(used)).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
 }

 @Transactional(readOnly = true)
 public Account account(Long customerId) {
  return new Account(
          money(invoices.outstandingForCustomer(customerId)),
          money(payments.totalAdvances(customerId)).subtract(money(allocations.usedAdvances(customerId))).max(BigDecimal.ZERO));
 }

 @Transactional(readOnly = true)
 public CustomerDto enrich(CustomerDto dto) {
  var a = account(dto.getId());
  dto.setCurrentBalance(a.outstandingBalance());
  dto.setAdvanceBalance(a.advanceBalance());
  return dto;
 }

 @Transactional(readOnly = true)
 public CarryPreview previewCarryBalances(Long customerId, Long excludeInvoiceId) {
  if (customerId == null) {
   return new CarryPreview(List.of(), List.of(), BigDecimal.ZERO, BigDecimal.ZERO);
  }
  List<InvoiceDto.CarriedBalanceEntry> outList = invoices.findUnassignedOutstandingOrderFifo(customerId, excludeInvoiceId).stream()
          .map(prior -> {
           BigDecimal bal = money(prior.getBalanceAmount());
           String st = prior.getPaidAmount() != null && prior.getPaidAmount().signum() > 0 ? "PARTIAL" : "PENDING";
           return new InvoiceDto.CarriedBalanceEntry(null, "OUTSTANDING", prior.getId(), null,
                   prior.getInvoiceNumber(), prior.getInvoiceDate(), prior.getInvoiceNumber(), prior.getInvoiceDate(),
                   bal, bal, st);
          })
          .toList();
  List<InvoiceDto.CarriedBalanceEntry> advList = new ArrayList<>();
  for (Payment adv : payments.findUnassignedAdvancesForCustomer(customerId)) {
   BigDecimal avail = availableAdvance(adv);
   if (avail.signum() <= 0) continue;
   Invoice src = adv.getSourceInvoice();
   advList.add(new InvoiceDto.CarriedBalanceEntry(null, "ADVANCE", src != null ? src.getId() : null, adv.getId(),
           adv.getPaymentNumber(), adv.getPaymentDate(),
           src != null ? src.getInvoiceNumber() : null, src != null ? src.getInvoiceDate() : null,
           avail, avail, "AVAILABLE"));
  }
  BigDecimal totalOut = outList.stream().map(InvoiceDto.CarriedBalanceEntry::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
  BigDecimal totalAdv = advList.stream().map(InvoiceDto.CarriedBalanceEntry::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
  return new CarryPreview(outList, advList, totalOut, totalAdv);
 }

 @Transactional
 public void claimCarryBalances(Invoice targetInvoice) {
  if (carriedBalances == null || targetInvoice == null || targetInvoice.getId() == null || targetInvoice.getCustomer() == null) {
   return;
  }
  if (!InvoiceBalances.POSTED.contains(targetInvoice.getStatus()) || "DELIVERED".equals(targetInvoice.getDeliveryStatus())) {
   return;
  }
  if (carriedBalances.existsByTargetInvoiceId(targetInvoice.getId())) {
   return;
  }
  Long customerId = targetInvoice.getCustomer().getId();
  for (Invoice prior : invoices.lockUnassignedOutstandingOrderFifo(customerId, targetInvoice.getId())) {
   BigDecimal bal = money(prior.getBalanceAmount());
   if (bal.signum() <= 0) continue;
   prior.setCarriedToInvoiceId(targetInvoice.getId());
   invoices.save(prior);
   carriedBalances.save(InvoiceCarriedBalance.builder()
           .targetInvoiceId(targetInvoice.getId())
           .entryType("OUTSTANDING")
           .sourceInvoiceId(prior.getId())
           .documentNumber(prior.getInvoiceNumber())
           .documentDate(prior.getInvoiceDate())
           .sourceInvoiceNumber(prior.getInvoiceNumber())
           .sourceInvoiceDate(prior.getInvoiceDate())
           .amount(bal)
           .build());
  }
  for (Payment adv : payments.lockUnassignedAdvancesForCustomer(customerId)) {
   BigDecimal avail = availableAdvance(adv);
   if (avail.signum() <= 0) continue;
   adv.setCarriedToInvoiceId(targetInvoice.getId());
   payments.save(adv);
   Invoice src = adv.getSourceInvoice();
   carriedBalances.save(InvoiceCarriedBalance.builder()
           .targetInvoiceId(targetInvoice.getId())
           .entryType("ADVANCE")
           .sourcePaymentId(adv.getId())
           .sourceInvoiceId(src != null ? src.getId() : null)
           .documentNumber(adv.getPaymentNumber())
           .documentDate(adv.getPaymentDate())
           .sourceInvoiceNumber(src != null ? src.getInvoiceNumber() : null)
           .sourceInvoiceDate(src != null ? src.getInvoiceDate() : null)
           .amount(avail)
           .build());
  }
 }

 @Transactional
 public void releaseCarriedBalances(Long targetInvoiceId) {
  if (targetInvoiceId == null) return;
  for (Invoice prior : invoices.findByCarriedToInvoiceId(targetInvoiceId)) {
   prior.setCarriedToInvoiceId(null);
   invoices.save(prior);
  }
  for (Payment adv : payments.findByCarriedToInvoiceId(targetInvoiceId)) {
   adv.setCarriedToInvoiceId(null);
   payments.save(adv);
  }
  if (carriedBalances != null) {
   carriedBalances.deleteByTargetInvoiceId(targetInvoiceId);
  }
 }

 @Transactional
 public void releaseUnusedCarriedBalancesAfterDelivery(Long targetInvoiceId) {
  if (targetInvoiceId == null) return;
  for (Payment adv : payments.findByCarriedToInvoiceId(targetInvoiceId)) {
   if (!"COMPLETED".equals(adv.getStatus()) || availableAdvance(adv).signum() > 0) {
    adv.setCarriedToInvoiceId(null);
    payments.save(adv);
   }
  }
  for (Invoice prior : invoices.findByCarriedToInvoiceId(targetInvoiceId)) {
   if (prior.getBalanceAmount() != null && prior.getBalanceAmount().signum() > 0
           && InvoiceBalances.POSTED.contains(prior.getStatus()) && "DELIVERED".equals(prior.getDeliveryStatus())) {
    prior.setCarriedToInvoiceId(null);
    invoices.save(prior);
   }
  }
 }

 @Transactional(readOnly = true)
 public InvoiceDto enrich(InvoiceDto dto) {
  var a = account(dto.getCustomerId());
  if (dto.getCarriedToInvoiceId() != null) {
   invoices.findById(dto.getCarriedToInvoiceId())
           .ifPresent(target -> dto.setCarriedToInvoiceNumber(target.getInvoiceNumber()));
  }

  List<InvoiceDto.CarriedBalanceEntry> outEntries = new ArrayList<>();
  List<InvoiceDto.CarriedBalanceEntry> advEntries = new ArrayList<>();
  if (carriedBalances != null && dto.getId() != null) {
   for (InvoiceCarriedBalance row : carriedBalances.findByTargetInvoiceIdOrderByIdAsc(dto.getId())) {
    if ("OUTSTANDING".equals(row.getEntryType())) {
     Invoice prior = row.getSourceInvoiceId() != null ? invoices.findById(row.getSourceInvoiceId()).orElse(null) : null;
     BigDecimal currentRem = (prior != null && InvoiceBalances.POSTED.contains(prior.getStatus())
             && "DELIVERED".equals(prior.getDeliveryStatus())) ? money(prior.getBalanceAmount()) : BigDecimal.ZERO;
     String st = prior == null || "VOIDED".equals(prior.getStatus()) || "CANCELLED".equals(prior.getStatus())
             ? "VOIDED"
             : currentRem.signum() == 0 ? "PAID" : (prior.getPaidAmount() != null && prior.getPaidAmount().signum() > 0 ? "PARTIAL" : "PENDING");
     outEntries.add(new InvoiceDto.CarriedBalanceEntry(row.getId(), "OUTSTANDING", row.getSourceInvoiceId(), null,
             row.getDocumentNumber(), row.getDocumentDate(), row.getSourceInvoiceNumber(), row.getSourceInvoiceDate(),
             money(row.getAmount()), currentRem, st));
    } else if ("ADVANCE".equals(row.getEntryType())) {
     Payment adv = row.getSourcePaymentId() != null ? payments.findById(row.getSourcePaymentId()).orElse(null) : null;
     BigDecimal avail = availableAdvance(adv);
     String st = adv == null || "VOIDED".equals(adv.getStatus()) ? "VOIDED" : avail.signum() == 0 ? "ALLOCATED" : "ADDED_TO_INVOICE";
     advEntries.add(new InvoiceDto.CarriedBalanceEntry(row.getId(), "ADVANCE", row.getSourceInvoiceId(), row.getSourcePaymentId(),
             row.getDocumentNumber(), row.getDocumentDate(), row.getSourceInvoiceNumber(), row.getSourceInvoiceDate(),
             money(row.getAmount()), avail, st));
    }
   }
  }
  dto.setCarriedOutstandings(outEntries);
  dto.setCarriedAdvances(advEntries);

  boolean posted = InvoiceBalances.POSTED.contains(dto.getStatus());
  boolean undelivered = !"DELIVERED".equals(dto.getDeliveryStatus());
  BigDecimal previous;
  BigDecimal previousAdvance;
  if (posted && undelivered && dto.getId() != null) {
   if (carriedBalances != null) {
    previous = outEntries.stream().map(InvoiceDto.CarriedBalanceEntry::currentRemaining).reduce(BigDecimal.ZERO, BigDecimal::add);
    previousAdvance = advEntries.stream().map(InvoiceDto.CarriedBalanceEntry::currentRemaining).reduce(BigDecimal.ZERO, BigDecimal::add);
   } else {
    boolean carriesBalance = (a.outstandingBalance().signum() > 0 || a.advanceBalance().signum() > 0)
            && dto.getId().equals(invoices.nextUndeliveredInvoiceId(dto.getCustomerId()));
    previous = carriesBalance ? a.outstandingBalance() : BigDecimal.ZERO;
    previousAdvance = carriesBalance ? a.advanceBalance() : BigDecimal.ZERO;
   }
  } else {
   previous = BigDecimal.ZERO;
   previousAdvance = BigDecimal.ZERO;
  }

  BigDecimal due = money(dto.getBalanceAmount());
  BigDecimal effectiveTotal = money(dto.getNetTotal());
  BigDecimal pendingReturnCredit = (undelivered && posted) ? money(dto.getPaidAmount()).subtract(effectiveTotal).max(BigDecimal.ZERO) : BigDecimal.ZERO;
  dto.setPendingReturnCredit(pendingReturnCredit);
  dto.setAdvanceAppliedAmount(money(allocations.advanceAppliedToInvoice(dto.getId())));
  dto.setCustomerOutstandingBalance(a.outstandingBalance());
  dto.setPreviousOutstandingBalance(previous);
  dto.setCustomerAdvanceBalance(a.advanceBalance());
  dto.setPreviousAdvanceBalance(previousAdvance);
  dto.setTotalAmountToPay(previous.add(due).subtract(previousAdvance).max(BigDecimal.ZERO));
  return dto;
 }
}
