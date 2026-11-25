package com.nbh.erp.user.entity;

import com.nbh.erp.common.entity.BaseEntity;
import com.nbh.erp.role.entity.Role;
import jakarta.persistence.*;
import lombok.*;

import java.util.HashSet;
import java.util.Set;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User extends com.nbh.erp.common.entity.RecyclableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(unique = true, length = 50)
    private String username;

    @Column(nullable = false)
    private String password;

    @Column(unique = true, length = 100)
    private String email;

    @Column(name = "full_name", length = 100)
    private String fullName;

    @Column(length = 30)
    private String phone;

    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private Boolean isActive = true;

    @Column(name = "employee_code", length = 30)
    private String employeeCode;

    // Legacy users without a stored code use the same stable ID-based code as new staff.
    public String getEmployeeCode() {
        return employeeCode != null && !employeeCode.isBlank() ? employeeCode.trim() : id != null ? String.format(java.util.Locale.ROOT, "EMP-%04d", id) : null;
    }

    @Column(name = "commission_rate", precision = 5, scale = 2)
    @Builder.Default
    private java.math.BigDecimal commissionRate = java.math.BigDecimal.ZERO;

    @Column(name = "approval_status", nullable = false, length = 20)
    @Builder.Default
    private String approvalStatus = "PENDING";

    @Column(name = "password_reset_requested")
    @Builder.Default
    private Boolean passwordResetRequested = false;

    @Column(name = "password_reset_notes", length = 255)
    private String passwordResetNotes;

    @Column(name = "password_reset_additional_note", length = 200)
    private String passwordResetAdditionalNote;

    @com.fasterxml.jackson.annotation.JsonIgnore
    @Column(name="reset_temporary_password_ciphertext",length=1024)
    private String resetTemporaryPasswordCiphertext;

    @Column(name = "password_reset_requested_at")
    private java.time.LocalDateTime passwordResetRequestedAt;

    public java.time.LocalDateTime getPasswordResetRequestedAt() {
        if (passwordResetRequestedAt != null) return passwordResetRequestedAt;
        String prefix = "Reset requested by user on ";
        if (passwordResetNotes != null && passwordResetNotes.startsWith(prefix)) {
            try { return java.time.LocalDateTime.parse(passwordResetNotes.substring(prefix.length()).split("\\n", 2)[0]); }
            catch (java.time.format.DateTimeParseException ignored) { }
        }
        return null;
    }

    @Column(name = "status_reason", length = 1000)
    private String statusReason;

    @Column(name = "rejection_reason", length = 1000)
    private String rejectionReason;

    @Column(name = "employee_type", length = 30)
    private String employeeType;

    @Column(name = "must_change_password", nullable = false)
    @Builder.Default
    private boolean mustChangePassword = false;

    @Column(nullable = false)
    @Builder.Default
    private long tokenVersion = 0;

    @ManyToMany(fetch = FetchType.EAGER)
    @JoinTable(
            name = "user_roles",
            joinColumns = @JoinColumn(name = "user_id"),
            inverseJoinColumns = @JoinColumn(name = "role_id")
    )
    @Builder.Default
    private Set<Role> roles = new HashSet<>();
}
