package com.nbh.erp.inventory.dto;

import jakarta.validation.constraints.*;
import lombok.Data;
import java.util.List;

@Data
public class AllocationStatusRequest {
    @NotEmpty @Size(max = 500)
    private List<@NotNull @Positive Long> ids;
    @NotBlank @Pattern(regexp = "DRAFT|ACTIVE|INACTIVE")
    private String status;
    @NotBlank @Size(max = 1000)
    private String statusReason;
}
