package com.nbh.erp.user.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UserStatusRequest(
    @NotBlank(message = "Status is required")
    @Pattern(regexp = "ACTIVE|INACTIVE", message = "Status must be ACTIVE or INACTIVE")
    String status,

    @NotBlank(message = "Status change reason is required")
    @Size(max = 1000, message = "Status change reason must be 1000 characters or fewer")
    String reason
) {}
