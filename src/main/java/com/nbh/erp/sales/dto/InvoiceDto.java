package com.nbh.erp.sales.dto;

import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.InvoiceItem;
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
public class InvoiceDto {
    private InvoicePacking packing;
    private java.util.Map<Long,InvoicePacking> warehousePacking;
    private Long id;
    private String publicId;
    private long recordVersion;
    private String invoiceNumber;
    private String heldNumber;
    private Long mergedInvoiceId;
    private String assignedStaff;
    private String reviewedBy;
    private LocalDateTime reviewedAt;
    private List<String> sourceHeldNumbers;
    public record HeldBillSource(Long id,String number,String status,BigDecimal amount,long recordVersion) {}
    private List<HeldBillSource> sourceHeldBills;
    private List<InvoiceWarehouseSection> warehouseSections;
    public record AppliedSalesReturn(String returnNumber, String creditNoteNumber, BigDecimal amount, BigDecimal totalAmount,
                                     List<com.nbh.erp.salesreturn.dto.SalesReturnDto.SalesReturnItemDto> items) {
        public static AppliedSalesReturn from(com.nbh.erp.salesreturn.entity.CreditAllocation allocation) {
            var credit = allocation.getCreditNote();
            return new AppliedSalesReturn(credit.getSalesReturn().getReturnNumber(), credit.getCreditNoteNumber(), allocation.getAmount(),
                    credit.getSalesReturn().getTotalAmount(), credit.getSalesReturn().getItems().stream()
                    .map(com.nbh.erp.salesreturn.dto.SalesReturnDto.SalesReturnItemDto::from).toList());
        }
    }
    @Builder.Default
    private List<AppliedSalesReturn> appliedSalesReturns = List.of();
    public record PaymentEntry(Long id, String paymentNumber, LocalDate paymentDate, String paymentMethod,
                               String referenceNumber, BigDecimal amount, Long sourceInvoiceId,
                               String sourceInvoiceNumber, BigDecimal collectedAmount, String notes) {
        public static PaymentEntry from(com.nbh.erp.payment.entity.Payment p) {
            return new PaymentEntry(
                    p.getId(),
                    p.getPaymentNumber(),
                    p.getPaymentDate(),
                    p.getPaymentMethod(),
                    p.getReferenceNumber(),
                    p.getAmount(),
                    p.getSourceInvoice() != null ? p.getSourceInvoice().getId() : null,
                    p.getSourceInvoice() != null ? p.getSourceInvoice().getInvoiceNumber() : null,
                    p.getCollectedAmount(),
                    p.getNotes()
            );
        }
    }
    public record SettledOutstandingEntry(Long id, String paymentNumber, LocalDate paymentDate, String paymentMethod,
                                          Long invoiceId, String invoiceNumber, BigDecimal invoiceTotal,
                                          BigDecimal amount, BigDecimal collectedAmount) {
        public static SettledOutstandingEntry from(com.nbh.erp.payment.entity.Payment p) {
            return new SettledOutstandingEntry(
                    p.getId(),
                    p.getPaymentNumber(),
                    p.getPaymentDate(),
                    p.getPaymentMethod(),
                    p.getInvoice() != null ? p.getInvoice().getId() : null,
                    p.getInvoice() != null ? p.getInvoice().getInvoiceNumber() : null,
                    p.getInvoice() != null ? p.getInvoice().getNetTotal() : null,
                    p.getAmount(),
                    p.getCollectedAmount()
            );
        }
    }
    @Builder.Default
    private List<PaymentEntry> invoicePayments = List.of();
    @Builder.Default
    private List<SettledOutstandingEntry> settledOutstandingPayments = List.of();
    public record CarriedBalanceEntry(Long id, String entryType, Long sourceInvoiceId, Long sourcePaymentId,
                                      String documentNumber, LocalDate documentDate,
                                      String sourceInvoiceNumber, LocalDate sourceInvoiceDate,
                                      BigDecimal amount, BigDecimal currentRemaining, String status) {}
    @Builder.Default
    private List<CarriedBalanceEntry> carriedOutstandings = List.of();
    @Builder.Default
    private List<CarriedBalanceEntry> carriedAdvances = List.of();
    private Long carriedToInvoiceId;
    private String carriedToInvoiceNumber;
    private BigDecimal overallDiscountAmount;
    private Boolean canResume;
    private Boolean originalCopy;
    private String cancellationReason;
    private Long customerId;
    private String customerCode;
    private String customerName;
    private Long customerDeliveryRouteId;
    private String customerDeliveryRouteName;
    private String customerDeliveryRouteCode;
    private String customerAddress;
    private String customerPhone;
    private Long warehouseId;
    private String warehouseCode;
    private String warehouseName;
    private Long salesmanId;
    private String salesmanName;
    private String status;
    private String paymentType;
    private String paymentStatus;
    private String paymentMethod;
    private BigDecimal returnedAmount;
    private BigDecimal deferredReturnCreditAmount;
    private String deliveryStatus;
    private String deliveryTripStatus;
    private String deliveryType;
    private Long deliveryId;
    private String deliveryNumber;
    private String deliveryRouteName;
    private String vehicleNumber;
    private String driverName;
    private String assistantStaffName;
    private LocalDate deliveryDate;
    private String deliveryNotes;
    private BigDecimal subtotal;
    private BigDecimal discountAmount;
    private BigDecimal taxRate;
    private BigDecimal taxAmount;
    private BigDecimal netTotal;
    private BigDecimal cashDiscountAmount;
    private BigDecimal paidAmount;
    private BigDecimal balanceAmount;
    private BigDecimal customerOutstandingBalance;
    private BigDecimal previousOutstandingBalance;
    private BigDecimal customerAdvanceBalance;
    private BigDecimal previousAdvanceBalance;
    private BigDecimal advanceAppliedAmount;
    private BigDecimal pendingReturnCredit;
    private BigDecimal totalAmountToPay;
    @Builder.Default
    private BigDecimal overpaidAmount = BigDecimal.ZERO;
    private LocalDate invoiceDate;
    private String notes;
    private String posRemarks;
    private List<InvoiceItemDto> items;
    private String createdBy;
    private String createdByName;
    private String createdByEmployeeCode;
    private LocalDateTime createdAt;
    private LocalDateTime heldSavedAt;

    public static InvoiceDto from(Invoice inv) {
        Long delId = inv.getDelivery() != null ? inv.getDelivery().getId() : null;
        String delNumber = inv.getDelivery() != null ? inv.getDelivery().getDeliveryNumber() : null;
        String delRouteName = inv.getDelivery() != null && inv.getDelivery().getRoute() != null ? inv.getDelivery().getRoute().getRouteName() : (inv.getCustomer() != null && inv.getCustomer().getDeliveryRoute() != null ? inv.getCustomer().getDeliveryRoute().getRouteName() : null);
        String vehNum = inv.getDelivery() != null ? inv.getDelivery().getVehicleNumber() : null;
        String driver = inv.getDelivery() != null && inv.getDelivery().getDriver() != null
                ? (inv.getDelivery().getDriver().getFullName() != null ? inv.getDelivery().getDriver().getFullName() : inv.getDelivery().getDriver().getUsername()) : null;
        String assistant = inv.getDelivery() != null && inv.getDelivery().getAssistantStaff() != null
                ? (inv.getDelivery().getAssistantStaff().getFullName() != null ? inv.getDelivery().getAssistantStaff().getFullName() : inv.getDelivery().getAssistantStaff().getUsername()) : null;

        return InvoiceDto.builder()
                .warehousePacking(inv.getWarehousePacking().entrySet().stream().collect(Collectors.toMap(java.util.Map.Entry::getKey,e->e.getValue().toDto())))
                .packing(new InvoicePacking(inv.getPackingBoxes(),inv.getPackingBags(),inv.getPackingPBags(),inv.getPackingOthers(),inv.getPackingOthersText()))
                .id(inv.getId())
                .publicId(inv.getPublicId())
                .recordVersion(inv.getRecordVersion())
                .invoiceNumber(inv.getInvoiceNumber())
                .heldNumber(inv.getHeldNumber())
                .mergedInvoiceId(inv.getMergedInvoiceId())
                .carriedToInvoiceId(inv.getCarriedToInvoiceId())
                .assignedStaff(inv.getAssignedStaff()).reviewedBy(inv.getReviewedBy()).reviewedAt(inv.getReviewedAt())
                .customerId(inv.getCustomer().getId())
                .customerCode(inv.getCustomer().getCustomerCode())
                .customerName(inv.getCustomer().getName())
                .customerDeliveryRouteId(inv.getCustomer().getDeliveryRoute()!=null?inv.getCustomer().getDeliveryRoute().getId():null)
                .customerDeliveryRouteName(inv.getCustomer().getDeliveryRoute()!=null?inv.getCustomer().getDeliveryRoute().getRouteName():null)
                .customerDeliveryRouteCode(inv.getCustomer().getDeliveryRoute()!=null?inv.getCustomer().getDeliveryRoute().getRouteCode():null)
                .customerAddress(inv.getCustomer().getAddress())
                .customerPhone(inv.getCustomer().getPhone())
                .warehouseId(inv.getWarehouse().getId())
                .warehouseCode(inv.getWarehouse().getCode())
                .warehouseName(inv.getWarehouse().getName())
                .salesmanId(inv.getSalesman() != null ? inv.getSalesman().getId() : null)
                .salesmanName(inv.getSalesman() != null ? (inv.getSalesman().getFullName() != null ? inv.getSalesman().getFullName() : inv.getSalesman().getUsername()) : null)
                .status(inv.getStatus())
                .cancellationReason(inv.getCancellationReason())
                .paymentType(inv.getPaymentType())
                .paymentStatus(inv.getBalanceAmount().signum()==0?"PAID":inv.getPaidAmount().signum()>0?"PARTIAL":"PENDING")
                .paymentMethod(inv.getPaymentMethod())
                .returnedAmount(inv.getReturnedAmount())
                .deferredReturnCreditAmount(inv.getDeferredReturnCreditAmount())
                .deliveryStatus(inv.getDeliveryStatus() != null ? inv.getDeliveryStatus() : "PENDING")
                .deliveryTripStatus(inv.getDelivery()!=null?inv.getDelivery().getStatus():null)
                .deliveryType(inv.getDelivery()!=null?inv.getDelivery().getDeliveryType():null)
                .deliveryId(delId)
                .deliveryNumber(delNumber)
                .deliveryRouteName(delRouteName)
                .vehicleNumber(vehNum)
                .driverName(driver)
                .assistantStaffName(assistant)
                .deliveryDate(inv.getDeliveryDate())
                .deliveryNotes(inv.getDeliveryNotes())
                .subtotal(inv.getSubtotal())
                .discountAmount(inv.getDiscountAmount())
                .taxRate(inv.getTaxRate())
                .taxAmount(inv.getTaxAmount())
                .netTotal(inv.getNetTotal())
                .cashDiscountAmount(inv.getCashDiscountAmount())
                .paidAmount(inv.getPaidAmount())
                .balanceAmount(inv.getBalanceAmount())
                .invoiceDate(inv.getInvoiceDate())
                .notes(inv.getNotes()).posRemarks(inv.getNotes())
                .createdBy(inv.getCreatedBy())
                .createdAt(inv.getCreatedAt())
                .heldSavedAt(inv.getOriginalHeldCapturedAt())
                .items(inv.getItems() != null
                        ? inv.getItems().stream().map(InvoiceItemDto::from).collect(Collectors.toList())
                        : List.of())
                .build();
    }

    public static InvoiceDto fromSummary(Invoice inv) {
        if (inv == null) return null;
        return InvoiceDto.builder()
                .packing(new InvoicePacking(inv.getPackingBoxes(),inv.getPackingBags(),inv.getPackingPBags(),inv.getPackingOthers(),inv.getPackingOthersText()))
                .id(inv.getId())
                .publicId(inv.getPublicId())
                .recordVersion(inv.getRecordVersion())
                .invoiceNumber(inv.getInvoiceNumber())
                .heldNumber(inv.getHeldNumber())
                .mergedInvoiceId(inv.getMergedInvoiceId())
                .carriedToInvoiceId(inv.getCarriedToInvoiceId())
                .assignedStaff(inv.getAssignedStaff()).reviewedBy(inv.getReviewedBy()).reviewedAt(inv.getReviewedAt())
                .customerId(inv.getCustomer() != null ? inv.getCustomer().getId() : null)
                .customerCode(inv.getCustomer() != null ? inv.getCustomer().getCustomerCode() : null)
                .customerName(inv.getCustomer() != null ? inv.getCustomer().getName() : null)
                .customerDeliveryRouteId(inv.getCustomer()!=null && inv.getCustomer().getDeliveryRoute()!=null?inv.getCustomer().getDeliveryRoute().getId():null)
                .customerDeliveryRouteName(inv.getCustomer()!=null && inv.getCustomer().getDeliveryRoute()!=null?inv.getCustomer().getDeliveryRoute().getRouteName():null)
                .customerDeliveryRouteCode(inv.getCustomer()!=null && inv.getCustomer().getDeliveryRoute()!=null?inv.getCustomer().getDeliveryRoute().getRouteCode():null)
                .customerAddress(inv.getCustomer() != null ? inv.getCustomer().getAddress() : null)
                .customerPhone(inv.getCustomer() != null ? inv.getCustomer().getPhone() : null)
                .warehouseId(inv.getWarehouse() != null ? inv.getWarehouse().getId() : null)
                .warehouseCode(inv.getWarehouse() != null ? inv.getWarehouse().getCode() : null)
                .warehouseName(inv.getWarehouse() != null ? inv.getWarehouse().getName() : null)
                .salesmanId(inv.getSalesRep() != null && org.hibernate.Hibernate.isInitialized(inv.getSalesRep()) ? inv.getSalesRep().getId() : null)
                .salesmanName(inv.getSalesRep() != null && org.hibernate.Hibernate.isInitialized(inv.getSalesRep())
                        ? (inv.getSalesRep().getFullName() != null ? inv.getSalesRep().getFullName() : inv.getSalesRep().getUsername()) : null)
                .status(inv.getStatus())
                .paymentType(inv.getPaymentType())
                .paymentStatus(inv.getBalanceAmount().signum()==0?"PAID":inv.getPaidAmount().signum()>0?"PARTIAL":"PENDING")
                .paymentMethod(inv.getPaymentMethod())
                .returnedAmount(inv.getReturnedAmount())
                .deferredReturnCreditAmount(inv.getDeferredReturnCreditAmount())
                .deliveryStatus(inv.getDeliveryStatus() != null ? inv.getDeliveryStatus() : "PENDING")
                .deliveryTripStatus(inv.getDelivery()!=null?inv.getDelivery().getStatus():null)
                .deliveryType(inv.getDelivery()!=null?inv.getDelivery().getDeliveryType():null)
                .deliveryDate(inv.getDeliveryDate())
                .deliveryNotes(inv.getDeliveryNotes())
                .subtotal(inv.getSubtotal())
                .discountAmount(inv.getDiscountAmount())
                .taxRate(inv.getTaxRate())
                .taxAmount(inv.getTaxAmount())
                .netTotal(inv.getNetTotal())
                .cashDiscountAmount(inv.getCashDiscountAmount())
                .paidAmount(inv.getPaidAmount())
                .balanceAmount(inv.getBalanceAmount())
                .invoiceDate(inv.getInvoiceDate())
                .notes(inv.getNotes()).posRemarks(inv.getNotes())
                .createdBy(inv.getCreatedBy())
                .createdAt(inv.getCreatedAt())
                .heldSavedAt(inv.getOriginalHeldCapturedAt())
                .items(List.of())
                .build();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class InvoiceItemDto {
        private Long id;
        private Long productId;
        private Long warehouseId;
        private String warehouseName;
        private String warehouseCode;
        private String productSku;
        private String productBarcode;
        private String productName;
        private String unitOfMeasure;
        private BigDecimal quantity;
        private BigDecimal unitPrice;
        private BigDecimal costPrice;
        private BigDecimal discountRate;
        private BigDecimal discountAmount;
        private BigDecimal totalPrice;

        public static InvoiceItemDto from(InvoiceItem item) {
            return InvoiceItemDto.builder()
                    .id(item.getId())
                    .productId(item.getProduct().getId())
                    .warehouseId(item.fulfillmentWarehouse().getId())
                    .warehouseName(item.fulfillmentWarehouse().getName())
                    .warehouseCode(item.fulfillmentWarehouse().getCode())
                    .productSku(item.getProduct().getSku())
                    .productBarcode(item.getProduct().getBarcode())
                    .productName(item.getProduct().getName())
                    .unitOfMeasure(item.getProduct().getUnitOfMeasure())
                    .quantity(item.getQuantity())
                    .unitPrice(item.getUnitPrice())
                    .costPrice(item.getCostPrice())
                    .discountRate(item.getDiscountRate())
                    .discountAmount(item.getDiscountAmount())
                    .totalPrice(item.getTotalPrice())
                    .build();
        }
    }
}
