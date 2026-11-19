package com.nbh.erp.salesreturn.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateSalesReturnRequest {

    private String reason;
    private LocalDate returnDate;
    private List<@Valid LineRequest> lines;
    private List<@Valid LineRequest> items;

    public List<LineRequest> getEffectiveLines() {
        if (lines != null && !lines.isEmpty()) return lines;
        return items != null ? items : List.of();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class LineRequest {
        private Long invoiceItemId;

        private Long productId;

        @NotNull(message = "Quantity is required")
        @DecimalMin(value = "0.001", message = "Quantity must be greater than zero")
        @Digits(integer = 12, fraction = 3)
        private BigDecimal quantity;

        @NotNull(message = "Condition type is required")
        @Pattern(regexp = "RESTOCKABLE|GOOD_RETURN|DAMAGED|REJECTED", message = "Invalid condition type")
        private String conditionType;

        @Size(max = 200)
        private String reason;
    }
}
