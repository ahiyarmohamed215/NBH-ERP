package com.nbh.erp.delivery.service;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.delivery.dto.*;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.entity.DeliveryCollection;
import com.nbh.erp.delivery.entity.DeliveryInvoiceOutcome;
import com.nbh.erp.delivery.repository.DeliveryCollectionRepository;
import com.nbh.erp.delivery.repository.DeliveryInvoiceOutcomeRepository;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.service.InvoiceBalances;
import com.nbh.erp.salesreturn.repository.SalesReturnRepository;
import com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto;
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
 private final DeliveryRepository trips;private final InvoiceRepository invoices;private final SalesReturnRepository returns;
 private final PaymentService payments;private final PaymentRepository paymentRecords;
 private final DeliveryService delivery;private final com.nbh.erp.customer.service.CustomerBalanceService balances;
 private final com.nbh.erp.audit.service.AuditLogService audit;
 private final com.nbh.erp.salesreturn.service.DeliveryReturnService deliveryReturns;
 private final DeliveryCollectionRepository collections;
 private final DeliveryInvoiceOutcomeRepository outcomes;
 private final com.nbh.erp.common.service.IdempotencyService idempotency;
 private final com.nbh.erp.salesreturn.repository.CreditAllocationRepository creditAllocations;

 public record OutstandingInvoice(Long invoiceId, String invoiceNumber, LocalDate invoiceDate, BigDecimal netTotal, BigDecimal balanceAmount) {}
 public record PreviewInvoice(InvoiceDto invoice,Map<Long,BigDecimal> returnable,boolean hasNonCashPayment,List<OutstandingInvoice> outstandingInvoices){
  public PreviewInvoice(InvoiceDto invoice,Map<Long,BigDecimal> returnable,boolean hasNonCashPayment){
   this(invoice,returnable,hasNonCashPayment,List.of());
  }
 }
 public record RecordedCollection(Long id, Long invoiceId, BigDecimal amount, String method, String reference, Boolean settlePreviousOutstanding) {
  static RecordedCollection from(DeliveryCollection row) {
   return new RecordedCollection(row.getId(), row.getInvoiceId(), row.getAmount(), row.getMethod(), row.getReference(),
       Boolean.TRUE.equals(row.getSettlePreviousOutstanding()));
  }
 }
 public record RecordedReturn(Long id, long version, Long customerId, String customerName, String returnNumber, BigDecimal amount) {}
 public record InvoiceOutcome(Long invoiceId, long version, String outcome, String reason) {
  static InvoiceOutcome from(DeliveryInvoiceOutcome row) {
   return new InvoiceOutcome(row.getInvoiceId(), row.getRecordVersion(), row.getOutcome(), row.getNotDeliveredReason());
  }
 }
 public record Preview(DeliveryDto trip,List<PreviewInvoice> invoices,List<DeliveryReturnDraftDto> returnDrafts,
                       List<com.nbh.erp.salesreturn.dto.SalesReturnDto> salesReturns,
                       List<RecordedCollection> collections, List<RecordedReturn> recordedReturns,
                       List<InvoiceOutcome> outcomes, boolean canRecord){}

 private List<RecordedReturn> recordedReturns(Long tripId) {
  return returns.findByDeliveryIdOrderByIdAsc(tripId).stream()
      .filter(row -> !Set.of("CANCELLED", "CANCELED", "DRAFT").contains(row.getStatus()))
      .map(row -> new RecordedReturn(row.getId(),row.getRecordVersion(),row.getCustomer().getId(),
          row.getCustomer().getName(),row.getReturnNumber(),row.getTotalAmount())).toList();
 }

 private boolean canRecord(Delivery trip) {
  return SecurityUtils.isAdministrator() || SecurityUtils.hasAuthority("DELIVERY_MANAGE")
      || (trip.getAssistantStaff() != null && SecurityUtils.getCurrentUserId()
          .filter(trip.getAssistantStaff().getId()::equals).isPresent());
 }

 private Delivery lockActiveTrip(Long id) {
  var trip = trips.findByIdForUpdate(id).orElseThrow(() -> new BusinessException("Delivery trip not found"));
  if (!canRecord(trip)) throw new org.springframework.security.access.AccessDeniedException("Trip is not assigned to you");
  if (!"IN_TRANSIT".equals(trip.getStatus())) throw new BusinessException("Only in-transit deliveries can accept new entries");
  return trip;
 }

 public record ArrivalRequest(
     @jakarta.validation.constraints.NotNull LocalDateTime arrivalTime,
     @jakarta.validation.constraints.Size(max=1000) String remarks,
     @jakarta.validation.constraints.NotNull Long expectedVersion) {}

 public record OutcomeRequest(
     @jakarta.validation.constraints.NotNull
     @jakarta.validation.constraints.Pattern(regexp="DELIVERED|NOT_DELIVERED|PENDING") String outcome,
     Long expectedVersion,
     @jakarta.validation.constraints.Size(max=1000) String reason) {}

 @Transactional
 public DeliveryDto recordArrival(Long tripId, ArrivalRequest request) {
  var trip = lockActiveTrip(tripId);
  var arrival = request.arrivalTime();
  if (arrival == null || (trip.getDepartureTime() != null && arrival.isBefore(trip.getDepartureTime()))) {
   throw new BusinessException("Enter an arrival date and time at or after departure");
  }
  String remarks = request.remarks() == null || request.remarks().isBlank() ? null : request.remarks().strip();
  if (arrival.equals(trip.getReportedArrivalTime()) && Objects.equals(remarks, trip.getArrivalRemarks())) {
   return DeliveryDto.from(trip);
  }
  if (!Objects.equals(request.expectedVersion(), trip.getRecordVersion())) {
   throw new BusinessException("Trip details changed. Refresh the trip before saving arrival.");
  }
  trip.setReportedArrivalTime(arrival);
  trip.setArrivalRemarks(remarks);
  var saved = trips.saveAndFlush(trip);
  audit.log("DELIVERY_ARRIVAL_REPORTED", "Delivery", trip.getDeliveryNumber(), "Arrival reported at " + arrival);
  return DeliveryDto.from(saved);
 }

 @Transactional
 public InvoiceOutcome recordOutcome(Long tripId, Long invoiceId, OutcomeRequest request) {
  var trip = lockActiveTrip(tripId);
  if (!Set.of("DELIVERED", "NOT_DELIVERED", "PENDING").contains(request.outcome()))
   throw new BusinessException("Select a delivery outcome");
  var existing = outcomes.findByDeliveryIdAndInvoiceId(tripId, invoiceId);
  if (existing.isPresent() && existing.get().getOutcome().equals(request.outcome()))
   return InvoiceOutcome.from(existing.get());
  if (existing.filter(row -> "NOT_DELIVERED".equals(row.getOutcome())).isPresent())
   throw new BusinessException("This invoice has already been returned to Pending Delivery.");
  if (existing.filter(row -> "DELIVERED".equals(row.getOutcome())).isPresent()) {
   if (!"PENDING".equals(request.outcome())) throw new BusinessException("Reopen the delivered invoice before changing its outcome.");
   SecurityUtils.requirePermission("DELIVERY_MANAGE");
  }
  if (!Objects.equals(request.expectedVersion(), existing.map(DeliveryInvoiceOutcome::getRecordVersion).orElse(null)))
   throw new BusinessException("The invoice outcome changed. Refresh the trip before saving.");
  var invoice = requireTripInvoice(trip, invoiceId);
  boolean notDelivered = "NOT_DELIVERED".equals(request.outcome());
  String reason = request.reason() != null && !request.reason().isBlank() ? request.reason().strip() : null;
  if (reason != null && reason.length() > 1000)
   throw new BusinessException("The reason must be 1,000 characters or fewer.");
  if (notDelivered) {
   if (reason == null)
    throw new BusinessException("Enter a reason for not delivering this invoice.");
   if (reason.length() > 1000)
    throw new BusinessException("The reason must be 1,000 characters or fewer.");
   var recorded = collections.findByDeliveryIdAndInvoiceId(tripId, invoiceId);
   if (!recorded.isEmpty()) {
    collections.deleteAll(recorded);
    collections.flush();
   }
   invoices.findByIdForUpdate(invoiceId).orElseThrow(() -> new BusinessException("Invoice is no longer available"));
   invoice.setDelivery(null);
   invoice.setDeliveryStatus("PENDING");
   invoice.setDeliveryDate(null);
   invoices.save(invoice);
   trip.getInvoices().remove(invoice);
  }
  var row = existing.orElseGet(() -> DeliveryInvoiceOutcome.builder().deliveryId(tripId).invoiceId(invoiceId).build());
  row.setOutcome(request.outcome());
  row.setNotDeliveredReason(reason);
  var saved = outcomes.saveAndFlush(row);
  audit.log("DELIVERY_INVOICE_OUTCOME", "Delivery", trip.getDeliveryNumber(),
      invoice.getInvoiceNumber() + " marked " + request.outcome());
  return InvoiceOutcome.from(saved);
 }

 private static Invoice requireTripInvoice(Delivery trip, Long invoiceId) {
  return trip.getInvoices().stream().filter(row -> row.getId().equals(invoiceId)).findFirst()
      .orElseThrow(() -> new BusinessException("Invoice is not on this delivery"));
 }

 private void requireOpenOutcome(Long tripId, Long invoiceId) {
  if (outcomes.findByDeliveryIdAndInvoiceId(tripId, invoiceId)
      .filter(row -> !"PENDING".equals(row.getOutcome())).isPresent()) {
   throw new BusinessException("This invoice is locked. Reopen a delivered invoice before changing its entries.");
  }
 }

 @Transactional
 public RecordedCollection recordCollection(Long tripId, Long invoiceId, InvoiceReconciliation.Collection request) {
  SecurityUtils.requirePermission("PAYMENT_CREATE");
  var trip = lockActiveTrip(tripId);
  var invoice = requireTripInvoice(trip, invoiceId);
  if (!InvoiceBalances.POSTED.contains(invoice.getStatus())) throw new BusinessException("Only posted invoices can accept a payment");
  com.nbh.erp.customer.repository.CustomerRepository.requireActive(invoice.getCustomer());
  validateCollection(request);
  var ticket = idempotency.reserve("recordDeliveryCollection", List.of(tripId, invoiceId, request));
  if (ticket != null && ticket.getResourceId() != null) {
   return collections.findByIdAndDeliveryId(ticket.getResourceId(), tripId).map(RecordedCollection::from)
       .orElseThrow(() -> new BusinessException("That payment was removed. Open a new payment entry."));
  }
  requireOpenOutcome(tripId, invoiceId);
  if (isDeferred(request.method()) && collections.findByDeliveryIdAndInvoiceId(tripId, invoiceId)
      .stream().anyMatch(row -> isDeferred(row.getMethod())))
   throw new BusinessException("Remove the existing credit or bill-to-bill terms before recording new terms.");
  var saved = collections.save(DeliveryCollection.builder().deliveryId(tripId).invoiceId(invoiceId)
      .amount(request.amount()).method(request.method()).reference(request.reference())
      .settlePreviousOutstanding(Boolean.TRUE.equals(request.settlePreviousOutstanding()))
      .recordedAt(DeliveryService.nowInBusinessZone()).build());
  audit.log(isDeferred(request.method()) ? "DELIVERY_TERMS_RECORDED" : "DELIVERY_COLLECTION_RECORDED", "Delivery", trip.getDeliveryNumber(),
      "Recorded " + request.amount() + " " + request.method() + " for " + invoice.getInvoiceNumber());
  return idempotency.complete(ticket, saved.getId(), RecordedCollection.from(saved));
 }

 @Transactional
 public void removeCollection(Long tripId, Long collectionId) {
  SecurityUtils.requirePermission("PAYMENT_CREATE");
  var trip = lockActiveTrip(tripId);
  collections.findByIdAndDeliveryId(collectionId, tripId).ifPresent(row -> {
   requireOpenOutcome(tripId, row.getInvoiceId());
   collections.delete(row);
   audit.log("DELIVERY_COLLECTION_REMOVED", "Delivery", trip.getDeliveryNumber(), "Removed collection " + collectionId);
  });
 }

 @Transactional
 public List<com.nbh.erp.salesreturn.dto.SalesReturnDto> recordReturn(Long tripId, Long invoiceId, DeliveryReturnDraftDto.Create request) {
  SecurityUtils.requirePermission("SALES_RETURN");
  var trip = lockActiveTrip(tripId);
  var invoice = requireTripInvoice(trip, invoiceId);
  requireOpenOutcome(tripId, invoiceId);
  return deliveryReturns.recordTripReturn(tripId, invoice.getCustomer().getId(), request);
 }

 private static boolean isDeferred(String method) {
  return "CREDIT".equals(method) || "BILL_TO_BILL".equals(method);
 }

 private static void validateCollection(InvoiceReconciliation.Collection row) {
  if(row == null || row.amount()==null || row.amount().signum()<=0 || row.amount().stripTrailingZeros().scale()>2
      || row.method()==null || !Set.of("CASH","CHEQUE","BANK_TRANSFER","CARD","ONLINE","CREDIT","BILL_TO_BILL").contains(row.method()))
   throw new BusinessException("Enter a valid payment amount and method");
  if(!"CASH".equals(row.method()) && !isDeferred(row.method()) && (row.reference()==null || row.reference().isBlank()))
   throw new BusinessException("Enter a reference or cheque number for non-cash payments");
 }
 private boolean nonCash(Long id){return paymentRecords.findByInvoiceId(id).stream().anyMatch(p->"COMPLETED".equals(p.getStatus()) && "INVOICE_PAYMENT".equals(p.getPaymentType()) && !"CASH".equals(p.getPaymentMethod()));}
 @Transactional(readOnly=true) public Preview preview(Long id){
  if (!SecurityUtils.canRead("DELIVERY")) throw new org.springframework.security.access.AccessDeniedException("Delivery access required");
  var trip=trips.findById(id).orElseThrow(()->new BusinessException("Delivery trip not found"));
  if(!"IN_TRANSIT".equals(trip.getStatus()))throw new BusinessException("Only in-transit trips can be reconciled");
  var decisions = outcomes.findByDeliveryId(id);
  var tripInvoices = new TreeMap<Long, Invoice>();
  trip.getInvoices().forEach(invoice -> tripInvoices.put(invoice.getId(), invoice));
  var detached = decisions.stream().filter(row -> "NOT_DELIVERED".equals(row.getOutcome()))
      .map(DeliveryInvoiceOutcome::getInvoiceId).filter(invoiceId -> !tripInvoices.containsKey(invoiceId)).toList();
  invoices.findAllById(detached).forEach(invoice -> tripInvoices.put(invoice.getId(), invoice));
  var rows=tripInvoices.values().stream().map(i->{
   var available=new LinkedHashMap<Long,BigDecimal>();for(var line:i.getItems())available.put(line.getId(),line.getQuantity().subtract(returns.returnedQuantity(line.getId())).max(BigDecimal.ZERO));
   var dto=accounts.enrich(InvoiceDto.from(i));
   dto.setAppliedSalesReturns(creditAllocations.findByInvoiceIdAndReversedFalseOrderByIdAsc(i.getId()).stream().map(InvoiceDto.AppliedSalesReturn::from).toList());
   List<OutstandingInvoice> prior=invoices.findCarriedOutstandingForTarget(i.getId()).stream()
       .map(p->new OutstandingInvoice(p.getId(),p.getInvoiceNumber(),p.getInvoiceDate(),p.getNetTotal(),p.getBalanceAmount())).toList();
   return new PreviewInvoice(dto,available,nonCash(i.getId()),prior);}).toList();
  return new Preview(DeliveryDto.from(trip,true),rows,deliveryReturns.forTrip(id),List.of(),
      collections.findByDeliveryIdOrderByIdAsc(id).stream().map(RecordedCollection::from).toList(),
      recordedReturns(id),decisions.stream().map(InvoiceOutcome::from).toList(),canRecord(trip));
 }
 @Transactional public DeliveryDto complete(Long id,UpdateDeliveryStatusRequest request){
  SecurityUtils.requirePermission("DELIVERY_MANAGE");
  var trip=trips.findByIdForUpdate(id).orElseThrow(()->new BusinessException("Delivery trip not found"));
  if(!"IN_TRANSIT".equals(trip.getStatus()))throw new BusinessException("Only in-transit trips can be completed; refresh the trip list");
  if(trip.getRejectedReturns().stream().anyMatch(r->!"CANCELLED".equals(r.getStatus())) && (request==null || !Boolean.TRUE.equals(request.getRejectedGoodsConfirmed())))throw new BusinessException("Confirm rejected goods were handed back to customers");
  if(request==null || request.getReconciliation()==null)throw new BusinessException("Review payments for every invoice before completing the trip");
  if (request.getExpectedTripVersion() != null && request.getExpectedTripVersion() != trip.getRecordVersion()) {
   throw new BusinessException("Trip details changed. Refresh and review the reported arrival before completing the trip.");
  }
  var savedCollections = collections.findByDeliveryIdOrderByIdAsc(id);
  if (request.getReviewedCollectionIds() != null
      && !request.getReviewedCollectionIds().equals(savedCollections.stream().map(DeliveryCollection::getId).toList()))
   throw new BusinessException("Trip payments changed. Refresh the trip and review the latest totals.");
  if (request.getReviewedReturnVersions() != null
      && !request.getReviewedReturnVersions().equals(recordedReturns(id).stream()
          .collect(java.util.stream.Collectors.toMap(RecordedReturn::id, RecordedReturn::version))))
   throw new BusinessException("Trip returns changed. Refresh the trip and review the latest totals.");
  var collectionsByInvoice = savedCollections.stream().collect(java.util.stream.Collectors.groupingBy(DeliveryCollection::getInvoiceId));
  var decisions = outcomes.findByDeliveryId(id).stream()
      .collect(java.util.stream.Collectors.toMap(DeliveryInvoiceOutcome::getInvoiceId, row -> row));
  var notDelivered = decisions.values().stream().filter(row -> "NOT_DELIVERED".equals(row.getOutcome()))
      .map(DeliveryInvoiceOutcome::getInvoiceId).collect(java.util.stream.Collectors.toSet());
  var entries=request.getReconciliation();var ids=new HashSet<Long>();var tripIds=new HashSet<>(trip.getInvoices().stream().map(Invoice::getId).toList());
  tripIds.addAll(notDelivered);
  for(var entry:entries)if(entry==null || entry.invoiceId()==null || !ids.add(entry.invoiceId()) || !tripIds.contains(entry.invoiceId()))throw new BusinessException("Select each trip invoice once");
  if(!ids.equals(tripIds))throw new BusinessException("Review every invoice in this trip");
  var reviewed = request.getReviewedOutcomeVersions();
  boolean validateOutcomes = reviewed != null || !decisions.isEmpty()
      || savedCollections.stream().anyMatch(row -> isDeferred(row.getMethod()));
  if (reviewed != null && !reviewed.equals(decisions.values().stream()
      .collect(java.util.stream.Collectors.toMap(DeliveryInvoiceOutcome::getInvoiceId, DeliveryInvoiceOutcome::getRecordVersion))))
   throw new BusinessException("Invoice outcomes changed. Refresh the trip and review the latest decisions.");
  if (validateOutcomes && (!decisions.keySet().equals(tripIds) || decisions.values().stream().anyMatch(row -> "PENDING".equals(row.getOutcome()))))
   throw new BusinessException("Mark each invoice Delivered or Not Delivered before completing the trip.");
  for(var entry:entries.stream().sorted(Comparator.comparing(InvoiceReconciliation::invoiceId)).toList()){
   var saved = collectionsByInvoice.getOrDefault(entry.invoiceId(), List.of());
   if (notDelivered.contains(entry.invoiceId())) {
    if (!saved.isEmpty() || (entry.payments() != null && !entry.payments().isEmpty()))
     throw new BusinessException("Remove payments or terms from invoices marked Not Delivered");
    continue;
   }
   var invoice=invoices.findByIdForUpdate(entry.invoiceId()).orElseThrow();
   if(entry.expectedVersion()==null || entry.expectedVersion()!=invoice.getRecordVersion())throw new BusinessException("Invoice changed. Reopen trip completion and check the latest balances");
   if(!InvoiceBalances.POSTED.contains(invoice.getStatus()))throw new BusinessException("Only posted invoices can be reconciled");
   com.nbh.erp.customer.repository.CustomerRepository.requireActive(invoice.getCustomer());
   if(entry.payments()==null)throw new BusinessException("Review payments for every invoice");
   if(!entry.payments().isEmpty())SecurityUtils.requirePermission("PAYMENT_CREATE");
   if(entry.returns()!=null && !entry.returns().isEmpty())throw new BusinessException("Create sales returns separately from Sales Returns");
   var deferred = saved.stream().filter(row -> isDeferred(row.getMethod())).findFirst();
   boolean nonCash=nonCash(invoice.getId()) || entry.payments().stream().anyMatch(p->!"CASH".equals(p.method()))
       || saved.stream().anyMatch(p->!"CASH".equals(p.getMethod()) && !isDeferred(p.getMethod()));
   if(nonCash && invoice.getCashDiscountAmount().signum()>0){
    var removed=invoice.getCashDiscountAmount();var base=invoice.getSubtotal().subtract(invoice.getDiscountAmount());
    invoice.setCashDiscountAmount(BigDecimal.ZERO);invoice.setTaxAmount(base.multiply(invoice.getTaxRate()).divide(new BigDecimal("100"),2,RoundingMode.HALF_UP));invoice.setNetTotal(base.add(invoice.getTaxAmount()));InvoiceBalances.recalculate(invoice);
    audit.log("DELIVERY_CASH_DISCOUNT_REMOVED","Invoice",invoice.getInvoiceNumber(),"Non-cash collection on "+trip.getDeliveryNumber()+"; discount removed: "+removed);
   }
   payments.settleReturnCreditAdvance(invoice, trip.getDeliveryNumber(), LocalDate.now(ZoneId.of("Asia/Colombo")));
   var methods = new HashSet<String>();
   var settleOutstandingCustomer = new LinkedHashSet<Long>();
   for (var row : saved) {
    if (isDeferred(row.getMethod())) continue;
    boolean settlePrior = Boolean.TRUE.equals(row.getSettlePreviousOutstanding());
    if (settlePrior) settleOutstandingCustomer.add(invoice.getCustomer().getId());
    postCollection(invoice, trip, row.getAmount(), row.getMethod(), row.getReference(), row.getRecordedAt().toLocalDate(), settlePrior);
    methods.add(row.getMethod());
   }
   for(var row:entry.payments()){
    validateCollection(row);
    if (isDeferred(row.method())) throw new BusinessException("Record credit or bill-to-bill terms on the invoice first");
    boolean settlePrior = Boolean.TRUE.equals(row.settlePreviousOutstanding());
    if (settlePrior) settleOutstandingCustomer.add(invoice.getCustomer().getId());
    postCollection(invoice, trip, row.amount(), row.method(), row.reference(), DeliveryService.nowInBusinessZone().toLocalDate(), settlePrior);
    methods.add(row.method());
   }
   if(!methods.isEmpty())invoice.setPaymentMethod(methods.size()==1?methods.iterator().next():"MIXED");
   if (validateOutcomes || !settleOutstandingCustomer.isEmpty()) {
    for (var prior : invoices.lockCarriedOutstandingForTarget(invoice.getId())) {
     payments.applyAvailableAdvances(prior.getId(), List.of(prior.getId(), invoice.getId()), tripIds);
    }
   }
   payments.applyAvailableAdvances(invoice.getId(), List.of(invoice.getId()), tripIds);
   if (validateOutcomes) {
    var unpaidPrior = invoices.lockCarriedOutstandingForTarget(invoice.getId());
    if (!unpaidPrior.isEmpty()) {
     BigDecimal priorDue = unpaidPrior.stream().map(Invoice::getBalanceAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
     throw new BusinessException(invoice.getInvoiceNumber() + ": Collect at least LKR "
         + priorDue.setScale(2, RoundingMode.HALF_UP).toPlainString()
         + " to settle previous outstanding before marking Delivered.");
    }
   }
   if (validateOutcomes && deferred.isPresent() && deferred.get().getAmount().compareTo(invoice.getBalanceAmount()) != 0) {
    throw new BusinessException(invoice.getInvoiceNumber() + ": credit or bill-to-bill terms must equal the remaining balance of "
        + invoice.getBalanceAmount().toPlainString());
   }
   invoices.save(invoice);accounts.releaseUnusedCarriedBalancesAfterDelivery(invoice.getId());balances.reconcile(invoice.getCustomer().getId());
  }
  if(request.getNotes()!=null && !request.getNotes().isBlank())trip.setNotes((trip.getNotes()==null?"":trip.getNotes()+"\n")+"Trip reconciliation: "+request.getNotes().trim());
  audit.log("DELIVERY_RECONCILIATION","Delivery",trip.getDeliveryNumber(),"Reviewed "+entries.size()+" invoices; payments committed with trip completion");
  var result=delivery.completeDelivery(id,request,notDelivered);
  trip.getInvoices().stream().map(i->i.getCustomer().getId()).distinct().forEach(customerId->{
   payments.applyUnassignedAdvancesToUnassignedOutstandings(customerId);
   balances.reconcile(customerId);
  });
  return result;
 }

 private void postCollection(Invoice invoice, Delivery trip, BigDecimal amount, String method, String reference, LocalDate date, boolean settlePreviousOutstanding) {
  BigDecimal remaining = amount;
  var settledNotes = new ArrayList<String>();
  if (settlePreviousOutstanding && remaining.signum() > 0) {
   for (var prior : invoices.lockCarriedOutstandingForTarget(invoice.getId())) {
    if (remaining.signum() <= 0) break;
    BigDecimal due = prior.getBalanceAmount();
    if (due == null || due.signum() <= 0) continue;
    BigDecimal applied = remaining.min(due);
    payments.receiveForDelivery(
        CreatePaymentRequest.builder().invoiceId(prior.getId()).amount(applied).paymentMethod(method)
            .referenceNumber(reference).paymentDate(date)
            .notes("Settled outstanding via " + invoice.getInvoiceNumber() + " (Delivery " + trip.getDeliveryNumber() + ")")
            .build(),
        invoice, null, amount);
    settledNotes.add(prior.getInvoiceNumber() + " (LKR " + applied.setScale(2, RoundingMode.HALF_UP).toPlainString() + ")");
    remaining = remaining.subtract(applied);
   }
  }
  if (remaining.signum() > 0) {
   String note = "Collected on delivery " + trip.getDeliveryNumber()
       + (settledNotes.isEmpty() ? "" : "; settled prior outstanding: " + String.join(", ", settledNotes));
   payments.receiveForDelivery(CreatePaymentRequest.builder().invoiceId(invoice.getId()).amount(remaining).paymentMethod(method)
       .referenceNumber(reference).paymentDate(date).notes(note).build());
  }
 }
}
