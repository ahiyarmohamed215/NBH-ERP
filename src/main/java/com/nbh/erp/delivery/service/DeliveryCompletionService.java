package com.nbh.erp.delivery.service;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.delivery.dto.*;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.service.InvoiceBalances;
import com.nbh.erp.salesreturn.repository.SalesReturnRepository;
import com.nbh.erp.salesreturn.service.SalesReturnService;
import com.nbh.erp.salesreturn.dto.CreateSalesReturnRequest;
import com.nbh.erp.payment.service.PaymentService;
import com.nbh.erp.payment.repository.PaymentRepository;
import com.nbh.erp.payment.dto.CreatePaymentRequest;
import com.nbh.erp.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import java.math.*;
import java.time.*;
@Service @RequiredArgsConstructor
public class DeliveryCompletionService {
 private final com.nbh.erp.customer.service.CustomerAccountService accounts;
 private final com.nbh.erp.salesreturn.service.CreditNoteService returnCredits;
 private final DeliveryRepository trips;private final InvoiceRepository invoices;private final SalesReturnRepository returns;
 private final SalesReturnService returnService;private final PaymentService payments;private final PaymentRepository paymentRecords;
 private final DeliveryService delivery;private final com.nbh.erp.customer.service.CustomerBalanceService balances;
 private final com.nbh.erp.audit.service.AuditLogService audit;
 private final com.nbh.erp.salesreturn.service.DeliveryReturnService deliveryReturns;
 public record PreviewInvoice(InvoiceDto invoice,Map<Long,BigDecimal> returnable,boolean hasNonCashPayment){}
 public record Preview(DeliveryDto trip,List<PreviewInvoice> invoices,List<com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto> returnDrafts,List<com.nbh.erp.salesreturn.dto.SalesReturnDto> salesReturns){}
 private boolean nonCash(Long id){return paymentRecords.findByInvoiceId(id).stream().anyMatch(p->"COMPLETED".equals(p.getStatus()) && "INVOICE_PAYMENT".equals(p.getPaymentType()) && !"CASH".equals(p.getPaymentMethod()));}
 @Transactional(readOnly=true) public Preview preview(Long id){
  SecurityUtils.requirePermission("DELIVERY_MANAGE");
  var trip=trips.findById(id).orElseThrow(()->new BusinessException("Delivery trip not found"));
  if(!"IN_TRANSIT".equals(trip.getStatus()))throw new BusinessException("Only in-transit trips can be reconciled");
  var rows=trip.getInvoices().stream().sorted(Comparator.comparing(com.nbh.erp.sales.entity.Invoice::getId)).map(i->{
   var available=new LinkedHashMap<Long,BigDecimal>();for(var line:i.getItems())available.put(line.getId(),line.getQuantity().subtract(returns.returnedQuantity(line.getId())).max(BigDecimal.ZERO));
   var dto=accounts.enrich(InvoiceDto.from(i));
   dto.setCustomerAdvanceBalance(dto.getCustomerAdvanceBalance().subtract(returnCredits.availableForCustomer(i.getCustomer().getId())).max(BigDecimal.ZERO));
   return new PreviewInvoice(dto,available,nonCash(i.getId()));}).toList();
  return new Preview(DeliveryDto.from(trip,true),rows,List.of(),List.of());
 }
 @Transactional public DeliveryDto complete(Long id,UpdateDeliveryStatusRequest request){
  SecurityUtils.requirePermission("DELIVERY_MANAGE");
  var trip=trips.findByIdForUpdate(id).orElseThrow(()->new BusinessException("Delivery trip not found"));
  if(!"IN_TRANSIT".equals(trip.getStatus()))throw new BusinessException("Only in-transit trips can be completed; refresh the trip list");
  if(trip.getRejectedReturns().stream().anyMatch(r->!"CANCELLED".equals(r.getStatus())) && (request==null || !Boolean.TRUE.equals(request.getRejectedGoodsConfirmed())))throw new BusinessException("Confirm rejected goods were handed back to customers");
  if(request==null || request.getReconciliation()==null)throw new BusinessException("Review payments for every invoice before completing the trip");
  var entries=request.getReconciliation();var ids=new HashSet<Long>();var tripIds=new HashSet<>(trip.getInvoices().stream().map(com.nbh.erp.sales.entity.Invoice::getId).toList());
  for(var entry:entries)if(entry==null || entry.invoiceId()==null || !ids.add(entry.invoiceId()) || !tripIds.contains(entry.invoiceId()))throw new BusinessException("Select each trip invoice once");
  if(!ids.equals(tripIds))throw new BusinessException("Review every invoice in this trip");
  for(var entry:entries.stream().sorted(Comparator.comparing(InvoiceReconciliation::invoiceId)).toList()){
   var invoice=invoices.findByIdForUpdate(entry.invoiceId()).orElseThrow();
   if(entry.expectedVersion()==null || entry.expectedVersion()!=invoice.getRecordVersion())throw new BusinessException("Invoice changed. Reopen trip completion and check the latest balances");
   if(!InvoiceBalances.POSTED.contains(invoice.getStatus()))throw new BusinessException("Only posted invoices can be reconciled");
   com.nbh.erp.customer.repository.CustomerRepository.requireActive(invoice.getCustomer());
   if(entry.payments()==null)throw new BusinessException("Review payments for every invoice");
   if(!entry.payments().isEmpty())SecurityUtils.requirePermission("PAYMENT_CREATE");
   if(entry.returns()!=null && !entry.returns().isEmpty())throw new BusinessException("Create sales returns separately from Sales Returns");
   boolean nonCash=nonCash(invoice.getId()) || entry.payments().stream().anyMatch(p->!"CASH".equals(p.method()));
   if(nonCash && invoice.getCashDiscountAmount().signum()>0){
    var removed=invoice.getCashDiscountAmount();var base=invoice.getSubtotal().subtract(invoice.getDiscountAmount());
    invoice.setCashDiscountAmount(BigDecimal.ZERO);invoice.setTaxAmount(base.multiply(invoice.getTaxRate()).divide(new BigDecimal("100"),2,RoundingMode.HALF_UP));invoice.setNetTotal(base.add(invoice.getTaxAmount()));InvoiceBalances.recalculate(invoice);
    audit.log("DELIVERY_CASH_DISCOUNT_REMOVED","Invoice",invoice.getInvoiceNumber(),"Non-cash collection on "+trip.getDeliveryNumber()+"; discount removed: "+removed);
   }
   for(var row:entry.payments()){
    if(row.amount()==null || row.amount().signum()<=0 || row.amount().stripTrailingZeros().scale()>2 || !Set.of("CASH","CHEQUE","BANK_TRANSFER","CARD","ONLINE").contains(row.method()))throw new BusinessException("Enter valid payment amounts and methods");
    if(!"CASH".equals(row.method()) && (row.reference()==null || row.reference().isBlank()))throw new BusinessException("Enter a reference or cheque number for non-cash payments");
    payments.receiveForDelivery(CreatePaymentRequest.builder().invoiceId(invoice.getId()).amount(row.amount()).paymentMethod(row.method()).referenceNumber(row.reference()).paymentDate(LocalDate.now(ZoneId.of("Asia/Colombo"))).notes("Collected on delivery "+trip.getDeliveryNumber()).build());
   }
   if(!entry.payments().isEmpty())invoice.setPaymentMethod(entry.payments().stream().map(InvoiceReconciliation.Collection::method).distinct().count()==1?entry.payments().getFirst().method():"MIXED");
   payments.applyAvailableAdvances(invoice.getId());
   invoices.save(invoice);balances.reconcile(invoice.getCustomer().getId());
  }
  if(request.getNotes()!=null && !request.getNotes().isBlank())trip.setNotes((trip.getNotes()==null?"":trip.getNotes()+"\n")+"Trip reconciliation: "+request.getNotes().trim());
  audit.log("DELIVERY_RECONCILIATION","Delivery",trip.getDeliveryNumber(),"Reviewed "+entries.size()+" invoices; payments committed with trip completion");
  var result=delivery.completeDelivery(id,request);
  trip.getInvoices().stream().map(i->i.getCustomer().getId()).distinct().forEach(balances::reconcile);
  return result;
 }
}
