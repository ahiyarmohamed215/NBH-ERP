package com.nbh.erp.common.exception;

import java.math.BigDecimal;

public class InsufficientStockException extends BusinessException {
    private final Long productId;
    private final Long warehouseId;
    private final BigDecimal availableQuantity;
    private final BigDecimal requestedQuantity;

    public InsufficientStockException(Long productId, Long warehouseId, BigDecimal available, BigDecimal requested) {
        this(String.format("Insufficient stock for product ID %d in warehouse ID %d. Available: %s, Requested: %s",
                productId, warehouseId, formatQty(available), formatQty(requested)),
                productId, warehouseId, available, requested);
    }

    public InsufficientStockException(String message) {
        this(message, null, null, null, null);
    }

    public InsufficientStockException(
            String message,
            Long productId,
            Long warehouseId,
            BigDecimal availableQuantity,
            BigDecimal requestedQuantity
    ) {
        super(message);
        this.productId = productId;
        this.warehouseId = warehouseId;
        this.availableQuantity = availableQuantity;
        this.requestedQuantity = requestedQuantity;
    }

    public Long getProductId() {
        return productId;
    }

    public Long getWarehouseId() {
        return warehouseId;
    }

    public BigDecimal getAvailableQuantity() {
        return availableQuantity;
    }

    public BigDecimal getRequestedQuantity() {
        return requestedQuantity;
    }

    public static String formatQty(BigDecimal value) {
        if (value == null || value.signum() == 0) {
            return "0";
        }
        return value.stripTrailingZeros().toPlainString();
    }
}
