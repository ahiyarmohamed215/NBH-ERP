package com.nbh.erp.sales.service;

import com.nbh.erp.sales.entity.*;
import com.nbh.erp.sales.repository.*;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.audit.service.AuditLogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import java.math.*;
import java.time.*;

/** Warehouse review issues the approved sale quantities; merging must not issue them again. */
@Service @RequiredArgsConstructor
public class HeldWarehouseWorkflow {
    private final InvoiceRepository invoices;
    private final StockService stock;
    private final AuditLogService audit;
    private final Clock clock;
    private final HeldOriginalsService originals;
    private final com.nbh.erp.customer.service.PosCustomerAccess posCustomers;
    private final PosAllocationService allocations;
    private final org.springframework.context.ApplicationEventPublisher events;
    private final com.nbh.erp.customerrange.service.CustomerRangeService customerRanges;

    public record SendRequest(Long expectedVersion,String assignedStaff,Boolean printNow) {
        public SendRequest(Long version,String staff){this(version,staff,true);}
    }
    public record ReviewLine(Long itemId,BigDecimal approvedQuantity,BigDecimal physicalStock,BigDecimal discountRate,BigDecimal discountAmount) {
        public ReviewLine(Long itemId,BigDecimal approvedQuantity,BigDecimal physicalStock){this(itemId,approvedQuantity,physicalStock,null,null);}
    }
    public record ReviewRequest(Long expectedVersion,String remarks,List<ReviewLine> items,Map<Long,com.nbh.erp.sales.dto.InvoicePacking> warehousePacking) {
        public ReviewRequest(Long version,String remarks,List<ReviewLine> items){this(version,remarks,items,null);}
    }

    public void access(Invoice bill){
        com.nbh.erp.customer.repository.CustomerRepository.requireActive(bill.getCustomer());
        String name=SecurityUtils.getCurrentUsername().orElse("");
        if(!(SecurityUtils.isAdministrator() || SecurityUtils.hasAuthority("SALES_VIEW_ALL")) && !(SecurityUtils.hasAuthority("SALES_EDIT") && !"HELD".equals(bill.getStatus())) && !Objects.equals(name,bill.getCreatedBy()))
            throw new org.springframework.security.access.AccessDeniedException("You do not have permission to access this held bill");
    }
    private Invoice lock(Long id,Long version){
        Invoice bill=invoices.findByIdForUpdate(id).orElseThrow(()->new BusinessException("Held bill not found"));access(bill);
        if(version==null || version!=bill.getRecordVersion())throw new BusinessException("This bill changed. Reopen it before continuing.");
        return bill;
    }
    @Transactional
    public InvoiceDto send(Long id,SendRequest request){
        Invoice bill=lock(id,request.expectedVersion());
        if(!"HELD".equals(bill.getStatus()))throw new BusinessException("Only held bills can be sent to the warehouse");
        posCustomers.requireAssigned(bill.getCustomer().getId());
        bill.setAssignedStaff(null);
        originals.capture(bill);
        if(!Boolean.FALSE.equals(request.printNow())){
            bill.setStatus("SENT_TO_WAREHOUSE");
            if(bill.getOriginalHeldSnapshot()!=null && bill.getOriginalHeldSentAt()==null)
                bill.setOriginalHeldSentAt(LocalDateTime.now(clock));
        } else {
            bill.setStatus("YET_TO_PRINT");
        }
        invoices.saveAndFlush(bill);
        if("SENT_TO_WAREHOUSE".equals(bill.getStatus()))events.publishEvent(new HeldPerformanceChanged(bill.getId()));
        audit.log("ONHOLD_SENT","Invoice",bill.getHeldNumber(),"Onhold bill saved for warehouse review");
        return InvoiceDto.from(bill);
    }
    @Transactional
    public InvoiceDto reprint(Long id,Long warehouseId){
        Invoice bill=invoices.findByIdForUpdate(id).orElseThrow();access(bill);
        if("HELD".equals(bill.getStatus()) || "CANCELLED".equals(bill.getStatus()))throw new BusinessException("Send this bill to the warehouse first");
        if(warehouseId!=null && bill.getOriginalHeldSnapshot()==null && bill.getItems().stream().noneMatch(i->i.fulfillmentWarehouse().getId().equals(warehouseId)))throw new BusinessException("Warehouse is not part of this bill");
        audit.log("HELD_REPRINT","Invoice",bill.getHeldNumber(),"Explicitly requested another warehouse copy");
        if("YET_TO_PRINT".equals(bill.getStatus())){
            bill.setStatus("SENT_TO_WAREHOUSE");
            if(bill.getOriginalHeldSnapshot()!=null && bill.getOriginalHeldSentAt()==null)
                bill.setOriginalHeldSentAt(LocalDateTime.now(clock));
            invoices.saveAndFlush(bill);
            events.publishEvent(new HeldPerformanceChanged(bill.getId()));
        }
        return InvoiceDto.from(bill);
    }
    public record ReviewStock(Long productId,Long warehouseId,BigDecimal availableForBill,BigDecimal otherReserved) {}
    public record ReviewLimits(List<PosAllocationService.Limit> limits,List<ReviewStock> stock) {}
    @Transactional(readOnly=true)
    public ReviewLimits reviewLimits(Long id){
        var bill=invoices.findById(id).orElseThrow(()->new BusinessException("Onhold bill not found"));access(bill);
        var rows=new LinkedHashMap<String,ReviewStock>();
        for(var item:bill.getItems()){
            Long product=item.getProduct().getId(),warehouse=item.fulfillmentWarehouse().getId();var key=warehouse+":"+product;if(rows.containsKey(key))continue;
            var own=Boolean.TRUE.equals(bill.getStockReserved())?bill.getItems().stream().filter(line->line.getProduct().getId().equals(product) && line.fulfillmentWarehouse().getId().equals(warehouse)).map(InvoiceItem::getQuantity).reduce(BigDecimal.ZERO,BigDecimal::add):BigDecimal.ZERO;
            var balance=stock.getStockBalance(warehouse,product);
            var reserved=balance.getReservedQuantity()==null?BigDecimal.ZERO:balance.getReservedQuantity();
            rows.put(key,new ReviewStock(product,warehouse,stock.getAvailableStock(warehouse,product).add(own).add(Boolean.TRUE.equals(bill.getStockDeducted())?bill.getItems().stream().filter(line->line.getProduct().getId().equals(product) && line.fulfillmentWarehouse().getId().equals(warehouse)).map(InvoiceItem::getQuantity).reduce(BigDecimal.ZERO,BigDecimal::add):BigDecimal.ZERO),reserved.subtract(own).max(BigDecimal.ZERO)));
        }
        return new ReviewLimits(allocations.forBill(bill),new ArrayList<>(rows.values()));
    }
    @Transactional
    public InvoiceDto review(Long id,ReviewRequest request){
        SecurityUtils.requirePermission("SALES_EDIT");
        Invoice bill=lock(id,request.expectedVersion());
        if(!Set.of("SENT_TO_WAREHOUSE","STOCK_ADJUSTED").contains(bill.getStatus()) || bill.getMergedInvoiceId()!=null)throw new BusinessException("Only sent or warehouse-reviewed bills that have not been invoiced can be edited");
        if(bill.getOriginalHeldSnapshot()==null){originals.capture(bill);bill.setOriginalHeldSentAt(LocalDateTime.now(clock));}
        String name=SecurityUtils.getCurrentUsername().orElseThrow();
        if(request.items()==null || request.items().size()!=bill.getItems().size())throw new BusinessException("Review every bill line");
        Map<Long,ReviewLine> input=new HashMap<>();
        for(var line:request.items()){
            if(line.itemId()==null || input.put(line.itemId(),line)!=null)throw new BusinessException("Duplicate or missing bill line");
            if(line.approvedQuantity()==null || line.approvedQuantity().signum()<0 || line.approvedQuantity().stripTrailingZeros().scale()>2)throw new BusinessException("Enter approved quantities with up to two decimals");
            if(line.physicalStock()!=null)throw new BusinessException("Physical stock cannot be changed in Warehouse Review. Use Inventory Stock Adjustments.");
        }
        if(request.remarks()==null || request.remarks().isBlank() || request.remarks().length()>1000)throw new BusinessException("Enter warehouse review remarks, up to 1000 characters");
        if(request.warehousePacking()!=null){
            var warehouseIds=bill.getItems().stream().map(i->i.fulfillmentWarehouse().getId()).collect(java.util.stream.Collectors.toSet());
            if(!request.warehousePacking().keySet().equals(warehouseIds))throw new BusinessException("Enter packing quantities for every bill warehouse");
            for(var entry:request.warehousePacking().entrySet()){
                if(entry.getValue()==null)throw new BusinessException("Enter packing quantities for every bill warehouse");
                entry.getValue().validate();
                boolean approved=bill.getItems().stream().anyMatch(i->i.fulfillmentWarehouse().getId().equals(entry.getKey()) && input.get(i.getId())!=null && input.get(i.getId()).approvedQuantity().signum()>0);
                if(!approved && !entry.getValue().equals(new com.nbh.erp.sales.dto.InvoicePacking(0,0,0,0)))throw new BusinessException("Packing must be zero for a warehouse with no approved products");
            }
            var packing=com.nbh.erp.sales.dto.InvoicePacking.sum(request.warehousePacking().values());packing.validate();packing.applyTo(bill);
            bill.getWarehousePacking().clear();request.warehousePacking().forEach((warehouse,value)->bill.getWarehousePacking().put(warehouse,WarehousePacking.from(value)));
        }
        allocations.lockStaff(bill);
        var ordered=bill.getItems().stream().sorted(Comparator.comparing((InvoiceItem i)->i.fulfillmentWarehouse().getId()).thenComparing(i->i.getProduct().getId())).toList();
        var issuedQuantities=new HashMap<Long,BigDecimal>();
        if(Boolean.TRUE.equals(bill.getStockDeducted()))for(var item:ordered)issuedQuantities.put(item.getId(),item.getQuantity());
        var issuedTotals=new HashMap<String,BigDecimal>();
        for(var item:ordered)issuedTotals.merge(item.fulfillmentWarehouse().getId()+":"+item.getProduct().getId(),issuedQuantities.getOrDefault(item.getId(),BigDecimal.ZERO),BigDecimal::add);
        boolean reserved=Boolean.TRUE.equals(bill.getStockReserved());
        if(reserved)for(var item:ordered)stock.changeReservation(item.fulfillmentWarehouse().getId(),item.getProduct().getId(),item.getQuantity().negate());
        List<String> changes=new ArrayList<>();
        for(var item:ordered){
            var line=input.get(item.getId());if(line==null)throw new BusinessException("Bill line does not match this review");
            if(!Boolean.TRUE.equals(item.fulfillmentWarehouse().getIsActive()) || !Boolean.TRUE.equals(item.getProduct().getIsActive()))throw new BusinessException("A bill product or warehouse is inactive");
            if(item.getQuantity().compareTo(line.approvedQuantity())!=0)
                changes.add(item.getProduct().getSku()+" / "+item.fulfillmentWarehouse().getCode()+": "+item.getQuantity().toPlainString()+" -> "+line.approvedQuantity().toPlainString());
            BigDecimal approved=line.approvedQuantity();
            BigDecimal gross=approved.multiply(item.getUnitPrice());
            BigDecimal rate=line.discountRate()!=null?line.discountRate():item.getDiscountRate()!=null?item.getDiscountRate():BigDecimal.ZERO;
            if(rate.signum()<0 || rate.compareTo(BigDecimal.valueOf(20))>0 || rate.stripTrailingZeros().scale()>2)
                throw new BusinessException("Line discount percentage must be between 0 and 20 with up to two decimals");
            if(line.discountAmount()!=null && (line.discountAmount().signum()<0 || line.discountAmount().stripTrailingZeros().scale()>2))
                throw new BusinessException("Line discount amount must be non-negative with up to two decimals");
            BigDecimal rateDiscount=rate.signum()>0 ? gross.multiply(rate).divide(BigDecimal.valueOf(100),2,RoundingMode.HALF_UP) : BigDecimal.ZERO;
            BigDecimal cashDiscount=line.discountAmount()!=null?line.discountAmount():item.getQuantity().signum()==0?BigDecimal.ZERO:item.getDiscountAmount().multiply(approved).divide(item.getQuantity(),2,RoundingMode.HALF_UP);
            BigDecimal totalDiscount=rateDiscount.add(cashDiscount);
            BigDecimal maxDiscount=gross.multiply(new BigDecimal("0.20")).setScale(2,RoundingMode.HALF_UP);
            if((line.discountRate()!=null || line.discountAmount()!=null) && totalDiscount.compareTo(maxDiscount.add(new BigDecimal("0.01")))>0)
                throw new BusinessException("Total line discount cannot exceed 20% of the approved product value");
            if(totalDiscount.compareTo(gross)>0)throw new BusinessException("Line discounts exceed the approved product value for "+item.getProduct().getSku());
            if(rate.compareTo(item.getDiscountRate()==null?BigDecimal.ZERO:item.getDiscountRate())!=0 || cashDiscount.compareTo(item.getDiscountAmount())!=0)
                changes.add(item.getProduct().getSku()+": line discount "+item.getDiscountRate()+"% / "+item.getDiscountAmount()+" -> "+rate+"% / "+cashDiscount);
            item.setDiscountRate(rate);
            item.setQuantity(approved);item.setDiscountAmount(cashDiscount);item.setTotalPrice(gross.subtract(totalDiscount));
        }
        bill.getItems().removeIf(i->i.getQuantity().signum()==0);
        if(bill.getItems().isEmpty())throw new BusinessException("No approved products remain. Cancel the held bill instead.");
        allocations.validate(bill);
        Map<String,BigDecimal> approvedTotals=new TreeMap<>();
        for(var item:bill.getItems())approvedTotals.merge(item.fulfillmentWarehouse().getId()+":"+item.getProduct().getId(),item.getQuantity(),BigDecimal::add);
        for(var item:bill.getItems()){
            var key=item.fulfillmentWarehouse().getId()+":"+item.getProduct().getId();
            var approvedTotal=approvedTotals.remove(key);if(approvedTotal==null)continue;
            if(approvedTotal.compareTo(stock.getAvailableStockForUpdate(item.fulfillmentWarehouse().getId(),item.getProduct().getId()).add(issuedTotals.getOrDefault(key,BigDecimal.ZERO)))>0)
                throw new BusinessException("Approved quantity exceeds available warehouse stock for "+item.getProduct().getName());
        }
        bill.setSubtotal(bill.getItems().stream().map(InvoiceItem::getTotalPrice).reduce(BigDecimal.ZERO,BigDecimal::add));
        if(bill.getDiscountAmount().compareTo(bill.getSubtotal())>0)throw new BusinessException("Bill discount exceeds the approved subtotal. Revise the bill before sending.");
        bill.setTaxAmount(bill.getSubtotal().subtract(bill.getDiscountAmount()).multiply(bill.getTaxRate()).divide(BigDecimal.valueOf(100),2,RoundingMode.HALF_UP));
        bill.setNetTotal(bill.getSubtotal().subtract(bill.getDiscountAmount()).add(bill.getTaxAmount()));bill.setBalanceAmount(bill.getNetTotal());
        // Return reductions first, then issue increases; repeated reviews never issue the same units twice.
        for(var item:ordered){
            var reduction=issuedQuantities.getOrDefault(item.getId(),BigDecimal.ZERO).subtract(item.getQuantity());
            if(reduction.signum()>0)stock.increaseStock(item.fulfillmentWarehouse().getId(),item.getProduct().getId(),reduction,item.getCostPrice(),"WAREHOUSE_REVIEW_EDIT",bill.getHeldNumber(),"Approved quantity reduced in warehouse review");
        }
        for(var item:ordered){
            var increase=item.getQuantity().subtract(issuedQuantities.getOrDefault(item.getId(),BigDecimal.ZERO));
            if(increase.signum()>0)stock.decreaseStock(item.fulfillmentWarehouse().getId(),item.getProduct().getId(),increase,item.getCostPrice(),"SALE",bill.getHeldNumber(),"Sale confirmed by warehouse review");
        }
        bill.setStockReserved(false);
        bill.setStockDeducted(true);
        bill.setStatus("STOCK_ADJUSTED");bill.setReviewedBy(name);
        if(bill.getFirstReviewedAt()==null)bill.setFirstReviewedAt(bill.getReviewedAt()!=null?bill.getReviewedAt():LocalDateTime.now(clock));
        bill.setReviewedAt(LocalDateTime.now(clock));
        bill.setNotes((bill.getNotes()==null?"":bill.getNotes()+"\n")+"Warehouse review: "+request.remarks());
        invoices.saveAndFlush(bill);
        customerRanges.onInvoiceFinalized(bill);
        audit.log("HELD_WAREHOUSE_REVIEW","Invoice",bill.getHeldNumber(),request.remarks()+"\n"+(changes.isEmpty()?"No quantity or discount changes.":String.join("\n",changes)));return InvoiceDto.from(bill);
    }
}
