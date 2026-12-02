package com.nbh.erp.salesreturn.dto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
public record DeliveryReturnDraftDto(Long id,Long deliveryId,Long customerId,Long invoiceId,String deliveryNumber,String invoiceNumber,String customerName,Long recordVersion,
        List<Line> lines,String updatedBy,LocalDateTime updatedAt) {
    public DeliveryReturnDraftDto(Long id,Long deliveryId,Long customerId,Long recordVersion,
            List<Line> lines,String updatedBy,LocalDateTime updatedAt) {
        this(id,deliveryId,customerId,null,null,null,null,recordVersion,lines,updatedBy,updatedAt);
    }
    public record Line(Long invoiceItemId,@NotNull @DecimalMin("0.001") @Digits(integer=12,fraction=3) BigDecimal quantity,
            @NotNull @Pattern(regexp="RESTOCKABLE|DAMAGED|REJECTED") String conditionType,@NotBlank @Size(max=200) String reason, Long productId, String productName, String productSku) {
        public Line(Long invoiceItemId,BigDecimal quantity,String conditionType,String reason,Long productId) {
            this(invoiceItemId,quantity,conditionType,reason,productId,null,null);
        }
        public Line(Long invoiceItemId,BigDecimal quantity,String conditionType,String reason) {
            this(invoiceItemId,quantity,conditionType,reason,null);
        }
    }
    public record Save(Long expectedVersion,Long invoiceId,@NotNull @Size(max=100) List<@Valid Line> lines) {
        public Save(Long expectedVersion,List<Line> lines) {
            this(expectedVersion,null,lines);
        }
    }
    public record Create(Long expectedVersion,@NotEmpty @Size(max=100) List<@Valid Line> lines) {}
    public record Submit(@NotNull Long expectedVersion) {}
}
