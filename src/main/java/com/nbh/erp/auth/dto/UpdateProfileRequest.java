package com.nbh.erp.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UpdateProfileRequest {

    @jakarta.validation.constraints.Size(min = 3, max = 50, message = "Username must be between 3 and 50 characters")
    @jakarta.validation.constraints.Pattern(regexp = "^[a-zA-Z0-9._-]+$",
            message = "Username can only contain letters, numbers, dots, hyphens, and underscores")
    private String username;

    @NotBlank(message = "Full name is required")
    @jakarta.validation.constraints.Size(min = 2, max = 100, message = "Full name must be between 2 and 100 characters")
    @jakarta.validation.constraints.Pattern(regexp = com.nbh.erp.common.validation.SignupFieldValidator.FULL_NAME_PATTERN,
            message = "Full name can only contain letters, spaces, hyphens, apostrophes, and dots")
    private String fullName;

    @NotBlank(message = "Email is required")
    @Email(message = "Email must be valid")
    @jakarta.validation.constraints.Size(max = 100, message = "Email cannot exceed 100 characters")
    @jakarta.validation.constraints.Pattern(regexp = com.nbh.erp.common.validation.SignupFieldValidator.EMAIL_PATTERN,
            message = "Enter a valid email address")
    private String email;

    @com.nbh.erp.common.validation.ValidPhone(message = "Enter a valid contact number")
    private String phone;
    private String currentPassword;
    private String newPassword;

    public UpdateProfileRequest(String fullName, String email, String phone, String currentPassword, String newPassword) {
        this.fullName = fullName;
        this.email = email;
        this.phone = phone;
        this.currentPassword = currentPassword;
        this.newPassword = newPassword;
    }
}
