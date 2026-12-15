package com.nbh.erp.payment.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreatePaymentRequest {

    private Long invoiceId;
    private String invoiceNumber;
    private Long customerId;
    private String customerName;

    @jakarta.validation.constraints.DecimalMin(value = "0.00", message = "Payment amount cannot be negative")
    @jakarta.validation.constraints.Digits(integer=13, fraction=2)
    private BigDecimal amount;

    private String paymentMethod; // CASH, CARD, BANK_TRANSFER, CHEQUE, ONLINE
    private String paymentType;   // INVOICE_PAYMENT, ADVANCE
    private String status;        // DRAFT, COMPLETED, etc.
    private String referenceNumber;
    private LocalDate paymentDate;
    private String notes;
}
