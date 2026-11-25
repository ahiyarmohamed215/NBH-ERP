package com.nbh.erp.auth.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ForgotPasswordRequest {

    @NotBlank(message = "Username or registered email is required")
    private String usernameOrEmail;

    @jakarta.validation.constraints.Size(max = 200)
    private String reason;
}
