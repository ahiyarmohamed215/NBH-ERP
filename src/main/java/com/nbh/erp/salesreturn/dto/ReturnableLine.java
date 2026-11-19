package com.nbh.erp.salesreturn.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record ReturnableLine(Long invoiceId, String invoiceNumber, LocalDate invoiceDate,
        Long invoiceItemId, Long productId, String productSku, String productName, String warehouseName,
        BigDecimal soldQuantity, BigDecimal returnedQuantity, BigDecimal availableQuantity,
        BigDecimal unitPrice, BigDecimal posDiscountRate, BigDecimal posDiscountAmount,
        BigDecimal invoiceDiscountRate, BigDecimal cashDiscountRate, BigDecimal taxRate, BigDecimal netUnitAmount) {}
