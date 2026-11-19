package com.nbh.erp.role.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.Set;

@Entity
@jakarta.persistence.EntityListeners(com.nbh.erp.realtime.RealtimeEntityListener.class)
@Table(name = "roles")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Role {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 50)
    private String name;

    @Column(name = "role_code", length = 30)
    private String roleCode;

    public String getRoleCode() {
        if (roleCode != null && !roleCode.isBlank()) {
            return roleCode.trim();
        }
        return id != null ? String.format("ROL-%03d", id) : null;
    }

    @Column(length = 255)
    private String description;

    @Column(length = 20)
    @Builder.Default
    private String status = "ACTIVE";

    @Column(name = "status_reason", length = 1000)
    private String statusReason;

    @ManyToMany(fetch = FetchType.EAGER)
    @JoinTable(
            name = "role_permissions",
            joinColumns = @JoinColumn(name = "role_id"),
            inverseJoinColumns = @JoinColumn(name = "permission_id")
    )
    @Builder.Default
    private Set<Permission> permissions = new HashSet<>();

    @Column(name = "created_at")
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();
}
