package com.nbh.erp.salesreturn.service;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.dto.DeliveryDto;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.salesreturn.dto.*;
import com.nbh.erp.salesreturn.entity.DeliveryReturnDraft;
import com.nbh.erp.salesreturn.repository.*;
import com.nbh.erp.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;

@Service @RequiredArgsConstructor
public class DeliveryReturnService {
    private final DeliveryRepository deliveries;
    private final DeliveryReturnDraftRepository drafts;
    private final SalesReturnRepository returns;
    private final SalesReturnService salesReturns;
    private final Clock clock;
    private final com.nbh.erp.common.service.IdempotencyService idempotency;
    private final com.nbh.erp.customer.service.CustomerAccountService accounts;
    private final com.nbh.erp.sales.service.InvoiceService invoiceService;

    public record DraftListing(Long id,Long deliveryId,Long customerId,String deliveryNumber,String customerName,int lineCount,LocalDateTime updatedAt) {}
    @Transactional(readOnly=true)
    public List<DraftListing> savedDrafts() {
        List<DraftListing> result=new ArrayList<>();
        for(var draft:drafts.findOpenDrafts()) {
            var trip=deliveries.findById(draft.getDeliveryId()).orElseThrow();
            trip.getInvoices().stream().map(Invoice::getCustomer).filter(c->c.getId().equals(draft.getCustomerId()) && Boolean.TRUE.equals(c.getIsActive())).findFirst()
                    .ifPresent(c->result.add(new DraftListing(draft.getId(),trip.getId(),c.getId(),trip.getDeliveryNumber(),c.getName(),draft.getLines().size(),draft.getUpdatedAt())));
        }
        return result;
    }

    @Transactional(readOnly=true)
    public List<DeliveryDto> options(Long customerId) {
        return (customerId==null?deliveries.findByStatus("IN_TRANSIT"):deliveries.findInTransitForCustomer(customerId)).stream().map(d->{
            var dto=DeliveryDto.from(d,true);
            var selected=dto.getInvoices().stream().filter(i->customerId==null || customerId.equals(i.getCustomerId())).toList();
            dto.setInvoices(selected);dto.setInvoiceIds(selected.stream().map(com.nbh.erp.sales.dto.InvoiceDto::getId).toList());
            dto.setInvoiceNumbers(selected.stream().map(com.nbh.erp.sales.dto.InvoiceDto::getInvoiceNumber).toList());
            dto.setTotalInvoicesCount(selected.size());dto.setTotalAmount(selected.stream().map(com.nbh.erp.sales.dto.InvoiceDto::getNetTotal).reduce(java.math.BigDecimal.ZERO,java.math.BigDecimal::add));
            return dto;
        }).toList();
    }
    private Delivery requireTrip(Long deliveryId,Long customerId,boolean lock,boolean allowDelivered) {
        Delivery trip=(lock?deliveries.findByIdForUpdate(deliveryId):deliveries.findById(deliveryId))
                .orElseThrow(()->new BusinessException("Delivery not found"));
        if("CANCELLED".equalsIgnoreCase(trip.getStatus())) {
            throw new BusinessException("Cannot process returns on a cancelled delivery trip.");
        }
        if(!allowDelivered && !"IN_TRANSIT".equals(trip.getStatus())) {
            throw new BusinessException("Select an In Transit delivery. This delivery is closed or not dispatched.");
        }
        if(customerId!=null && trip.getInvoices().stream().noneMatch(i->i.getCustomer().getId().equals(customerId) && Boolean.TRUE.equals(i.getCustomer().getIsActive()))) {
            throw new BusinessException("This customer has no invoices on the selected delivery");
        }
        return trip;
    }
    private Delivery requireTrip(Long deliveryId,Long customerId,boolean lock) {
        return requireTrip(deliveryId,customerId,lock,false);
    }
    @Transactional(readOnly=true)
    public List<ReturnableLine> eligible(Long deliveryId,Long customerId,String query) {
        if(deliveryId!=null) {
            requireTrip(deliveryId,customerId,false,true);
        }
        // The trip records collection context; products can originate on any
        // posted customer invoice, allocated newest first.
        return salesReturns.eligibleLines(customerId,query).stream().filter(line->!line.invoiceDate().isAfter(LocalDate.now(clock))).toList();
    }
    @Transactional(readOnly=true)
    public com.nbh.erp.sales.dto.InvoiceDto invoiceDetails(Long deliveryId,Long customerId,Long invoiceId) {
        if(deliveryId!=null)requireTrip(deliveryId,customerId,false);
        var invoice=invoiceService.getInvoiceById(invoiceId);
        if(invoice==null || !customerId.equals(invoice.getCustomerId()) || !com.nbh.erp.sales.service.InvoiceBalances.POSTED.contains(invoice.getStatus()))
            throw new BusinessException("Invoice does not belong to this customer or is not posted");
        return invoice;
    }
    public DeliveryReturnDraftDto dto(DeliveryReturnDraft draft) {
        return new DeliveryReturnDraftDto(draft.getId(),draft.getDeliveryId(),draft.getCustomerId(),draft.getRecordVersion(),
                draft.getLines().stream().map(l->{
                    var product=l.getProductId()==null?null:salesReturns.requireRejectedProduct(l.getProductId());
                    return new DeliveryReturnDraftDto.Line(l.getInvoiceItemId(),l.getQuantity(),l.getConditionType(),l.getReason(),l.getProductId(),product==null?null:product.getName(),product==null?null:product.getSku());
                }).toList(),draft.getUpdatedBy(),draft.getUpdatedAt());
    }
    @Transactional(readOnly=true)
    public DeliveryReturnDraftDto get(Long deliveryId,Long customerId) {
        requireTrip(deliveryId,customerId,false);
        return drafts.findByDeliveryIdAndCustomerId(deliveryId,customerId).map(this::dto).orElse(null);
    }
    @Transactional(readOnly=true)
    public List<DeliveryReturnDraftDto> forTrip(Long deliveryId) {
        return drafts.findByDeliveryIdOrderByIdAsc(deliveryId).stream().filter(d->!d.getLines().isEmpty()).map(this::dto).toList();
    }
    private void validateLines(Long deliveryId,Long customerId,List<DeliveryReturnDraftDto.Line> lines) {
        if(lines==null || lines.size()>100)throw new BusinessException("Add at most 100 return lines");
        Map<Long,ReturnableLine> available=lines.stream().allMatch(l->l!=null && "REJECTED".equals(l.conditionType()))?Map.of():eligible(deliveryId,customerId,null).stream().collect(Collectors.toMap(ReturnableLine::invoiceItemId,l->l));
        Set<Long> seen=new HashSet<>();
        for(var line:lines) {
            if(line!=null && "REJECTED".equals(line.conditionType())) {
                salesReturns.requireRejectedProduct(line.productId());
                if(line.quantity()==null || line.quantity().signum()<=0 || line.quantity().stripTrailingZeros().scale()>3)
                    throw new BusinessException("Enter a valid rejected quantity");
                if(line.reason()==null || line.reason().isBlank() || line.reason().length()>200)
                    throw new BusinessException("Enter a rejection reason");
                continue;
            }
            var source=line==null?null:available.get(line.invoiceItemId());
            if(source==null || !seen.add(line.invoiceItemId()))throw new BusinessException("Select each invoice line once from this customer's invoices");
            if(line.quantity()==null || line.quantity().signum()<=0 || line.quantity().stripTrailingZeros().scale()>3 || line.quantity().compareTo(source.availableQuantity())>0)
                throw new BusinessException("Return quantity exceeds the available invoice quantity. Refresh the delivery.");
            if(!Set.of("RESTOCKABLE","DAMAGED","REJECTED").contains(line.conditionType()==null?"":line.conditionType()) || line.reason()==null || line.reason().isBlank() || line.reason().length()>200)
                throw new BusinessException("Select a condition and enter a reason for every returned product");
        }
        // Keep the latest-invoice allocation authoritative on both client and server.
        var requested=new HashMap<Long,java.math.BigDecimal>();
        for(var line:lines)if(!"REJECTED".equals(line.conditionType()))requested.merge(available.get(line.invoiceItemId()).productId(),line.quantity(),java.math.BigDecimal::add);
        var actual=lines.stream().filter(l->!"REJECTED".equals(l.conditionType())).collect(Collectors.toMap(DeliveryReturnDraftDto.Line::invoiceItemId,DeliveryReturnDraftDto.Line::quantity));
        var ordered=available.values().stream().sorted(Comparator.comparing(ReturnableLine::invoiceDate).thenComparing(ReturnableLine::invoiceId).thenComparing(ReturnableLine::invoiceItemId).reversed()).toList();
        for(var product:requested.entrySet()) {
            var left=product.getValue();
            for(var source:ordered) {
                if(!source.productId().equals(product.getKey()) || left.signum()==0)continue;
                var quantity=left.min(source.availableQuantity());left=left.subtract(quantity);
                if(!actual.containsKey(source.invoiceItemId()) || actual.get(source.invoiceItemId()).compareTo(quantity)!=0)
                    throw new BusinessException("The newest eligible invoice quantities changed. Refresh the delivery and re-add this product.");
            }
            if(left.signum()>0)throw new BusinessException("Not enough returnable quantity remains on this customer's invoices");
        }
    }
    @Transactional
    public DeliveryReturnDraftDto save(Long deliveryId,Long customerId,DeliveryReturnDraftDto.Save request) {
        SecurityUtils.requirePermission("SALES_RETURN");requireTrip(deliveryId,customerId,true);
        var existing=drafts.findByDeliveryIdAndCustomerId(deliveryId,customerId);
        if(existing.isPresent() && !Objects.equals(request.expectedVersion(),existing.get().getRecordVersion()) || existing.isEmpty() && request.expectedVersion()!=null)
            throw new BusinessException("This return draft changed in another screen. Reopen it before saving.");
        validateLines(deliveryId,customerId,request.lines());
        var draft=existing.orElseGet(DeliveryReturnDraft::new);draft.setDeliveryId(deliveryId);draft.setCustomerId(customerId);
        draft.getLines().clear();request.lines().forEach(l->draft.getLines().add(new DeliveryReturnDraft.Line(l.invoiceItemId(),l.quantity(),l.conditionType(),l.reason().trim(),l.productId())));
        draft.setUpdatedAt(LocalDateTime.now(clock));drafts.saveAndFlush(draft);
        return dto(draft);
    }
    @Transactional
    public List<SalesReturnDto> submit(Long deliveryId,Long customerId,Long expectedVersion) {
        SecurityUtils.requirePermission("SALES_RETURN");Delivery trip=requireTrip(deliveryId,customerId,true);
        var draft=drafts.findByDeliveryIdAndCustomerId(deliveryId,customerId).orElseThrow(()->new BusinessException("Save the return draft first"));
        if(Objects.equals(expectedVersion,draft.getSubmittedVersion()) && draft.getBatchReference()!=null)return List.of(SalesReturnService.combineDocument(salesReturns.getReturnBatch(draft.getBatchReference())));
        if(!Objects.equals(expectedVersion,draft.getRecordVersion()))throw new BusinessException("This return draft changed. Reopen it before creating the return.");
        if(draft.getLines().isEmpty())throw new BusinessException("Add at least one returned product");
        var lines=dto(draft).lines();validateLines(deliveryId,customerId,lines);
        String batch=UUID.randomUUID().toString();
        var result=postLines(trip,customerId,lines,batch);
        draft.setSubmittedVersion(expectedVersion);draft.setBatchReference(result.getFirst().getBatchReference());draft.getLines().clear();draft.setUpdatedAt(LocalDateTime.now(clock));drafts.saveAndFlush(draft);
        return result;
    }
    /** Direct creation never persists unfinished work as a draft. */
    @Transactional
    public List<SalesReturnDto> create(Long deliveryId,Long customerId,DeliveryReturnDraftDto.Create request) {
        SecurityUtils.requirePermission("SALES_RETURN");
        var ticket=idempotency.reserve("createDeliverySalesReturn",List.of(deliveryId,customerId,request));
        if(ticket!=null && ticket.getResourceId()!=null) {
            var first=returns.findById(ticket.getResourceId()).orElseThrow();
            return List.of(salesReturns.getReturnDocument(first.getId()));
        }
        var trip=requireTrip(deliveryId,customerId,true);
        var existing=drafts.findByDeliveryIdAndCustomerId(deliveryId,customerId);
        if(existing.isPresent() && !Objects.equals(request.expectedVersion(),existing.get().getRecordVersion()) || existing.isEmpty() && request.expectedVersion()!=null)
            throw new BusinessException("This return draft changed in another screen. Reopen it before creating the return.");
        if(request.lines()==null || request.lines().isEmpty())throw new BusinessException("Add at least one returned product");
        validateLines(deliveryId,customerId,request.lines());
        var result=postLines(trip,customerId,request.lines(),UUID.randomUUID().toString());
        existing.ifPresent(draft->{draft.getLines().clear();draft.setSubmittedVersion(null);draft.setBatchReference(null);draft.setUpdatedAt(LocalDateTime.now(clock));drafts.saveAndFlush(draft);});
        return idempotency.complete(ticket,result.getFirst().getId(),result);
    }
    private List<SalesReturnDto> postLines(Delivery trip,Long customerId,List<DeliveryReturnDraftDto.Line> lines,String batch) {
        List<SalesReturnDto> result=new ArrayList<>();
        var priorParts=returns.findByDeliveryIdOrderByIdAsc(trip.getId()).stream()
                .filter(r->r.getCustomer().getId().equals(customerId) && !Set.of("CANCELLED","CANCELED").contains(r.getStatus())).toList();
        String reference=priorParts.stream().map(r->r.getBatchReference()).filter(Objects::nonNull).findFirst().orElse(batch);
        for(var part:priorParts){part.setBatchReference(reference);returns.save(part);}
        Map<Long,ReturnableLine> available=lines.stream().allMatch(l->"REJECTED".equals(l.conditionType()))?Map.of():eligible(trip.getId(),customerId,null).stream().collect(Collectors.toMap(ReturnableLine::invoiceItemId,l->l));
        Long rejectionInvoice=trip.getInvoices().stream().filter(i->i.getCustomer().getId().equals(customerId))
                .map(Invoice::getId).min(Long::compareTo).orElseThrow();
        var grouped=lines.stream().collect(Collectors.groupingBy(line->"REJECTED".equals(line.conditionType())?rejectionInvoice:available.get(line.invoiceItemId()).invoiceId(),TreeMap::new,Collectors.toList()));
        for(var group:grouped.entrySet()) {
            var selected=group.getValue();
            var requestLines=new ArrayList<CreateSalesReturnRequest.CreateSalesReturnItemRequest>();
            for(var line:selected) {
                var source="REJECTED".equals(line.conditionType())?null:available.get(line.invoiceItemId());
                var requestLine=new CreateSalesReturnRequest.CreateSalesReturnItemRequest("REJECTED".equals(line.conditionType())?null:source.invoiceItemId(),"REJECTED".equals(line.conditionType())?line.productId():source.productId(),line.quantity(),"REJECTED".equals(line.conditionType())?java.math.BigDecimal.ZERO:source.unitPrice(),line.conditionType());
                requestLine.setReason(line.reason());requestLines.add(requestLine);
            }
            String reason=selected.stream().map(DeliveryReturnDraftDto.Line::reason).distinct().collect(Collectors.joining("; "));
            var prior=returns.findByDeliveryIdOrderByIdAsc(trip.getId()).stream()
                    .filter(r->r.getInvoice().getId().equals(group.getKey()) && !Set.of("CANCELLED","CANCELED").contains(r.getStatus()))
                    .findFirst();
            SalesReturnDto created;
            if(prior.isPresent()) {
                var record=prior.get();
                var merged=new ArrayList<UpdateSalesReturnRequest.LineRequest>();
                for(var old:record.getItems())merged.add(new UpdateSalesReturnRequest.LineRequest(old.getInvoiceItemId(),old.getProduct().getId(),old.getQuantity(),old.getConditionType(),old.getReason()));
                for(var added:requestLines) {
                    var matching=merged.stream().filter(l->Objects.equals(l.getInvoiceItemId(),added.getInvoiceItemId())
                            && Objects.equals(l.getProductId(),added.getProductId()) && Objects.equals(l.getConditionType(),added.getConditionType())).findFirst();
                    if(matching.isPresent())matching.get().setQuantity(matching.get().getQuantity().add(added.getQuantity()));
                    else merged.add(new UpdateSalesReturnRequest.LineRequest(added.getInvoiceItemId(),added.getProductId(),added.getQuantity(),added.getConditionType(),added.getReason()));
                }
                created=salesReturns.updateSalesReturn(record.getId(),new UpdateSalesReturnRequest(record.getReason(),record.getReturnDate(),merged,null));
            } else {
                created=salesReturns.createForDelivery(new CreateSalesReturnRequest(group.getKey(),"CREDIT_NOTE",LocalDate.now(clock),"Delivery "+trip.getDeliveryNumber()+": "+reason,requestLines));
            }
            var record=returns.findById(created.getId()).orElseThrow();record.setDeliveryId(trip.getId());record.setBatchReference(reference);returns.saveAndFlush(record);
            result.add(salesReturns.getSalesReturnById(record.getId()));
        }
        return List.of(salesReturns.getReturnDocument(result.getFirst().getId()));
    }
    @Transactional(readOnly=true)
    public List<SalesReturnDto> posted(Long deliveryId) {
        var documents=new LinkedHashMap<Long,SalesReturnDto>();
        for(var record:returns.findByDeliveryIdOrderByIdAsc(deliveryId)) {
            var document=salesReturns.getReturnDocument(record.getId());documents.putIfAbsent(document.getId(),document);
        }
        return List.copyOf(documents.values());
    }
}
