package com.nbh.erp.customerrange.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SaveCustomerRangeSetRequest {

    @Size(max = 120, message = "Range name must be 120 characters or fewer")
    private String name;

    private Boolean draft;

    @Valid
    private List<RangeTierInput> tiers;

    public boolean isDraftRequested() {
        return Boolean.TRUE.equals(draft);
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RangeTierInput {

        @DecimalMin(value = "0.01", message = "Range threshold must be greater than LKR 0.00")
        private BigDecimal minSpend;

        @Size(max = 255, message = "Description must be 255 characters or fewer")
        private String description;
    }
}
