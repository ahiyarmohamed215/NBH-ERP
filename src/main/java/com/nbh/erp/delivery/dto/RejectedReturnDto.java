package com.nbh.erp.delivery.dto;
import com.nbh.erp.salesreturn.entity.SalesReturn;
import java.util.List;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
/** Physical rejected goods being sent back; never a financial credit or stock movement. */
public record RejectedReturnDto(Long id,String returnNumber,Long customerId,String customerName,String customerCode,
        String invoiceNumber,LocalDate invoiceDate,LocalDateTime invoiceCreatedAt,LocalDate returnDate,
        String deliveryStatus,List<Line> items) {
    public record Line(Long id,String productName,String productSku,BigDecimal quantity,String reason) {}
    public static RejectedReturnDto from(SalesReturn r) {
        return new RejectedReturnDto(r.getId(),r.getReturnNumber(),r.getCustomer().getId(),r.getCustomer().getName(),
            r.getCustomer().getCustomerCode(),r.getInvoice()==null?null:r.getInvoice().getInvoiceNumber(),r.getInvoice()==null?null:r.getInvoice().getInvoiceDate(),r.getInvoice()==null?null:r.getInvoice().getCreatedAt(),r.getReturnDate(),
            r.getRejectedDelivery()==null || "CANCELLED".equals(r.getRejectedDelivery().getStatus())?"PENDING":r.getRejectedDelivery().getStatus(),
            r.getItems().stream().filter(i->"REJECTED".equals(i.getConditionType())).map(i->new Line(i.getId(),i.getProduct().getName(),i.getProduct().getSku(),i.getQuantity(),i.getReason())).toList());
    }
}
