package com.nbh.erp.salesreturn.dto;

import com.nbh.erp.salesreturn.entity.SalesReturn;
import com.nbh.erp.salesreturn.entity.SalesReturnItem;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SalesReturnDto {
    private Long id;
    private String returnNumber;
    private String batchReference;
    private Long deliveryId;
    private String deliveryNumber;
    private Long rejectedDeliveryId;
    private String rejectedDeliveryNumber;
    private String rejectedDeliveryStatus;
    private Long creditNoteId;
    private String creditNoteNumber;
    private BigDecimal creditAmount;
    private BigDecimal availableCredit;
    @Builder.Default
    private BigDecimal appliedCredit = BigDecimal.ZERO;
    @Builder.Default
    private BigDecimal originalInvoiceDeduction = BigDecimal.ZERO;
    private Long invoiceId;
    private String invoiceNumber;
    private LocalDate invoiceDate;
    private Long warehouseId;
    private String warehouseCode;
    private String warehouseName;
    private Long customerId;
    private String customerCode;
    private String customerName;
    private String customerAddress;
    private String status;
    private String condition;
    private List<String> conditions;
    private Boolean editable;
    private String settlementStatus;
    private String settlementStatusLabel;
    private String returnType;
    private BigDecimal totalAmount;
    private BigDecimal refundAmount;
    private LocalDate returnDate;
    private String reason;
    private List<SalesReturnItemDto> items;
    private List<SalesReturnDto> documents;
    private String createdBy;
    private LocalDateTime createdAt;

    public static SalesReturnDto from(SalesReturn sr) {
        return SalesReturnDto.builder()
                .id(sr.getId())
                .returnNumber(sr.getReturnNumber())
                .batchReference(sr.getBatchReference())
                .deliveryId(sr.getDeliveryId())
                .rejectedDeliveryId(sr.getRejectedDelivery() != null ? sr.getRejectedDelivery().getId() : null)
                .rejectedDeliveryNumber(sr.getRejectedDelivery() != null ? sr.getRejectedDelivery().getDeliveryNumber() : null)
                .rejectedDeliveryStatus(sr.getRejectedDelivery() != null ? sr.getRejectedDelivery().getStatus() : null)
                .invoiceId(sr.getInvoice()==null?null:sr.getInvoice().getId())
                .invoiceNumber(sr.getInvoice()==null?null:sr.getInvoice().getInvoiceNumber())
                .invoiceDate(sr.getInvoice()==null?null:sr.getInvoice().getInvoiceDate())
                .warehouseId(sr.getWarehouse()==null?null:sr.getWarehouse().getId())
                .warehouseCode(sr.getWarehouse()==null?null:sr.getWarehouse().getCode())
                .warehouseName(sr.getWarehouse()==null?null:sr.getWarehouse().getName())
                .customerId(sr.getCustomer().getId())
                .customerCode(sr.getCustomer().getCustomerCode())
                .customerName(sr.getCustomer().getName())
                .customerAddress(sr.getCustomer().getAddress())
                .status("COMPLETED".equals(sr.getStatus()) ? "GOOD_RETURN" : sr.getStatus())
                .condition(("CANCELLED".equals(sr.getStatus()) || "CANCELED".equals(sr.getStatus()) || "DRAFT".equals(sr.getStatus())) ? null : ("COMPLETED".equals(sr.getStatus()) ? "GOOD_RETURN" : sr.getStatus()))
                .returnType(sr.getReturnType())
                .totalAmount(sr.getTotalAmount())
                .refundAmount(sr.getRefundAmount())
                .returnDate(sr.getReturnDate())
                .reason(sr.getReason())
                .createdBy(sr.getCreatedBy())
                .createdAt(sr.getCreatedAt())
                .items(sr.getItems() != null
                        ? sr.getItems().stream().map(SalesReturnItemDto::from).collect(Collectors.toList())
                        : List.of())
                .build();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SalesReturnItemDto {
        private Long id;
        private Long invoiceItemId;
        private Long invoiceId;
        private String invoiceNumber;
        private LocalDate invoiceDate;
        private BigDecimal originalUnitPrice;
        private Long productId;
        private String productSku;
        private String productName;
        private String unitOfMeasure;
        private BigDecimal quantity;
        private BigDecimal unitPrice;
        private String conditionType;
        private String reason;
        private BigDecimal totalAmount;
        private BigDecimal grossAmount;
        private BigDecimal posPercentageDiscount;
        private BigDecimal posAmountDiscount;
        private BigDecimal invoiceDiscount;
        private BigDecimal cashDiscount;
        private BigDecimal taxAmount;
        private Boolean isRestocked;

        public static SalesReturnItemDto from(SalesReturnItem item) {
            var invoice=item.getSalesReturn().getInvoice();
            var original=invoice==null?null:invoice.getItems().stream().filter(line->java.util.Objects.equals(line.getId(),item.getInvoiceItemId())).findFirst().orElse(null);
            var pricing=original==null?null:com.nbh.erp.salesreturn.service.ReturnPricing.calculate(invoice,original,item.getQuantity());
            return SalesReturnItemDto.builder()
                    .grossAmount(pricing==null?null:pricing.gross())
                    .posPercentageDiscount(pricing==null?null:pricing.posPercentageDiscount())
                    .posAmountDiscount(pricing==null?null:pricing.posAmountDiscount())
                    .invoiceDiscount(pricing==null?null:pricing.invoiceDiscount())
                    .cashDiscount(pricing==null?null:pricing.cashDiscount())
                    .taxAmount(pricing==null?null:pricing.tax().add(item.getTotalAmount().subtract(pricing.net())))
                    .id(item.getId())
                    .invoiceItemId(item.getInvoiceItemId())
                    .invoiceId(invoice==null?null:invoice.getId())
                    .invoiceNumber((invoice==null || "REJECTED".equals(item.getConditionType()))?null:invoice.getInvoiceNumber())
                    .invoiceDate((invoice==null || "REJECTED".equals(item.getConditionType()))?null:invoice.getInvoiceDate())
                    .originalUnitPrice(original==null?null:original.getUnitPrice())
                    .productId(item.getProduct().getId())
                    .productSku(item.getProduct().getSku())
                    .productName(item.getProduct().getName())
                    .unitOfMeasure(item.getProduct().getUnitOfMeasure())
                    .quantity(item.getQuantity())
                    .unitPrice(item.getUnitPrice())
                    .conditionType(item.getConditionType())
                    .reason(item.getReason()!=null?item.getReason():item.getSalesReturn().getReason())
                    .totalAmount(item.getTotalAmount())
                    .isRestocked(item.getIsRestocked())
                    .build();
        }
    }
}
