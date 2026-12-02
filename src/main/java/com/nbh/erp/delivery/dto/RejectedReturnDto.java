package com.nbh.erp.delivery.dto;
import com.nbh.erp.salesreturn.entity.SalesReturn;
import java.util.List;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
/** Physical rejected goods being sent back; never a financial credit or stock movement. */
public record RejectedReturnDto(Long id,String returnNumber,Long customerId,String customerName,String customerCode,
        String invoiceNumber,LocalDate invoiceDate,LocalDateTime invoiceCreatedAt,LocalDate returnDate,
        String deliveryStatus,BigDecimal totalAmount,List<Line> items) {
    public record Line(Long id,String productName,String productSku,BigDecimal quantity,BigDecimal unitPrice,BigDecimal totalAmount,String reason) {
        public Line(Long id,String productName,String productSku,BigDecimal quantity,String reason) {
            this(id,productName,productSku,quantity,BigDecimal.ZERO,BigDecimal.ZERO,reason);
        }
    }
    public RejectedReturnDto(Long id,String returnNumber,Long customerId,String customerName,String customerCode,
            String invoiceNumber,LocalDate invoiceDate,LocalDateTime invoiceCreatedAt,LocalDate returnDate,
            String deliveryStatus,List<Line> items) {
        this(id,returnNumber,customerId,customerName,customerCode,invoiceNumber,invoiceDate,invoiceCreatedAt,returnDate,deliveryStatus,
                items == null ? BigDecimal.ZERO : items.stream().map(Line::totalAmount).filter(java.util.Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add),
                items);
    }
    public static RejectedReturnDto from(SalesReturn r) {
        var lines = r.getItems().stream()
                .filter(i->"REJECTED".equals(i.getConditionType()))
                .map(i -> {
                    BigDecimal lineTotal = i.getTotalAmount() != null ? i.getTotalAmount()
                            : (i.getUnitPrice() != null && i.getQuantity() != null ? i.getUnitPrice().multiply(i.getQuantity()) : BigDecimal.ZERO);
                    return new Line(i.getId(),i.getProduct().getName(),i.getProduct().getSku(),i.getQuantity(),i.getUnitPrice(),lineTotal,i.getReason());
                })
                .toList();
        BigDecimal total = lines.stream().map(Line::totalAmount).filter(java.util.Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new RejectedReturnDto(r.getId(),r.getReturnNumber(),r.getCustomer().getId(),r.getCustomer().getName(),
            r.getCustomer().getCustomerCode(),r.getInvoice()==null?null:r.getInvoice().getInvoiceNumber(),r.getInvoice()==null?null:r.getInvoice().getInvoiceDate(),r.getInvoice()==null?null:r.getInvoice().getCreatedAt(),r.getReturnDate(),
            r.getRejectedDelivery()==null || "CANCELLED".equals(r.getRejectedDelivery().getStatus())?"PENDING":r.getRejectedDelivery().getStatus(),
            total,lines);
    }
}
