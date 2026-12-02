package com.nbh.erp.salesreturn.service;

import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.salesreturn.dto.CreateSalesReturnRequest;
import com.nbh.erp.salesreturn.dto.SalesReturnDto;
import com.nbh.erp.salesreturn.entity.CreditNote;
import com.nbh.erp.salesreturn.entity.SalesReturn;
import com.nbh.erp.salesreturn.entity.SalesReturnItem;
import com.nbh.erp.salesreturn.repository.CreditNoteRepository;
import com.nbh.erp.salesreturn.repository.CreditAllocationRepository;
import com.nbh.erp.salesreturn.repository.SalesReturnRepository;
import com.nbh.erp.sequence.service.DocumentSequenceService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Set;

@Slf4j
@Service
@RequiredArgsConstructor
public class SalesReturnService {
    private final com.nbh.erp.common.service.IdempotencyService idempotency;

    private final SalesReturnRepository salesReturnRepository;
    private final CreditNoteRepository creditNoteRepository;
    private final CreditAllocationRepository creditAllocations;
    private final CreditNoteService creditNotes;
    private final InvoiceRepository invoiceRepository;
    private final ProductRepository productRepository;
    private final CustomerRepository customerRepository;
    private final StockService stockService;
    private final DocumentSequenceService sequenceService;
    private final com.nbh.erp.customer.service.CustomerBalanceService customerBalances;
    private final com.nbh.erp.audit.service.AuditLogService auditLogService;
    private final com.nbh.erp.customerrange.service.CustomerRangeService customerRangeService;
    private final com.nbh.erp.payment.repository.PaymentRepository paymentRepository;
    private final com.nbh.erp.delivery.repository.DeliveryRepository deliveries;

    private BigDecimal lockedReturnedQuantity(Long lineId) {
        return salesReturnRepository.lockReturnedItems(lineId).stream().map(SalesReturnItem::getQuantity).reduce(BigDecimal.ZERO,BigDecimal::add);
    }

    public static BigDecimal originalInvoiceDeduction(SalesReturn record,BigDecimal creditAmount) {
        if(record.isCarryForwardCredit() || !"CREDIT_NOTE".equals(record.getReturnType()) || Set.of("CANCELLED","CANCELED","DRAFT","REJECTED").contains(record.getStatus()))return BigDecimal.ZERO;
        return record.getTotalAmount().subtract(creditAmount==null?BigDecimal.ZERO:creditAmount).max(BigDecimal.ZERO);
    }

    private SalesReturnDto toDto(SalesReturn record) {
        var dto = SalesReturnDto.from(record);
        if (record.getDeliveryId() != null) {
            deliveries.findById(record.getDeliveryId()).ifPresent(trip -> dto.setDeliveryNumber(trip.getDeliveryNumber()));
        }
        if (record.getRejectedDelivery() != null) {
            dto.setRejectedDeliveryId(record.getRejectedDelivery().getId());
            dto.setRejectedDeliveryNumber(record.getRejectedDelivery().getDeliveryNumber());
            dto.setRejectedDeliveryStatus(record.getRejectedDelivery().getStatus());
        }
        creditNoteRepository.findBySalesReturnId(record.getId()).ifPresent(note -> {
            dto.setCreditNoteId(note.getId());
            dto.setCreditNoteNumber(note.getCreditNoteNumber());
            dto.setCreditAmount(note.getAmount());
            dto.setAvailableCredit("VOID".equals(note.getStatus()) ? BigDecimal.ZERO : note.getAmount().subtract(note.getAppliedAmount()));
        });
        if (Set.of("APPROVED", "GOOD_RETURN", "DAMAGED").contains(dto.getStatus()) && dto.getCreditAmount() != null) {
            dto.setAppliedCredit(dto.getCreditAmount().subtract(dto.getAvailableCredit()));
            if (dto.getAppliedCredit().signum() > 0) {
                dto.setStatus(dto.getAvailableCredit().signum() == 0 ? "APPLIED_TO_INVOICE" : "PARTIALLY_APPLIED_TO_INVOICE");
            }
        }

        dto.setOriginalInvoiceDeduction(originalInvoiceDeduction(record,dto.getCreditAmount()));

        SalesReturnStatus.apply(dto);

        return dto;
    }

    @Transactional(readOnly=true)
    public java.util.List<com.nbh.erp.salesreturn.dto.ReturnableLine> eligibleLines(Long customerId,String query) {
        return eligibleLines(customerId,query,null);
    }

    @Transactional(readOnly=true)
    public java.util.List<com.nbh.erp.salesreturn.dto.ReturnableLine> eligibleLines(Long customerId,String query,Long excludeDraftId) {
        return eligibleLines(customerId,query,excludeDraftId,null);
    }

    @Transactional(readOnly=true)
    public java.util.List<com.nbh.erp.salesreturn.dto.ReturnableLine> eligibleLinesForDelivery(Long customerId,Long deliveryId,String query) {
        return eligibleLines(customerId,query,null,deliveryId);
    }

    private static boolean isReturnableInvoice(Invoice invoice) {
        if (invoice == null || !com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus())) {
            return false;
        }
        String ds = invoice.getDeliveryStatus() == null ? "" : invoice.getDeliveryStatus().trim().toUpperCase(java.util.Locale.ROOT);
        String tripStatus = invoice.getDelivery() != null && invoice.getDelivery().getStatus() != null
                ? invoice.getDelivery().getStatus().trim().toUpperCase(java.util.Locale.ROOT)
                : null;
        String tripType = invoice.getDelivery() != null && invoice.getDelivery().getDeliveryType() != null
                ? invoice.getDelivery().getDeliveryType().trim().toUpperCase(java.util.Locale.ROOT)
                : null;
        if (tripStatus != null && !Set.of("IN_TRANSIT", "DELIVERED").contains(tripStatus)) {
            return false;
        }
        if ("PICKUP".equals(tripType) && "DELIVERED".equals(tripStatus)) {
            return true;
        }
        return Set.of("DELIVERED", "PICKUP", "OUT_FOR_DELIVERY", "IN_TRANSIT").contains(ds);
    }

    private java.util.List<com.nbh.erp.salesreturn.dto.ReturnableLine> eligibleLines(Long customerId,String query,Long excludeDraftId,Long deliveryId) {
        var customer=customerRepository.findById(customerId).orElseThrow(()->new ResourceNotFoundException("Customer","id",customerId));CustomerRepository.requireActive(customer);
        String search=query==null?"":query.trim().toLowerCase(java.util.Locale.ROOT);
        var draftedRemaining=new java.util.HashMap<Long,BigDecimal>();
        for(var draft:salesReturnRepository.findActiveCustomerDrafts(customerId,excludeDraftId)) {
            for(var item:draft.getItems()) {
                if(!"REJECTED".equals(item.getConditionType()) && item.getProduct()!=null && item.getQuantity()!=null && item.getQuantity().signum()>0) {
                    draftedRemaining.merge(item.getProduct().getId(),item.getQuantity(),BigDecimal::add);
                }
            }
        }
        var result=new java.util.ArrayList<com.nbh.erp.salesreturn.dto.ReturnableLine>();
        var candidateInvoices=deliveryId==null?invoiceRepository.findReturnableCustomerInvoices(customerId):invoiceRepository.findReturnableCustomerInvoicesForDelivery(customerId,deliveryId);
        for(var invoice:candidateInvoices) {
          boolean deliveryEligible=isReturnableInvoice(invoice)
                  || (deliveryId!=null && invoice.getDelivery()!=null && deliveryId.equals(invoice.getDelivery().getId()) && ("OUT_FOR_DELIVERY".equals(invoice.getDeliveryStatus()) || "IN_TRANSIT".equals(invoice.getDeliveryStatus())));
          if(!deliveryEligible || invoice.getInvoiceDate().isAfter(LocalDate.now(CustomerRangeServiceZone.ZONE)))continue;
          for(var line:invoice.getItems()) {
            var product=line.getProduct();
            if(!search.isEmpty() && !(product.getName()+" "+product.getSku()).toLowerCase(java.util.Locale.ROOT).contains(search))continue;
            var returned=salesReturnRepository.returnedQuantity(line.getId());var available=line.getQuantity().subtract(returned);
            if(available.signum()<=0)continue;
            var drafted=draftedRemaining.getOrDefault(product.getId(),BigDecimal.ZERO);
            if(drafted.signum()>0) {
                var deduct=drafted.min(available);
                available=available.subtract(deduct);
                draftedRemaining.put(product.getId(),drafted.subtract(deduct));
            }
            if(available.signum()<=0)continue;
            String invoiceDeliveryType=invoice.getDelivery()!=null?invoice.getDelivery().getDeliveryType():null;
            result.add(new com.nbh.erp.salesreturn.dto.ReturnableLine(invoice.getId(),invoice.getInvoiceNumber(),invoice.getInvoiceDate(),line.getId(),product.getId(),product.getSku(),product.getName(),line.fulfillmentWarehouse().getName(),line.getQuantity(),returned,available,line.getUnitPrice(),line.getDiscountRate(),line.getDiscountAmount().divide(line.getQuantity(),6,java.math.RoundingMode.HALF_UP),invoice.getSubtotal().signum()==0?BigDecimal.ZERO:invoice.getDiscountAmount().multiply(new BigDecimal("100")).divide(invoice.getSubtotal(),6,java.math.RoundingMode.HALF_UP),invoice.getSubtotal().signum()==0?BigDecimal.ZERO:invoice.getCashDiscountAmount().multiply(new BigDecimal("100")).divide(invoice.getSubtotal(),6,java.math.RoundingMode.HALF_UP),invoice.getTaxRate(),invoice.getSubtotal().signum()==0?BigDecimal.ZERO:line.getTotalPrice().multiply(invoice.getNetTotal()).divide(line.getQuantity().multiply(invoice.getSubtotal()),12,java.math.RoundingMode.HALF_UP),invoice.getDeliveryStatus(),invoiceDeliveryType));
        }
        }
        return result;
    }

    @Transactional
    public java.util.List<SalesReturnDto> createCustomerReturn(com.nbh.erp.salesreturn.dto.CustomerReturnRequest request) {
        return createCustomerReturn(request,null);
    }

    @Transactional
    public java.util.List<SalesReturnDto> submitCustomerDraft(Long id,com.nbh.erp.salesreturn.dto.CustomerReturnRequest request) {
        return createCustomerReturn(request,id);
    }

    private java.util.List<SalesReturnDto> createCustomerReturn(com.nbh.erp.salesreturn.dto.CustomerReturnRequest request,Long draftId) {
        var ticket=idempotency.reserve(draftId==null?"createCustomerSalesReturn":"submitCustomerSalesReturnDraft:"+draftId,request);
        if(ticket!=null && ticket.getResourceId()!=null) {
            var first=salesReturnRepository.findById(ticket.getResourceId()).orElseThrow();
            return (first.getSubmissionReference()==null?salesReturnRepository.findByBatchReferenceOrderByIdAsc(first.getBatchReference()):salesReturnRepository.findBySubmissionReferenceOrderByIdAsc(first.getSubmissionReference())).stream().map(this::toDto).toList();
        }
        SalesReturn draft=draftId==null?null:requireCustomerDraft(draftId);
        if(draft!=null && !draft.getCustomer().getId().equals(request.customerId()))throw new BusinessException("A draft's customer cannot be changed");
        if(request.returnDate().isAfter(LocalDate.now(CustomerRangeServiceZone.ZONE)))throw new BusinessException("Return date cannot be in the future");
        var customer=customerRepository.findByIdForUpdate(request.customerId()).orElseThrow(()->new ResourceNotFoundException("Customer","id",request.customerId()));CustomerRepository.requireActive(customer);
        var candidates=new ArrayList<>(invoiceRepository.lockReturnableCustomerInvoices(request.customerId()));
        candidates.sort(java.util.Comparator.comparing(Invoice::getInvoiceDate).thenComparing(Invoice::getId).reversed());
        var grouped=new java.util.LinkedHashMap<String,CreateSalesReturnRequest>();
        var rejected=new ArrayList<com.nbh.erp.salesreturn.dto.CustomerReturnRequest.ProductReturn>();
        var otherDraftsRemaining=new java.util.HashMap<Long,BigDecimal>();
        for(var otherDraft:salesReturnRepository.findActiveCustomerDrafts(request.customerId(),draftId)) {
            for(var item:otherDraft.getItems()) {
                if(!"REJECTED".equals(item.getConditionType()) && item.getProduct()!=null && item.getQuantity()!=null && item.getQuantity().signum()>0) {
                    otherDraftsRemaining.merge(item.getProduct().getId(),item.getQuantity(),BigDecimal::add);
                }
            }
        }
        var used=new java.util.HashSet<Long>();
        for(var product:request.items()) {
            if(!used.add(product.productId()))throw new BusinessException("Add each product once");
            String productReason=product.reason()==null || product.reason().isBlank()?request.reason():product.reason();
            if(!Set.of("RESTOCKABLE","DAMAGED","REJECTED").contains(product.conditionType()))throw new BusinessException("Choose a valid return condition");
            if("REJECTED".equals(product.conditionType())){
                requireRejectedProduct(product.productId());
                boolean hasEligibleInvoiceProduct=candidates.stream()
                        .filter(inv->isReturnableInvoice(inv) && !inv.getInvoiceDate().isAfter(request.returnDate()))
                        .flatMap(inv->inv.getItems().stream())
                        .anyMatch(item->item.getProduct()!=null && product.productId().equals(item.getProduct().getId())
                                && item.getQuantity().subtract(lockedReturnedQuantity(item.getId())).signum()>0);
                if(!hasEligibleInvoiceProduct)throw new BusinessException("Only products from On Delivery, Delivered, or Pickup invoices for this customer can be added to a sales return.");
                rejected.add(product);continue;
            }
            BigDecimal left=product.quantity();
            for(var invoice:candidates) {
                if(!isReturnableInvoice(invoice) || invoice.getInvoiceDate().isAfter(request.returnDate()))continue;
                for(var line:invoice.getItems().stream().sorted(java.util.Comparator.comparing(com.nbh.erp.sales.entity.InvoiceItem::getId).reversed()).toList()) {
                    if(left.signum()==0 || !line.getProduct().getId().equals(product.productId()))continue;
                    var available=line.getQuantity().subtract(lockedReturnedQuantity(line.getId()));
                    var otherDrafted=otherDraftsRemaining.getOrDefault(product.productId(),BigDecimal.ZERO);
                    if(otherDrafted.signum()>0) {
                        var deduct=otherDrafted.min(available);
                        available=available.subtract(deduct);
                        otherDraftsRemaining.put(product.productId(),otherDrafted.subtract(deduct));
                    }
                    if(available.signum()<=0)continue;
                    var quantity=left.min(available);left=left.subtract(quantity);
                    var part=grouped.computeIfAbsent(product.productId()+":"+invoice.getId(),key->{var r=new CreateSalesReturnRequest();r.setInvoiceId(invoice.getId());r.setReturnDate(request.returnDate());r.setReturnType("CREDIT_NOTE");r.setReason(productReason);r.setItems(new ArrayList<>());return r;});
                    var item=new CreateSalesReturnRequest.CreateSalesReturnItemRequest();item.setInvoiceItemId(line.getId());item.setProductId(product.productId());item.setQuantity(quantity);item.setUnitPrice(BigDecimal.ZERO);item.setConditionType(product.conditionType());item.setReason(productReason);part.getItems().add(item);
                }
            }
            if(left.signum()>0)throw new BusinessException("No eligible delivered invoice quantity remains for product "+product.productId()+". Refresh the invoice search.");
        }
        var expected=new java.util.HashMap<Long,BigDecimal>();
        for(var line:request.expectedAllocations())if(expected.put(line.invoiceItemId(),line.quantity())!=null)throw new BusinessException("Duplicate invoice allocation");
        var actual=new java.util.HashMap<Long,BigDecimal>();
        for(var part:grouped.values())for(var line:part.getItems())actual.put(line.getInvoiceItemId(),line.getQuantity());
        if(expected.size()!=actual.size() || actual.entrySet().stream().anyMatch(entry->!expected.containsKey(entry.getKey()) || expected.get(entry.getKey()).compareTo(entry.getValue())!=0))throw new BusinessException("The newest invoice quantities changed. Refresh eligible invoices and re-add the products before creating the return.");
        String submission=java.util.UUID.randomUUID().toString();
        var batches=new java.util.HashMap<Long,String>();var result=new ArrayList<SalesReturnDto>();
        for(var part:grouped.values()) {
            var dto=processReturn(part,true,result.isEmpty()?draft:null);var record=salesReturnRepository.findById(dto.getId()).orElseThrow();
            record.setBatchReference(batches.computeIfAbsent(part.getItems().getFirst().getProductId(),key->java.util.UUID.randomUUID().toString()));
            record.setSubmissionReference(submission);result.add(toDto(record));
        }
        for(var product:rejected) {
            String batch=batches.computeIfAbsent(product.productId(),key->java.util.UUID.randomUUID().toString());
            var record=result.isEmpty() && draft!=null?draft:SalesReturn.builder().returnNumber(sequenceService.generateReturnNumber()).build();
            record.getItems().clear();record.setBatchReference(batch);record.setCustomer(customer);record.setStatus("REJECTED");record.setReturnType("CREDIT_NOTE");record.setReturnDate(request.returnDate());record.setReason(product.reason()==null || product.reason().isBlank()?request.reason():product.reason());record.setTotalAmount(BigDecimal.ZERO);record.setCarryForwardCredit(true);record.setSubmissionReference(submission);
            record.getItems().add(rejectedItem(record,product.productId(),product.quantity(),record.getReason()));
            var saved=salesReturnRepository.save(record);
            auditLogService.log("SALES_RETURN","SalesReturn",saved.getReturnNumber(),"Rejected customer goods registered without credit or stock movement");
            result.add(toDto(saved));
        }
        if(result.isEmpty())throw new BusinessException("Add at least one returned product");
        idempotency.complete(ticket,result.getFirst().getId(),result);
        return result;
    }

    private SalesReturn requireCustomerDraft(Long id) {
        var draft=salesReturnRepository.findByIdForUpdate(id).orElseThrow(()->new ResourceNotFoundException("Sales Return","id",id));
        CustomerRepository.requireActive(draft.getCustomer());
        if(!"DRAFT".equals(draft.getStatus()) || draft.getDeliveryId()!=null)throw new BusinessException("Only a customer sales return draft can be saved or submitted");
        return draft;
    }

    @Transactional
    public SalesReturnDto saveCustomerDraft(Long id,com.nbh.erp.salesreturn.dto.CustomerReturnRequest request) {
        var ticket=idempotency.reserve("saveCustomerSalesReturnDraft:"+(id==null?"new":id),request);
        if(ticket!=null && ticket.getResourceId()!=null)return getReturnDocument(ticket.getResourceId());
        var draft=id==null?SalesReturn.builder().returnNumber(sequenceService.generateReturnNumber()).status("DRAFT").returnType("CREDIT_NOTE").carryForwardCredit(true).build():requireCustomerDraft(id);
        if(id!=null && !draft.getCustomer().getId().equals(request.customerId()))throw new BusinessException("A draft's customer cannot be changed");
        var customer=customerRepository.findByIdForUpdate(request.customerId()).orElseThrow(()->new ResourceNotFoundException("Customer","id",request.customerId()));
        CustomerRepository.requireActive(customer);
        if(request.returnDate().isAfter(LocalDate.now(CustomerRangeServiceZone.ZONE)))throw new BusinessException("Return date cannot be in the future");
        if(request.items()==null || request.items().isEmpty())throw new BusinessException("Add at least one product before saving a draft");
        var available=eligibleLines(request.customerId(),null,id);
        var products=new java.util.HashSet<Long>();
        draft.setCustomer(customer);draft.setReturnDate(request.returnDate());draft.setReason(request.reason());draft.getItems().clear();
        BigDecimal total=BigDecimal.ZERO;
        for(var line:request.items()) {
            if(!products.add(line.productId()))throw new BusinessException("Add each product once");
            if(line.quantity()==null || line.quantity().signum()<=0 || line.quantity().stripTrailingZeros().scale()>3)throw new BusinessException("Enter a positive return quantity with at most three decimal places");
            if(!Set.of("RESTOCKABLE","DAMAGED","REJECTED").contains(line.conditionType()))throw new BusinessException("Choose a valid return condition");
            BigDecimal amount=BigDecimal.ZERO,left=line.quantity();
            if("REJECTED".equals(line.conditionType())) {
                boolean hasEligibleProduct=available.stream().anyMatch(source->source.productId().equals(line.productId()) && source.availableQuantity().signum()>0);
                if(!hasEligibleProduct) {
                    throw new BusinessException("Only products from On Delivery, Delivered, or Pickup invoices for this customer can be added to a sales return.");
                }
            } else {
                for(var source:available) {
                    if(!source.productId().equals(line.productId()) || left.signum()==0)continue;
                    var quantity=left.min(source.availableQuantity());left=left.subtract(quantity);
                    amount=amount.add(source.netUnitAmount().multiply(quantity));
                }
                if(left.signum()>0) {
                    BigDecimal maxAvail=line.quantity().subtract(left);
                    throw new BusinessException("Return quantity "+line.quantity()+" exceeds available delivered invoice quantity ("+maxAvail+") for product "+line.productId()+". Other active drafts or returns may have reserved invoice quantity.");
                }
            }
            amount=amount.setScale(2,java.math.RoundingMode.HALF_UP);total=total.add(amount);
            draft.getItems().add(SalesReturnItem.builder().salesReturn(draft).product(requireRejectedProduct(line.productId())).quantity(line.quantity()).conditionType(line.conditionType()).reason(line.reason()).unitPrice(amount.divide(line.quantity(),6,java.math.RoundingMode.HALF_UP)).totalAmount(amount).isRestocked(false).build());
        }
        draft.setTotalAmount(total);
        var saved=salesReturnRepository.save(draft);
        auditLogService.log("SALES_RETURN_DRAFT","SalesReturn",saved.getReturnNumber(),"Saved customer sales return draft");
        var result=toDto(saved);idempotency.complete(ticket,saved.getId(),result);return result;
    }

    private static final class CustomerRangeServiceZone {private static final java.time.ZoneId ZONE=java.time.ZoneId.of("Asia/Colombo");}

    private String getCurrentUsername() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && !auth.getName().equals("anonymousUser")) {
            return auth.getName();
        }
        return "SYSTEM";
    }

    @Transactional(readOnly = true)
    public PagedResponse<SalesReturnDto> searchSalesReturns(
            Long warehouseId,
            Long customerId,
            String status,
            String query,
            Pageable pageable
    ) {
        if(status!=null && Set.of("APPROVED","APPLIED_TO_INVOICE","PARTIALLY_APPLIED_TO_INVOICE","DEDUCTED_IN_INVOICE","PARTIALLY_DEDUCTED","CREDIT_AVAILABLE").contains(status)) {
            var filtered=salesReturnRepository.searchSalesReturns(warehouseId,customerId,null,query,org.springframework.data.domain.Pageable.unpaged(pageable.getSort())).stream().map(this::toDocument).filter(dto->switch(status){
                case "APPROVED" -> "GOOD_RETURN".equals(dto.getCondition()) && "CREDIT_AVAILABLE".equals(dto.getSettlementStatus());
                case "APPLIED_TO_INVOICE","DEDUCTED_IN_INVOICE" -> "DEDUCTED_IN_INVOICE".equals(dto.getSettlementStatus());
                case "PARTIALLY_APPLIED_TO_INVOICE","PARTIALLY_DEDUCTED" -> "DEDUCTED_IN_INVOICE".equals(dto.getSettlementStatus());
                default -> status.equals(dto.getSettlementStatus());
            }).toList();
            int start=(int)Math.min(pageable.getOffset(),filtered.size()),end=Math.min(start+pageable.getPageSize(),filtered.size());
            return PagedResponse.from(new org.springframework.data.domain.PageImpl<>(filtered.subList(start,end),pageable,filtered.size()));
        }
        Page<SalesReturnDto> page = salesReturnRepository
                .searchSalesReturns(warehouseId, customerId, status, query, pageable)
                .map(this::toDocument);
        return PagedResponse.from(page);
    }

    @Transactional(readOnly = true)
    public SalesReturnDto getSalesReturnById(Long id) {
        SalesReturn sr = salesReturnRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Sales Return", "id", id));
        CustomerRepository.requireActive(sr.getCustomer());
        return toDto(sr);
    }

    /** One customer-facing SR; source-invoice records remain separate accounting allocations. */
    public static SalesReturnDto combineDocument(java.util.List<SalesReturnDto> parts) {
        if(parts.isEmpty())return null;
        var first=parts.getFirst();
        var active=parts.stream().filter(p->!"CANCELLED".equals(p.getStatus()) && !"CANCELED".equals(p.getStatus())).toList();
        var included=active.isEmpty()?parts:active;
        var result=new SalesReturnDto();
        org.springframework.beans.BeanUtils.copyProperties(first,result);
        result.setDocuments(included);
        result.setItems(included.stream().flatMap(p->p.getItems().stream()).toList());
        result.setInvoiceNumber(included.stream().map(SalesReturnDto::getInvoiceNumber).filter(java.util.Objects::nonNull).distinct().collect(java.util.stream.Collectors.joining(" / ")));
        result.setTotalAmount(sum(included,SalesReturnDto::getTotalAmount));
        result.setAvailableCredit(sum(included,SalesReturnDto::getAvailableCredit));
        result.setAppliedCredit(sum(included,SalesReturnDto::getAppliedCredit));
        result.setOriginalInvoiceDeduction(sum(included,SalesReturnDto::getOriginalInvoiceDeduction));
        result.setCreditAmount(sum(included,SalesReturnDto::getCreditAmount));
        result.setRefundAmount(sum(included,SalesReturnDto::getRefundAmount));
        result.setCreditNoteNumber(included.stream().map(SalesReturnDto::getCreditNoteNumber).filter(java.util.Objects::nonNull).collect(java.util.stream.Collectors.joining(" / ")));
        result.setCreditNoteId(included.size()==1?included.getFirst().getCreditNoteId():null);
        result.setStatus(active.isEmpty()?"CANCELLED":active.getFirst().getStatus());
        var handback=included.stream().filter(p->p.getRejectedDeliveryId()!=null && !Set.of("CANCELLED","CANCELED").contains(p.getRejectedDeliveryStatus()==null?"":p.getRejectedDeliveryStatus())).findFirst();
        handback.ifPresent(p->{result.setRejectedDeliveryId(p.getRejectedDeliveryId());result.setRejectedDeliveryNumber(p.getRejectedDeliveryNumber());result.setRejectedDeliveryStatus(p.getRejectedDeliveryStatus());});
        SalesReturnStatus.apply(result);
        if(!active.isEmpty() && !"DRAFT".equals(result.getStatus()))result.setStatus(result.getCondition());
        return result;
    }

    private static BigDecimal sum(java.util.List<SalesReturnDto> parts,java.util.function.Function<SalesReturnDto,BigDecimal> value) {
        return parts.stream().map(value).filter(java.util.Objects::nonNull).reduce(BigDecimal.ZERO,BigDecimal::add);
    }

    private SalesReturnDto toDocument(SalesReturn record) {
        return record.getBatchReference()==null?toDto(record):combineDocument(getReturnBatch(record.getBatchReference()));
    }

    @Transactional(readOnly=true)
    public SalesReturnDto getReturnDocument(Long id) {
        var record=salesReturnRepository.findById(id).orElseThrow(()->new ResourceNotFoundException("Sales Return","id",id));
        CustomerRepository.requireActive(record.getCustomer());
        return toDocument(record);
    }

    @Transactional
    public SalesReturnDto cancelReturnDocument(Long id,String reason) {
        var document=getReturnDocument(id);
        if(document.getDeliveryId()!=null)deliveries.findByIdForUpdate(document.getDeliveryId()).orElseThrow();
        for(var part:document.getDocuments()==null?java.util.List.of(document):document.getDocuments()) {
            if(!Set.of("CANCELLED","CANCELED").contains(part.getStatus()))cancelSalesReturn(part.getId(),reason);
        }
        return getReturnDocument(id);
    }

    @Transactional
    public SalesReturnDto updateReturnDocument(Long id,com.nbh.erp.salesreturn.dto.UpdateSalesReturnRequest request) {
        var document=getReturnDocument(id);
        var root=salesReturnRepository.findById(id).orElseThrow();
        if(root.getSubmissionReference()!=null){
            var productIds=document.getItems().stream().map(SalesReturnDto.SalesReturnItemDto::getProductId).collect(java.util.stream.Collectors.toSet());
            if(request.getEffectiveLines().stream().anyMatch(line->!productIds.contains(line.getProductId())))throw new BusinessException("Each SR belongs to one product. Create a separate SR for another product.");
        }
        customerRepository.findByIdForUpdate(document.getCustomerId()).orElseThrow();
        var parts=document.getDocuments()==null?java.util.List.of(document):document.getDocuments();
        for(var part:parts.stream().sorted(java.util.Comparator.comparing(SalesReturnDto::getId)).toList()) {
            var record=salesReturnRepository.findByIdForUpdate(part.getId()).orElseThrow();
            if(!SalesReturnStatus.canEdit(toDto(record)))throw new BusinessException("Cannot edit this sales return: a part has already been deducted, refunded, or added to delivery");
        }
        if(document.getDeliveryId()!=null)deliveries.findByIdForUpdate(document.getDeliveryId()).orElseThrow();
        if(document.getDocuments()==null)return updateSalesReturn(id,request);
        if(request.getEffectiveLines().isEmpty())throw new BusinessException("Sales return must contain at least one product");
        var owner=new java.util.HashMap<Long,Long>();
        for(var part:document.getDocuments())for(var line:part.getItems())if(line.getInvoiceItemId()!=null)owner.put(line.getInvoiceItemId(),part.getInvoiceId());
        for(var invoice:invoiceRepository.findReturnableCustomerInvoices(document.getCustomerId()))for(var line:invoice.getItems())owner.put(line.getId(),invoice.getId());
        var grouped=new java.util.TreeMap<Long,java.util.List<com.nbh.erp.salesreturn.dto.UpdateSalesReturnRequest.LineRequest>>();
        for(var line:request.getEffectiveLines()) {
            Long invoiceId="REJECTED".equals(line.getConditionType())?Long.valueOf(0):owner.get(line.getInvoiceItemId());
            if(invoiceId==null)throw new BusinessException("Select an invoice line belonging to this customer");
            grouped.computeIfAbsent(invoiceId,key->new ArrayList<>()).add(line);
        }
        for(var part:document.getDocuments()) {
            var lines=grouped.remove(part.getInvoiceId()==null?0L:part.getInvoiceId());
            if(lines==null)cancelSalesReturn(part.getId(),"Removed from sales return");
            else updateSalesReturn(part.getId(),new com.nbh.erp.salesreturn.dto.UpdateSalesReturnRequest(request.getReason(),request.getReturnDate(),lines,null));
        }
        for(var entry:grouped.entrySet()) {
            if(entry.getKey()==0L){
                var customer=customerRepository.findByIdForUpdate(document.getCustomerId()).orElseThrow();
                var record=SalesReturn.builder().returnNumber(sequenceService.generateReturnNumber()).batchReference(document.getBatchReference()).customer(customer).status("REJECTED").returnType("CREDIT_NOTE").returnDate(request.getReturnDate()==null?document.getReturnDate():request.getReturnDate()).reason(request.getReason()).build();
                record.setSubmissionReference(root.getSubmissionReference());
                for(var line:entry.getValue())record.getItems().add(rejectedItem(record,line.getProductId(),line.getQuantity(),line.getReason()));
                salesReturnRepository.saveAndFlush(record);continue;
            }
            var lines=entry.getValue().stream().map(l->new CreateSalesReturnRequest.CreateSalesReturnItemRequest(l.getInvoiceItemId(),l.getProductId(),l.getQuantity(),BigDecimal.ZERO,l.getConditionType(),l.getReason())).toList();
            boolean carryForward=salesReturnRepository.findById(id).orElseThrow().isCarryForwardCredit();
            var created=processReturn(new CreateSalesReturnRequest(entry.getKey(),"CREDIT_NOTE",request.getReturnDate()==null?document.getReturnDate():request.getReturnDate(),request.getReason(),lines),carryForward);
            var record=salesReturnRepository.findById(created.getId()).orElseThrow();
            record.setDeliveryId(document.getDeliveryId());record.setBatchReference(document.getBatchReference());record.setSubmissionReference(root.getSubmissionReference());salesReturnRepository.saveAndFlush(record);
        }
        return getReturnDocument(id);
    }

    @Transactional(readOnly = true)
    public java.util.List<SalesReturnDto> getReturnBatch(String reference) {
        var documents = salesReturnRepository.findByBatchReferenceOrderByIdAsc(reference);
        documents.forEach(document -> CustomerRepository.requireActive(document.getCustomer()));
        return documents.stream().map(this::toDto).toList();
    }

    @Transactional
    public SalesReturnDto createSalesReturn(CreateSalesReturnRequest request) {
        var ticket=idempotency.reserve("createSalesReturn",request);
        if(ticket!=null && ticket.getResourceId()!=null) return getSalesReturnById(ticket.getResourceId());

        boolean carryForward = "CREDIT_NOTE".equalsIgnoreCase(request.getReturnType());
        SalesReturnDto result=processReturn(request,carryForward);
        return idempotency.complete(ticket,result.getId(),result);
    }

    /** Delivery completion already holds the trip and invoice locks. */
    @Transactional
    public SalesReturnDto createForDelivery(CreateSalesReturnRequest request){return processReturn(request,"CREDIT_NOTE".equalsIgnoreCase(request.getReturnType()),null,false);}

    public Product requireRejectedProduct(Long productId) {
        if(productId==null)throw new BusinessException("Select a product for the rejected return");
        var product=productRepository.findById(productId).orElseThrow(()->new BusinessException("Product not found"));
        if("DRAFT".equalsIgnoreCase(product.getStatus()))throw new BusinessException("Draft products cannot be returned");
        return product;
    }

    private SalesReturnItem rejectedItem(SalesReturn record,Long productId,BigDecimal quantity,String reason) {
        if(quantity==null || quantity.signum()<=0 || quantity.stripTrailingZeros().scale()>3)
            throw new BusinessException("Enter a positive rejected quantity with at most three decimal places");
        return SalesReturnItem.builder().salesReturn(record).product(requireRejectedProduct(productId))
                .quantity(quantity).unitPrice(BigDecimal.ZERO).totalAmount(BigDecimal.ZERO)
                .conditionType("REJECTED").reason(reason).isRestocked(false).build();
    }

    private SalesReturnDto processReturn(CreateSalesReturnRequest request,boolean carryForward) {
        return processReturn(request,carryForward,null,true);
    }

    private SalesReturnDto processReturn(CreateSalesReturnRequest request,boolean carryForward,SalesReturn draft) {
        return processReturn(request,carryForward,draft,true);
    }

    private SalesReturnDto processReturn(CreateSalesReturnRequest request,boolean carryForward,SalesReturn draft,boolean requireDelivered) {
        Invoice invoice = invoiceRepository.findByIdForUpdate(request.getInvoiceId())
                .orElseThrow(() -> new ResourceNotFoundException("Invoice", "id", request.getInvoiceId()));

        if (!com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus())) {
            throw new BusinessException("Returns require a posted invoice");
        }
        if (requireDelivered && !isReturnableInvoice(invoice)) {
            throw new BusinessException("Sales returns can only be created for on delivery, delivered invoices, or pickup invoices");
        }

        if(!java.util.Set.of("REFUND","CREDIT_NOTE").contains(request.getReturnType().toUpperCase())) throw new BusinessException("Invalid return type");
        customerRepository.findByIdForUpdate(invoice.getCustomer().getId()).orElseThrow();
        java.util.Set<Long> seen = new java.util.HashSet<>();
        String returnNumber = draft==null?sequenceService.generateReturnNumber():draft.getReturnNumber();
        LocalDate retDate = request.getReturnDate() != null ? request.getReturnDate() : LocalDate.now(CustomerRangeServiceZone.ZONE);
        if(retDate.isBefore(invoice.getInvoiceDate()))throw new BusinessException("Return date cannot precede the source invoice date");

        boolean allRejected = request.getItems() != null && !request.getItems().isEmpty() &&
                request.getItems().stream().allMatch(i -> "REJECTED".equalsIgnoreCase(i.getConditionType()));
        boolean allDamaged = request.getItems() != null && !request.getItems().isEmpty() &&
                request.getItems().stream().allMatch(i -> "DAMAGED".equalsIgnoreCase(i.getConditionType()));
        String initialStatus = allRejected ? "REJECTED" : (allDamaged ? "DAMAGED" : "GOOD_RETURN");

        SalesReturn salesReturn = draft==null?new SalesReturn():draft;
        salesReturn.getItems().clear();
        salesReturn.setReturnNumber(returnNumber);salesReturn.setInvoice(invoice);salesReturn.setWarehouse(invoice.getWarehouse());salesReturn.setCustomer(invoice.getCustomer());
        salesReturn.setReturnType(request.getReturnType().toUpperCase());salesReturn.setReturnDate(retDate);salesReturn.setReason(request.getReason());salesReturn.setStatus(initialStatus);salesReturn.setTotalAmount(BigDecimal.ZERO);

        BigDecimal grandTotal = BigDecimal.ZERO;
        Long warehouseId = invoice.getWarehouse().getId();

        for (CreateSalesReturnRequest.CreateSalesReturnItemRequest itemReq : request.getItems()) {
            if("REJECTED".equalsIgnoreCase(itemReq.getConditionType())) {
                salesReturn.getItems().add(rejectedItem(salesReturn,itemReq.getProductId(),itemReq.getQuantity(),itemReq.getReason()));
                continue;
            }
            var original=invoice.getItems().stream().filter(x -> java.util.Objects.equals(x.getId(),itemReq.getInvoiceItemId())).findFirst()
                .orElseThrow(() -> new BusinessException("Select an original invoice line"));
            if(!seen.add(original.getId())) throw new BusinessException("Duplicate return line");
            if(!original.getProduct().getId().equals(itemReq.getProductId())) throw new BusinessException("Product does not match original invoice line");
            BigDecimal returned=lockedReturnedQuantity(original.getId());
            if(itemReq.getQuantity()==null || itemReq.getQuantity().signum()<=0 || returned.add(itemReq.getQuantity()).compareTo(original.getQuantity())>0) throw new BusinessException("Return exceeds unreturned sold quantity");
            Product product=original.getProduct();

            boolean isRejected = "REJECTED".equalsIgnoreCase(itemReq.getConditionType());
            boolean isDamaged = "DAMAGED".equalsIgnoreCase(itemReq.getConditionType());
            boolean isRestockable = !isRejected && !isDamaged;

            BigDecimal lineTotal = BigDecimal.ZERO;
            if (!isRejected) {
                lineTotal=invoice.getSubtotal().signum()==0 ? BigDecimal.ZERO : original.getTotalPrice().multiply(itemReq.getQuantity())
                    .multiply(invoice.getNetTotal()).divide(original.getQuantity().multiply(invoice.getSubtotal()),2,java.math.RoundingMode.HALF_UP);
                lineTotal=lineTotal.min(invoice.getNetTotal().subtract(invoice.getReturnedAmount()).subtract(grandTotal).max(BigDecimal.ZERO));
                itemReq.setUnitPrice(lineTotal.divide(itemReq.getQuantity(),6,java.math.RoundingMode.HALF_UP));
                grandTotal = grandTotal.add(lineTotal);
            } else {
                itemReq.setUnitPrice(BigDecimal.ZERO);
            }

            SalesReturnItem item = SalesReturnItem.builder()
                    .salesReturn(salesReturn)
                    .invoiceItemId(itemReq.getInvoiceItemId())
                    .product(product)
                    .quantity(itemReq.getQuantity())
                    .unitPrice(itemReq.getUnitPrice())
                    .conditionType(isRejected ? "REJECTED" : (isDamaged ? "DAMAGED" : "RESTOCKABLE"))
                    .reason(itemReq.getReason()==null || itemReq.getReason().isBlank()?null:itemReq.getReason().trim())
                    .totalAmount(lineTotal)
                    .isRestocked(isRestockable)
                    .build();

            salesReturn.getItems().add(item);

            // If condition is restockable, increase stock in warehouse
            if (isRestockable) {
                stockService.increaseStock(
                        original.fulfillmentWarehouse().getId(),
                        product.getId(),
                        itemReq.getQuantity(),
                        original.getCostPrice(),
                        "SALE_RETURN",
                        returnNumber,
                        "Return against Invoice: " + invoice.getInvoiceNumber()
                );
            }
        }

        salesReturn.setCarryForwardCredit(carryForward);
        salesReturn.setTotalAmount(grandTotal);
        SalesReturn savedReturn = salesReturnRepository.save(salesReturn);

        BigDecimal oldPaid=invoice.getPaidAmount();
        if(carryForward)invoice.setDeferredReturnCreditAmount(invoice.getDeferredReturnCreditAmount().add(grandTotal));
        invoice.setReturnedAmount(invoice.getReturnedAmount().add(grandTotal));
        BigDecimal refund=carryForward?grandTotal:oldPaid.subtract(com.nbh.erp.sales.service.InvoiceBalances.effectiveTotal(invoice)).max(BigDecimal.ZERO);
        savedReturn.setRetainedPaymentCredit(!carryForward && "CREDIT_NOTE".equals(savedReturn.getReturnType()) ? refund : BigDecimal.ZERO);
        invoice.setPaidAmount(carryForward?oldPaid:oldPaid.subtract(refund));
        com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);
        invoiceRepository.save(invoice);
        savedReturn.setRefundAmount("CREDIT_NOTE".equals(savedReturn.getReturnType()) ? BigDecimal.ZERO : refund);
        if("CREDIT_NOTE".equals(savedReturn.getReturnType()) && refund.signum()>0) {
            creditNoteRepository.save(CreditNote.builder().creditNoteNumber(sequenceService.generateCreditNoteNumber())
                .salesReturn(savedReturn).customer(savedReturn.getCustomer()).amount(refund).status("ISSUED").issueDate(retDate)
                .createdBy(getCurrentUsername()).updatedBy(getCurrentUsername()).build());
        }
        customerBalances.reconcile(invoice.getCustomer().getId());
        auditLogService.log("SALES_RETURN","SalesReturn",returnNumber,"Returned "+grandTotal+", refund/credit "+refund);

        try {
            customerRangeService.onSalesReturnCompleted(savedReturn);
        } catch (Exception e) {
            log.error("Failed to sync customer range on sales return {}: {}", returnNumber, e.getMessage());
        }

        log.info("Sales return '{}' completed against invoice '{}'. Total refunded: {}",
                returnNumber, invoice.getInvoiceNumber(), grandTotal);

        return toDto(savedReturn);
    }

    @Transactional
    public SalesReturnDto cancelSalesReturn(Long id, String reason) {
        SalesReturn salesReturn = salesReturnRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Sales Return", "id", id));
        CustomerRepository.requireActive(salesReturn.getCustomer());

        customerRepository.findByIdForUpdate(salesReturn.getCustomer().getId()).orElseThrow();
        if ("CANCELLED".equals(salesReturn.getStatus())) {
            throw new BusinessException("This sales return is already cancelled");
        }

        if("DRAFT".equals(salesReturn.getStatus())) {
            salesReturn.setStatus("CANCELLED");
            if (reason != null && !reason.isBlank()) {
                salesReturn.setReason(salesReturn.getReason() == null ? "Cancelled: " + reason.trim() : salesReturn.getReason() + " | Cancelled: " + reason.trim());
            }
            auditLogService.log("SALES_RETURN_DRAFT","SalesReturn",salesReturn.getReturnNumber(),"Cancelled customer return draft" + (reason != null && !reason.isBlank() ? ": " + reason.trim() : ""));
            return toDto(salesReturnRepository.save(salesReturn));
        }

        var creditOpt = creditNoteRepository.findBySalesReturnId(salesReturn.getId());
        if (creditOpt.isPresent()) {
            var note = creditOpt.get();
            for (var allocation : creditAllocations.findByCreditNoteId(note.getId())) {
                if (!allocation.isReversed()) creditNotes.reverse(allocation.getId(), "Sales return cancelled");
            }
            note.setStatus("VOID");
            creditNoteRepository.save(note);
        }

        for (SalesReturnItem item : salesReturn.getItems()) {
            if (Boolean.TRUE.equals(item.getIsRestocked())) {
                stockService.decreaseStock(
                        salesReturn.getInvoice().getItems().stream()
                                .filter(original -> java.util.Objects.equals(original.getId(), item.getInvoiceItemId()))
                                .map(original -> original.fulfillmentWarehouse().getId())
                                .findFirst().orElse(salesReturn.getWarehouse().getId()),
                        item.getProduct().getId(),
                        item.getQuantity(),
                        "RETURN_CANCELLED",
                        salesReturn.getReturnNumber(),
                        "Cancelled Sales Return: " + salesReturn.getReturnNumber()
                );
            }
        }

        Invoice invoice = salesReturn.getInvoice()==null?null:invoiceRepository.findByIdForUpdate(salesReturn.getInvoice().getId()).orElseThrow();
        BigDecimal total = salesReturn.getTotalAmount();
        if (total != null && total.signum() > 0) {
            invoice.setReturnedAmount(invoice.getReturnedAmount().subtract(total).max(BigDecimal.ZERO));
            if (salesReturn.isCarryForwardCredit()) {
                invoice.setDeferredReturnCreditAmount(invoice.getDeferredReturnCreditAmount().subtract(total).max(BigDecimal.ZERO));
            }
            invoice.setPaidAmount(invoice.getPaidAmount().add(salesReturn.getRetainedPaymentCredit()));
            com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);
            invoiceRepository.save(invoice);
        }

        salesReturn.setStatus("CANCELLED");
        if (reason != null && !reason.isBlank()) {
            salesReturn.setReason(salesReturn.getReason() == null ? "Cancelled: " + reason.trim() : salesReturn.getReason() + " | Cancelled: " + reason.trim());
        }
        SalesReturn saved = salesReturnRepository.save(salesReturn);

        customerBalances.reconcile(salesReturn.getCustomer().getId());
        try {
            if(invoice!=null)customerRangeService.onSalesReturnCompleted(saved);
        } catch (Exception e) {
            log.error("Failed to sync customer range on sales return cancellation {}: {}", salesReturn.getReturnNumber(), e.getMessage());
        }
        auditLogService.log("SALES_RETURN", "SalesReturn", salesReturn.getReturnNumber(), "Cancelled sales return " + salesReturn.getReturnNumber() + (reason != null && !reason.isBlank() ? ": " + reason.trim() : ""));

        return toDto(saved);
    }

    @Transactional
    public SalesReturnDto updateSalesReturn(Long id, com.nbh.erp.salesreturn.dto.UpdateSalesReturnRequest request) {
        SalesReturn salesReturn = salesReturnRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Sales Return", "id", id));
        if("DRAFT".equals(salesReturn.getStatus()))throw new BusinessException("Save or submit this return using the customer draft workflow");
        CustomerRepository.requireActive(salesReturn.getCustomer());
        customerRepository.findByIdForUpdate(salesReturn.getCustomer().getId()).orElseThrow();

        if ("CANCELLED".equals(salesReturn.getStatus()) || "CANCELED".equals(salesReturn.getStatus())) {
            throw new BusinessException("Cannot edit a cancelled sales return");
        }

        // Business rule 1: Good return and Damaged: editable until deducted in invoice
        var creditOpt = creditNoteRepository.findBySalesReturnId(salesReturn.getId());
        if (creditOpt.isPresent()) {
            CreditNote note = creditOpt.get();
            if (note.getAppliedAmount() != null && note.getAppliedAmount().signum() > 0) {
                throw new BusinessException("Cannot edit sales return: credit has already been deducted in an invoice");
            }
        }

        if (originalInvoiceDeduction(salesReturn, creditOpt.map(CreditNote::getAmount).orElse(null)).signum() > 0) {
            throw new BusinessException("Cannot edit sales return: value has already been deducted from the original invoice");
        }

        if ("REFUND".equals(salesReturn.getReturnType()) && salesReturn.getRefundAmount()!=null && salesReturn.getRefundAmount().signum()>0) {
            throw new BusinessException("Cannot edit sales return: it has already been refunded to the customer");
        }

        // Rejected goods can be changed only before an active handback delivery.
        if (salesReturn.getRejectedDelivery() != null && !"NOT_ADDED_TO_DELIVERY".equals(SalesReturnStatus.rejectedStatus(salesReturn.getRejectedDelivery().getId(),salesReturn.getRejectedDelivery().getStatus()))) {
            throw new BusinessException("Cannot edit sales return: rejected goods have already been added to a delivery");
        }

        var lines = request.getEffectiveLines();
        if (lines == null || lines.isEmpty()) {
            throw new BusinessException("Sales return must contain at least one product");
        }

        if(salesReturn.getInvoice()==null){
            if(lines.stream().anyMatch(line->!"REJECTED".equals(line.getConditionType())))throw new BusinessException("Products without an invoice must remain Rejected");
            salesReturn.getItems().clear();
            for(var line:lines){if(line.getReason()==null || line.getReason().isBlank())throw new BusinessException("Choose a return reason");salesReturn.getItems().add(rejectedItem(salesReturn,line.getProductId(),line.getQuantity(),line.getReason()));}
            salesReturn.setReason(request.getReason());
            return toDto(salesReturnRepository.save(salesReturn));
        }

        Invoice invoice = invoiceRepository.findByIdForUpdate(salesReturn.getInvoice().getId()).orElseThrow();

        // 1. Revert previous inventory if restocked
        for (SalesReturnItem oldItem : salesReturn.getItems()) {
            if (Boolean.TRUE.equals(oldItem.getIsRestocked())) {
                stockService.decreaseStock(
                        salesReturn.getInvoice().getItems().stream()
                                .filter(orig -> java.util.Objects.equals(orig.getId(), oldItem.getInvoiceItemId()))
                                .map(orig -> orig.fulfillmentWarehouse().getId())
                                .findFirst().orElse(salesReturn.getWarehouse().getId()),
                        oldItem.getProduct().getId(),
                        oldItem.getQuantity(),
                        "RETURN_EDIT_REVERSAL",
                        salesReturn.getReturnNumber(),
                        "Reversing stock for edit on return: " + salesReturn.getReturnNumber()
                );
            }
        }

        // 2. Revert previous invoice returned amount and balances
        BigDecimal oldTotal = salesReturn.getTotalAmount();
        if (oldTotal != null && oldTotal.signum() > 0) {
            invoice.setReturnedAmount(invoice.getReturnedAmount().subtract(oldTotal).max(BigDecimal.ZERO));
            if (salesReturn.isCarryForwardCredit()) {
                invoice.setDeferredReturnCreditAmount(invoice.getDeferredReturnCreditAmount().subtract(oldTotal).max(BigDecimal.ZERO));
            }
            invoice.setPaidAmount(invoice.getPaidAmount().add(salesReturn.getRetainedPaymentCredit()));
            com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);
            invoiceRepository.save(invoice);
        }

        // The locked return is managed. Flush orphan removal directly; merging it again
        // retains deleted line snapshots that a later quantity query attempts to delete twice.
        salesReturn.getItems().clear();
        salesReturnRepository.flush();

        // 4. Process new items
        BigDecimal grandTotal = BigDecimal.ZERO;
        java.util.Set<Long> seen = new java.util.HashSet<>();

        for (var itemReq : lines) {
            if("REJECTED".equalsIgnoreCase(itemReq.getConditionType())) {
                salesReturn.getItems().add(rejectedItem(salesReturn,itemReq.getProductId(),itemReq.getQuantity(),itemReq.getReason()));
                continue;
            }
            var original = invoice.getItems().stream()
                    .filter(x -> java.util.Objects.equals(x.getId(), itemReq.getInvoiceItemId()))
                    .findFirst()
                    .orElseThrow(() -> new BusinessException("Select an original invoice line"));

            if (!seen.add(original.getId())) {
                throw new BusinessException("Duplicate return line");
            }
            if (itemReq.getProductId() != null && !original.getProduct().getId().equals(itemReq.getProductId())) {
                throw new BusinessException("Product does not match original invoice line");
            }

            BigDecimal returned = lockedReturnedQuantity(original.getId());
            if (itemReq.getQuantity() == null || itemReq.getQuantity().signum() <= 0 ||
                    returned.add(itemReq.getQuantity()).compareTo(original.getQuantity()) > 0) {
                throw new BusinessException("Return exceeds unreturned sold quantity for " + original.getProduct().getName());
            }

            Product product = original.getProduct();
            String cond = itemReq.getConditionType() == null ? "RESTOCKABLE" : itemReq.getConditionType().toUpperCase();
            if ("GOOD_RETURN".equals(cond)) cond = "RESTOCKABLE";
            boolean isRejected = "REJECTED".equals(cond);
            boolean isDamaged = "DAMAGED".equals(cond);
            boolean isRestockable = !isRejected && !isDamaged;

            BigDecimal lineTotal = BigDecimal.ZERO;
            BigDecimal unitPrice = BigDecimal.ZERO;

            if (!isRejected) {
                lineTotal = invoice.getSubtotal().signum() == 0 ? BigDecimal.ZERO : original.getTotalPrice().multiply(itemReq.getQuantity())
                        .multiply(invoice.getNetTotal()).divide(original.getQuantity().multiply(invoice.getSubtotal()), 2, java.math.RoundingMode.HALF_UP);
                lineTotal = lineTotal.min(invoice.getNetTotal().subtract(invoice.getReturnedAmount()).subtract(grandTotal).max(BigDecimal.ZERO));
                unitPrice = lineTotal.divide(itemReq.getQuantity(), 6, java.math.RoundingMode.HALF_UP);
                grandTotal = grandTotal.add(lineTotal);
            }

            SalesReturnItem item = SalesReturnItem.builder()
                    .salesReturn(salesReturn)
                    .invoiceItemId(original.getId())
                    .product(product)
                    .quantity(itemReq.getQuantity())
                    .unitPrice(unitPrice)
                    .conditionType(isRejected ? "REJECTED" : (isDamaged ? "DAMAGED" : "RESTOCKABLE"))
                    .reason(itemReq.getReason() == null || itemReq.getReason().isBlank() ? null : itemReq.getReason().trim())
                    .totalAmount(lineTotal)
                    .isRestocked(isRestockable)
                    .build();

            salesReturn.getItems().add(item);

            if (isRestockable) {
                stockService.increaseStock(
                        original.fulfillmentWarehouse().getId(),
                        product.getId(),
                        itemReq.getQuantity(),
                        original.getCostPrice(),
                        "SALE_RETURN",
                        salesReturn.getReturnNumber(),
                        "Return against Invoice: " + invoice.getInvoiceNumber()
                );
            }
        }

        // 5. Update salesReturn fields
        boolean allRejected = salesReturn.getItems().stream().allMatch(i -> "REJECTED".equalsIgnoreCase(i.getConditionType()));
        boolean allDamaged = salesReturn.getItems().stream().allMatch(i -> "DAMAGED".equalsIgnoreCase(i.getConditionType()));
        String updatedStatus = allRejected ? "REJECTED" : (allDamaged ? "DAMAGED" : "GOOD_RETURN");

        salesReturn.setStatus(updatedStatus);
        salesReturn.setTotalAmount(grandTotal);
        if (request.getReason() != null && !request.getReason().isBlank()) {
            salesReturn.setReason(request.getReason().trim());
        }
        if (request.getReturnDate() != null) {
            salesReturn.setReturnDate(request.getReturnDate());
        }

        // 6. Update invoice returned amount and balances
        BigDecimal oldPaid = invoice.getPaidAmount();
        boolean carryForward = salesReturn.isCarryForwardCredit();
        if (carryForward) {
            invoice.setDeferredReturnCreditAmount(invoice.getDeferredReturnCreditAmount().add(grandTotal));
        }
        invoice.setReturnedAmount(invoice.getReturnedAmount().add(grandTotal));
        BigDecimal refund = carryForward ? grandTotal : oldPaid.subtract(com.nbh.erp.sales.service.InvoiceBalances.effectiveTotal(invoice)).max(BigDecimal.ZERO);
        salesReturn.setRetainedPaymentCredit(!carryForward && "CREDIT_NOTE".equals(salesReturn.getReturnType()) ? refund : BigDecimal.ZERO);
        invoice.setPaidAmount(carryForward ? oldPaid : oldPaid.subtract(refund));
        com.nbh.erp.sales.service.InvoiceBalances.recalculate(invoice);
        invoiceRepository.save(invoice);

        salesReturn.setRefundAmount("CREDIT_NOTE".equals(salesReturn.getReturnType()) ? BigDecimal.ZERO : refund);

        // 7. Update or recreate Credit Note
        if ("CREDIT_NOTE".equals(salesReturn.getReturnType())) {
            if (refund.signum() > 0) {
                if (creditOpt.isPresent()) {
                    CreditNote note = creditOpt.get();
                    note.setAmount(refund);
                    note.setStatus("ISSUED");
                    note.setUpdatedBy(getCurrentUsername());
                    creditNoteRepository.save(note);
                } else {
                    creditNoteRepository.save(CreditNote.builder()
                            .creditNoteNumber(sequenceService.generateCreditNoteNumber())
                            .salesReturn(salesReturn)
                            .customer(salesReturn.getCustomer())
                            .amount(refund)
                            .status("ISSUED")
                            .issueDate(salesReturn.getReturnDate())
                            .createdBy(getCurrentUsername())
                            .updatedBy(getCurrentUsername())
                            .build());
                }
            } else if (creditOpt.isPresent()) {
                creditNoteRepository.delete(creditOpt.get());
            }
        }

        SalesReturn savedReturn = salesReturnRepository.save(salesReturn);

        // 8. Reconcile customer balances and customer range
        customerBalances.reconcile(invoice.getCustomer().getId());
        try {
            customerRangeService.onSalesReturnCompleted(savedReturn);
        } catch (Exception e) {
            log.error("Failed to sync customer range on sales return edit {}: {}", savedReturn.getReturnNumber(), e.getMessage());
        }

        auditLogService.log("SALES_RETURN", "SalesReturn", savedReturn.getReturnNumber(),
                "Updated sales return " + savedReturn.getReturnNumber() + ". Total: " + grandTotal);

        return toDto(savedReturn);
    }
}
