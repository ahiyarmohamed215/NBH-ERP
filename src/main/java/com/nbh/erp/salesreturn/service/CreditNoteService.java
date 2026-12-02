package com.nbh.erp.salesreturn.service;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.nbh.erp.salesreturn.repository.*;
import com.nbh.erp.common.exception.BusinessException;
import java.math.BigDecimal;
import java.time.LocalDate;
@Service @RequiredArgsConstructor
public class CreditNoteService {
 private final com.nbh.erp.common.service.IdempotencyService idempotency;
 private final com.nbh.erp.customer.repository.CustomerRepository customers;
 private final CreditNoteRepository notes;
 private final SalesReturnRepository returns;
 private final CreditAllocationRepository allocations;
 private final com.nbh.erp.sales.repository.InvoiceRepository invoices;
 private final com.nbh.erp.customer.service.CustomerBalanceService balances;
 private final com.nbh.erp.payment.repository.PaymentRepository paymentRecords;
 private final com.nbh.erp.payment.repository.PaymentAllocationRepository paymentAllocations;
 public record Credit(Long id,String number,Long customerId,BigDecimal amount,BigDecimal available,String status) {}
 public record ReturnOption(Long returnId,String returnNumber,Long id,String number,BigDecimal totalAmount,BigDecimal available,String unavailableReason,Integer productCount) {
  public ReturnOption(Long returnId,String returnNumber,Long id,String number,BigDecimal totalAmount,BigDecimal available,String unavailableReason) {
   this(returnId,returnNumber,id,number,totalAmount,available,unavailableReason,null);
  }
 }
 @Transactional(readOnly=true) public java.util.List<ReturnOption> returnOptions(Long customerId) {
  var customerNotes=notes.findByCustomerId(customerId,org.springframework.data.domain.Pageable.unpaged()).getContent().stream()
   .collect(java.util.stream.Collectors.toMap(n->n.getSalesReturn().getId(),n->n));
  return returns.findByCustomerIdOrderByIdDesc(customerId).stream().map(r->{
   var note=customerNotes.get(r.getId());
   String reason=null;
   if(java.util.Set.of("CANCELLED","CANCELED","DRAFT").contains(r.getStatus()))reason="Cancelled or draft return";
   else if(note==null && ("REJECTED".equals(r.getStatus()) || r.getItems().stream().anyMatch(i->"REJECTED".equals(i.getConditionType()))))reason="Rejected goods have no invoice credit";
   else if(note==null)reason=!r.isCarryForwardCredit() && "CREDIT_NOTE".equals(r.getReturnType()) && r.getInvoice()!=null?"Already deducted from "+r.getInvoice().getInvoiceNumber()+"; no unused credit for another invoice":"No unused credit for another invoice";
   else if(!"ISSUED".equals(note.getStatus()) || note.getAmount().subtract(note.getAppliedAmount()).signum()<=0)reason="No remaining credit";
   var available=reason==null?note.getAmount().subtract(note.getAppliedAmount()):BigDecimal.ZERO;
   var productCount=r.getItems()!=null?r.getItems().size():0;
   return new ReturnOption(r.getId(),r.getReturnNumber(),note==null?null:note.getId(),note==null?null:note.getCreditNoteNumber(),r.getTotalAmount(),available,reason,productCount);
  }).toList();
 }
 @Transactional(readOnly=true) public BigDecimal availableForCustomer(Long customerId){return notes.availableForCustomer(customerId);}
 public record Allocation(Long id,Long invoiceId,BigDecimal amount,boolean reversed) {}
 private Credit dto(com.nbh.erp.salesreturn.entity.CreditNote n) { com.nbh.erp.customer.repository.CustomerRepository.requireActive(n.getCustomer()); return new Credit(n.getId(),n.getCreditNoteNumber(),n.getCustomer().getId(),n.getAmount(),n.getAmount().subtract(n.getAppliedAmount()),n.getStatus()); }
 @Transactional(readOnly=true) public java.util.List<Credit> list() { return notes.findAll().stream().filter(n -> Boolean.TRUE.equals(n.getCustomer().getIsActive())).map(this::dto).toList(); }
 @Transactional(readOnly=true) public java.util.List<Allocation> allocations(Long id) { dto(notes.findById(id).orElseThrow()); return allocations.findByCreditNoteId(id).stream().map(a->new Allocation(a.getId(),a.getInvoice().getId(),a.getAmount(),a.isReversed())).toList(); }
 @Transactional public Credit apply(Long id,Long invoiceId,BigDecimal amount) {
  var ticket=idempotency.reserve("applyCredit:"+id,id+"|"+invoiceId+"|"+amount);
  if(ticket!=null && ticket.getResourceId()!=null) return dto(notes.findById(ticket.getResourceId()).orElseThrow());
  return idempotency.complete(ticket,id,applyCredit(id,invoiceId,amount));
 }
 private Credit applyCredit(Long id,Long invoiceId,BigDecimal amount) {
  if(amount!=null) amount=amount.setScale(2,java.math.RoundingMode.UNNECESSARY);
  var note=notes.lockById(id).orElseThrow(() -> new BusinessException("Unknown credit note"));
  customers.findByIdForUpdate(note.getCustomer().getId()).orElseThrow();
  var invoice=invoices.findByIdForUpdate(invoiceId).orElseThrow(() -> new BusinessException("Unknown invoice"));
  if(!"ISSUED".equals(note.getStatus()) || !note.getCustomer().getId().equals(invoice.getCustomer().getId()) || !com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus())) throw new BusinessException("Credit cannot be applied to this invoice");
  boolean deliveredInvoice="DELIVERED".equals(invoice.getDeliveryStatus());
  if(amount==null || amount.signum()<=0 || amount.compareTo(note.getAmount().subtract(note.getAppliedAmount()))>0 || (deliveredInvoice && amount.compareTo(invoice.getBalanceAmount())>0)) throw new BusinessException("Credit exceeds available amount or invoice balance");
  var allocation=new com.nbh.erp.salesreturn.entity.CreditAllocation(); allocation.setCreditNote(note);allocation.setInvoice(invoice);allocation.setAmount(amount);allocations.save(allocation);
  note.setAppliedAmount(note.getAppliedAmount().add(amount));if(note.getAppliedAmount().compareTo(note.getAmount())==0) note.setStatus("APPLIED");notes.save(note);
  invoice.setPaidAmount(invoice.getPaidAmount().add(amount));com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);invoices.save(invoice);balances.reconcile(note.getCustomer().getId());
  return dto(note);
 }
 @Transactional public BigDecimal applyAvailable(Long invoiceId) {
  var invoice=invoices.findByIdForUpdate(invoiceId).orElseThrow();
  customers.findByIdForUpdate(invoice.getCustomer().getId()).orElseThrow();
  BigDecimal applied=BigDecimal.ZERO;
  for(var candidate:notes.findByCustomerIdAndStatusOrderByIdAsc(invoice.getCustomer().getId(),"ISSUED")) {
   if(invoice.getBalanceAmount().signum()<=0)break;
   var note=notes.lockById(candidate.getId()).orElseThrow();
   if(!"ISSUED".equals(note.getStatus()) || "CANCELLED".equals(note.getSalesReturn().getStatus()))continue;
   var amount=note.getAmount().subtract(note.getAppliedAmount()).min(invoice.getBalanceAmount());
   if(amount.signum()>0){applyCredit(note.getId(),invoiceId,amount);applied=applied.add(amount);}
  }
  return applied;
 }
 @Transactional public void reverse(Long id,String reason) {
  var allocation=allocations.lockById(id).orElseThrow(() -> new BusinessException("Unknown allocation"));
  var note=notes.lockById(allocation.getCreditNote().getId()).orElseThrow(); customers.findByIdForUpdate(note.getCustomer().getId()).orElseThrow(); var invoice=invoices.findByIdForUpdate(allocation.getInvoice().getId()).orElseThrow();
  if(allocation.isReversed() || !com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus())) throw new BusinessException("Allocation is reversed or dependent transactions must be reversed first");
  BigDecimal shortfall=allocation.getAmount().subtract(invoice.getPaidAmount()).max(BigDecimal.ZERO);
  BigDecimal voidedAdvance=BigDecimal.ZERO;
  if(shortfall.signum()>0 && paymentRecords!=null && paymentAllocations!=null) {
   BigDecimal needed=shortfall;
   for(var candidate:paymentRecords.findBySourceInvoiceIdAndPaymentTypeAndStatus(invoice.getId(),"ADVANCE","COMPLETED")) {
    if(!"CREDIT_NOTE".equals(candidate.getPaymentMethod()) || needed.signum()<=0)continue;
    var advance=paymentRecords.findByIdForUpdate(candidate.getId()).orElseThrow();
    var used=paymentAllocations.findByPaymentIdAndReversedFalse(advance.getId()).stream().map(com.nbh.erp.payment.entity.PaymentAllocation::getAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
    if(used.signum()>0)continue;
    BigDecimal revert=advance.getAmount().min(needed);
    if(revert.compareTo(advance.getAmount())==0) {
     advance.setStatus("VOIDED");
     advance.setNotes((advance.getNotes()==null?"":advance.getNotes()+" | ")+"Reversed: "+reason);
    } else {
     advance.setAmount(advance.getAmount().subtract(revert));
     advance.setNotes((advance.getNotes()==null?"":advance.getNotes()+" | ")+"Partially reversed ("+revert+"): "+reason);
    }
    paymentRecords.save(advance);
    voidedAdvance=voidedAdvance.add(revert);
    needed=needed.subtract(revert);
   }
  }
  if(voidedAdvance.compareTo(shortfall)<0) throw new BusinessException("Allocation is reversed or dependent transactions must be reversed first");
  invoice.setPaidAmount(invoice.getPaidAmount().subtract(allocation.getAmount().subtract(voidedAdvance)).max(BigDecimal.ZERO));
  com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);invoices.save(invoice);
  note.setAppliedAmount(note.getAppliedAmount().subtract(allocation.getAmount()));note.setStatus("ISSUED");notes.save(note);allocation.setReversed(true);allocations.save(allocation);
  balances.reconcile(note.getCustomer().getId());
 }
}
