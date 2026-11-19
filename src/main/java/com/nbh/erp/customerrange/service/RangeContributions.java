package com.nbh.erp.customerrange.service;

import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;

/** Range-only amounts. Invoice net totals are before return-credit allocations. */
public final class RangeContributions {
    private RangeContributions() {}
    public record Contribution(Invoice bill, String stage, String invoiceNumber, BigDecimal reviewedAmount,
            BigDecimal overallDiscount, BigDecimal cashDiscount, BigDecimal taxAdjustment, BigDecimal amount) {}

    public static LocalDateTime reviewedAt(Invoice bill) {
        return bill.getFirstReviewedAt()!=null ? bill.getFirstReviewedAt() : bill.getReviewedAt();
    }
    public static BigDecimal money(BigDecimal value) {
        return (value==null?BigDecimal.ZERO:value).setScale(2,RoundingMode.HALF_UP);
    }
    public static BigDecimal provisional(BigDecimal value) {
        BigDecimal amount=money(value);
        return amount.subtract(money(amount.multiply(new BigDecimal("0.05"))));
    }

    public static List<Contribution> calculate(List<Invoice> bills, InvoiceRepository invoices) {
        Map<Long,Contribution> allocated=new HashMap<>();
        var parentIds=bills.stream().map(Invoice::getMergedInvoiceId).filter(Objects::nonNull).distinct().toList();
        for(Invoice parent:invoices.findAllById(parentIds)) {
            if(!Set.of("COMPLETED","PARTIAL","PAID").contains(parent.getStatus()))continue;
            // Include every source, including other review months, when sharing invoice discounts.
            var sources=new ArrayList<>(invoices.findByMergedInvoiceId(parent.getId()));
            sources.sort(Comparator.comparing(Invoice::getId));
            BigDecimal weight=sources.stream().map(b->money(b.getNetTotal())).reduce(BigDecimal.ZERO,BigDecimal::add);
            if(weight.signum()<=0)continue;
            BigDecimal sourceDiscount=sources.stream().map(b->money(b.getDiscountAmount())).reduce(BigDecimal.ZERO,BigDecimal::add);
            BigDecimal overall=money(parent.getDiscountAmount()).subtract(sourceDiscount).max(BigDecimal.ZERO);
            BigDecimal cash=money(parent.getCashDiscountAmount());
            BigDecimal cumulative=BigDecimal.ZERO;
            for(Invoice source:sources) {
                BigDecimal next=cumulative.add(money(source.getNetTotal()));
                BigDecimal net=share(parent.getNetTotal(),cumulative,next,weight);
                BigDecimal od=share(overall,cumulative,next,weight), cd=share(cash,cumulative,next,weight);
                BigDecimal raw=money(source.getNetTotal());
                // Tax is recalculated by invoicing after discounts; expose its allocated change as well.
                BigDecimal tax=net.subtract(raw.subtract(od).subtract(cd));
                allocated.put(source.getId(),new Contribution(source,"INVOICED",parent.getInvoiceNumber(),raw,od,cd,tax,net));
                cumulative=next;
            }
        }
        List<Contribution> result=new ArrayList<>();
        for(Invoice bill:bills) {
            Contribution actual=allocated.get(bill.getId());
            if(actual!=null)result.add(actual);
            else if(bill.getMergedInvoiceId()==null) {
                BigDecimal raw=money(bill.getNetTotal());
                // A directly finalized reviewed bill already contains its actual discounts.
                boolean posted=Set.of("COMPLETED","PARTIAL","PAID").contains(bill.getStatus());
                BigDecimal net=posted?raw:provisional(raw);
                BigDecimal overall=posted?money(bill.getDiscountAmount()):money(BigDecimal.ZERO);
                BigDecimal cash=posted?money(bill.getCashDiscountAmount()):raw.subtract(net);
                BigDecimal tax=posted?money(bill.getTaxAmount()):money(BigDecimal.ZERO);
                BigDecimal reviewed=posted?raw.add(overall).add(cash).subtract(tax):raw;
                result.add(new Contribution(bill,posted?"INVOICED":"WAREHOUSE_REVIEWED",posted?bill.getInvoiceNumber():null,
                        reviewed,overall,cash,tax,net));
            }
        }
        return result;
    }

    private static BigDecimal share(BigDecimal total,BigDecimal before,BigDecimal after,BigDecimal weight) {
        // Cumulative rounding makes all source shares sum exactly to the invoice total.
        return money(total).multiply(after).divide(weight,2,RoundingMode.HALF_UP)
                .subtract(money(total).multiply(before).divide(weight,2,RoundingMode.HALF_UP));
    }
}
