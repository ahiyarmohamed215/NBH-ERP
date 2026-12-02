package com.nbh.erp.customerrange.dto;

import jakarta.validation.constraints.DecimalMin;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateCustomerRangeConfigRequest {

    private String name;

    private String rangeCode;

    @DecimalMin(value = "0.0", message = "Monthly purchase threshold must be non-negative")
    private BigDecimal minSpend;

    private Integer displayOrder;

    private Boolean draft;

    private String description;

    public boolean isDraftRequested() {
        return Boolean.TRUE.equals(draft);
    }
}
