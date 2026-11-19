package com.nbh.erp.auth.dto;

import com.nbh.erp.common.validation.ValidPhone;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
public class SignupRequest {

    @NotBlank(message = "Username is required")
    @Size(min = 3, max = 50, message = "Username must be between 3 and 50 characters")
    @Pattern(regexp = "^[a-zA-Z0-9._-]+$", message = "Username can only contain letters, numbers, dots, hyphens, and underscores")
    private String username;

    @NotBlank(message = "Password is required")
    @Size(min = 8, max = 100, message = "Password must be at least 8 characters long")
    private String password;

    private String confirmPassword;

    @NotBlank(message = "Email is required")
    @Email(message = "Email must be a valid email address")
    @Pattern(regexp = com.nbh.erp.common.validation.SignupFieldValidator.EMAIL_PATTERN, message = "Enter a valid email address")
    @Size(max = 100, message = "Email cannot exceed 100 characters")
    private String email;

    @NotBlank(message = "Full name is required")
    @Size(min = 2, max = 100, message = "Full name must be between 2 and 100 characters")
    @Pattern(regexp = com.nbh.erp.common.validation.SignupFieldValidator.FULL_NAME_PATTERN, message = "Full name can only contain letters, spaces, hyphens, apostrophes, and dots")
    private String fullName;

    @NotBlank(message = "Phone number is required")
    @ValidPhone(message = "Enter a valid contact number (e.g. +94 77 123 4567)")
    private String phone;

    public SignupRequest(String username, String password, String email, String fullName, String phone) {
        this.username = username;
        this.password = password;
        this.email = email;
        this.fullName = fullName;
        this.phone = phone;
    }

    public SignupRequest(String username, String password, String confirmPassword, String email, String fullName, String phone) {
        this.username = username;
        this.password = password;
        this.confirmPassword = confirmPassword;
        this.email = email;
        this.fullName = fullName;
        this.phone = phone;
    }
}
