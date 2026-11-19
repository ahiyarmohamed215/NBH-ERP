package com.nbh.erp.sales.dto;

import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.InvoiceItem;
import java.math.*;
import java.util.*;

/** Display-only source breakdown; invoice-wide discounts remain on the final invoice. */
public record InvoiceWarehouseSection(Long warehouseId,String warehouseCode,String warehouseName,Long billId,String billNumber,
        List<InvoiceDto.InvoiceItemDto> items,BigDecimal subtotal,BigDecimal billDiscount,BigDecimal taxAmount,BigDecimal total,
        InvoicePacking packing,InvoicePacking billPacking,java.time.LocalDate billDate) {
    public static List<InvoiceWarehouseSection> from(List<Invoice> bills){
        var result=new ArrayList<InvoiceWarehouseSection>();
        for(var bill:bills.stream().sorted(Comparator.comparing(Invoice::getId)).toList()){
            var groups=new TreeMap<Long,List<InvoiceItem>>();
            for(var item:bill.getItems())groups.computeIfAbsent(item.fulfillmentWarehouse().getId(),id->new ArrayList<>()).add(item);
            BigDecimal remainingDiscount=bill.getDiscountAmount(),remainingTax=bill.getTaxAmount();int index=0;
            for(var lines:groups.values()){
                var warehouse=lines.getFirst().fulfillmentWarehouse();boolean last=++index==groups.size();
                var subtotal=lines.stream().map(InvoiceItem::getTotalPrice).reduce(BigDecimal.ZERO,BigDecimal::add);
                var discount=last?remainingDiscount:bill.getSubtotal().signum()==0?BigDecimal.ZERO:bill.getDiscountAmount().multiply(subtotal).divide(bill.getSubtotal(),2,RoundingMode.HALF_UP);
                var tax=last?remainingTax:bill.getTaxAmount().multiply(subtotal).divide(bill.getSubtotal().signum()==0?BigDecimal.ONE:bill.getSubtotal(),2,RoundingMode.HALF_UP);
                discount=discount.min(remainingDiscount);tax=tax.min(remainingTax);
                remainingDiscount=remainingDiscount.subtract(discount);remainingTax=remainingTax.subtract(tax);
                var saved=bill.getWarehousePacking().get(warehouse.getId());
                var packing=saved!=null?saved.toDto():groups.size()==1?InvoicePacking.from(bill):null;
                result.add(new InvoiceWarehouseSection(warehouse.getId(),warehouse.getCode(),warehouse.getName(),bill.getId(),bill.getHeldNumber(),
                    lines.stream().map(InvoiceDto.InvoiceItemDto::from).toList(),subtotal,discount,tax,subtotal.subtract(discount).add(tax),packing,InvoicePacking.from(bill),bill.getInvoiceDate()));
            }
        }
        return result.stream().sorted(Comparator.comparing(InvoiceWarehouseSection::warehouseName,Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)).thenComparing(InvoiceWarehouseSection::warehouseId).thenComparing(InvoiceWarehouseSection::billId)).toList();
    }
}
