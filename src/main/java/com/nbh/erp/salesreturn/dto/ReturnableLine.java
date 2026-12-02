package com.nbh.erp.salesreturn.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record ReturnableLine(Long invoiceId, String invoiceNumber, LocalDate invoiceDate,
        Long invoiceItemId, Long productId, String productSku, String productName, String warehouseName,
        BigDecimal soldQuantity, BigDecimal returnedQuantity, BigDecimal availableQuantity,
        BigDecimal unitPrice, BigDecimal posDiscountRate, BigDecimal posDiscountAmount,
        BigDecimal invoiceDiscountRate, BigDecimal cashDiscountRate, BigDecimal taxRate, BigDecimal netUnitAmount,
        String deliveryStatus, String deliveryType) {

    public ReturnableLine(Long invoiceId, String invoiceNumber, LocalDate invoiceDate,
            Long invoiceItemId, Long productId, String productSku, String productName, String warehouseName,
            BigDecimal soldQuantity, BigDecimal returnedQuantity, BigDecimal availableQuantity,
            BigDecimal unitPrice, BigDecimal posDiscountRate, BigDecimal posDiscountAmount,
            BigDecimal invoiceDiscountRate, BigDecimal cashDiscountRate, BigDecimal taxRate, BigDecimal netUnitAmount) {
        this(invoiceId, invoiceNumber, invoiceDate, invoiceItemId, productId, productSku, productName, warehouseName,
                soldQuantity, returnedQuantity, availableQuantity, unitPrice, posDiscountRate, posDiscountAmount,
                invoiceDiscountRate, cashDiscountRate, taxRate, netUnitAmount, null, null);
    }
}
