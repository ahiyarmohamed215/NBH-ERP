package com.nbh.erp.customerrange.dto;

import com.nbh.erp.customerrange.entity.CustomerRangeSet;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CustomerRangeSetDto {

    private Long id;
    private String setCode;
    private String name;
    private Boolean isActive;
    private Boolean draft;
    private String status;
    private String statusReason;
    private int tierCount;
    private BigDecimal lowestThreshold;
    private BigDecimal highestThreshold;
    private long activeCustomerCount;
    private List<CustomerRangeConfigDto> tiers;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private String createdBy;

    public static CustomerRangeSetDto from(
            CustomerRangeSet set,
            List<CustomerRangeConfigDto> tiers,
            long activeCustomerCount) {
        List<CustomerRangeConfigDto> safeTiers = tiers != null ? tiers : List.of();
        BigDecimal lowest = safeTiers.stream()
                .map(CustomerRangeConfigDto::getMinSpend)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
        BigDecimal highest = safeTiers.stream()
                .map(CustomerRangeConfigDto::getMinSpend)
                .filter(Objects::nonNull)
                .reduce((first, second) -> second)
                .orElse(null);
        boolean isDraft = Boolean.TRUE.equals(set.getDraft());
        boolean active = !isDraft && Boolean.TRUE.equals(set.getIsActive());
        String status = isDraft ? "DRAFT" : (active ? "ACTIVE" : "INACTIVE");
        return CustomerRangeSetDto.builder()
                .id(set.getId())
                .setCode(set.getSetCode())
                .name(set.getName())
                .isActive(active)
                .draft(isDraft)
                .status(status)
                .statusReason(set.getStatusReason())
                .tierCount(safeTiers.size())
                .lowestThreshold(lowest)
                .highestThreshold(highest)
                .activeCustomerCount(activeCustomerCount)
                .tiers(safeTiers)
                .createdAt(set.getCreatedAt())
                .updatedAt(set.getUpdatedAt())
                .createdBy(set.getCreatedBy())
                .build();
    }
}
