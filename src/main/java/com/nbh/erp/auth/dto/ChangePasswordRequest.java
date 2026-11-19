package com.nbh.erp.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class ChangePasswordRequest {
    @NotBlank(message = "Enter your current password")
    private String currentPassword;
    @NotBlank(message = "New password is required")
    @Size(min = 8, max = 100, message = "Password must be between 8 and 100 characters")
    private String newPassword;
    @NotBlank(message = "Please confirm your password")
    @Size(max = 100, message = "Password cannot exceed 100 characters")
    private String confirmPassword;
}
