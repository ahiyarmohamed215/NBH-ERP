package com.nbh.erp.user.dto;

import com.nbh.erp.user.entity.User;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserDto {
    private Long id;
    private String username;
    private String email;
    private String fullName;
    private String phone;
    private String employeeType;
    private String status;
    private String employeeCode;
    private java.math.BigDecimal commissionRate;
    private Boolean isActive;
    private String approvalStatus;
    private Boolean passwordResetRequested;
    private String passwordResetNotes;
    private String passwordResetAdditionalNote;
    private LocalDateTime passwordResetRequestedAt;
    private String resetStatus;
    private boolean temporaryPasswordAvailable;
    private Long resetHistoryId;
    private String statusReason;
    private String rejectionReason;
    private List<String> roles;
    private List<String> permissions;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static UserDto from(User user) {
        List<com.nbh.erp.role.entity.Role> activeRoles = user.getRoles() != null
                ? user.getRoles().stream()
                        .filter(r -> r != null && (r.getStatus() == null || !"INACTIVE".equalsIgnoreCase(r.getStatus())))
                        .collect(Collectors.toList())
                : java.util.Collections.emptyList();

        List<String> perms = activeRoles.stream()
                .filter(r -> r.getPermissions() != null)
                .flatMap(r -> r.getPermissions().stream())
                .map(p -> p.getName())
                .distinct()
                .collect(Collectors.toList());

        List<String> roleNames = activeRoles.stream()
                .map(com.nbh.erp.role.entity.Role::getName)
                .collect(Collectors.toList());

        String resetStatus = "PENDING";
        if (!Boolean.TRUE.equals(user.getPasswordResetRequested())) {
            String notes = user.getPasswordResetNotes() != null ? user.getPasswordResetNotes().toLowerCase() : "";
            if (notes.contains("cancelled") || notes.contains("canceled")) {
                resetStatus = "CANCELLED";
            } else if (notes.contains("changed") || notes.contains("reset") || user.isMustChangePassword()) {
                resetStatus = "CHANGED";
            } else {
                resetStatus = "CHANGED";
            }
        }

        return UserDto.builder()
                .id(user.getId())
                .username(user.getUsername())
                .email(user.getEmail())
                .fullName(user.getFullName())
                .phone(user.getPhone())
                .employeeType(user.getEmployeeType())
                .status("DRAFT".equals(user.getApprovalStatus()) ? "DRAFT" : Boolean.TRUE.equals(user.getIsActive()) ? "ACTIVE" : "INACTIVE")
                .employeeCode(user.getEmployeeCode())
                .commissionRate(user.getCommissionRate())
                .isActive(user.getIsActive())
                .approvalStatus(user.getApprovalStatus())
                .passwordResetRequested(user.getPasswordResetRequested())
                .passwordResetNotes(user.getPasswordResetNotes())
                .passwordResetAdditionalNote(user.getPasswordResetAdditionalNote())
                .passwordResetRequestedAt(user.getPasswordResetRequestedAt())
                .resetStatus(resetStatus)
                .temporaryPasswordAvailable("CHANGED".equals(resetStatus) && user.getResetTemporaryPasswordCiphertext()!=null)
                .statusReason(user.getStatusReason())
                .rejectionReason(user.getRejectionReason())
                .roles(roleNames)
                .permissions(perms)
                .createdAt(user.getCreatedAt())
                .updatedAt(user.getUpdatedAt())
                .build();
    }
}
