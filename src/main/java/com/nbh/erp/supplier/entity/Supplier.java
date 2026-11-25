package com.nbh.erp.supplier.entity;

import com.nbh.erp.common.entity.BaseEntity;
import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "suppliers")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Supplier extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "supplier_code", nullable = false, unique = true, length = 20)
    private String supplierCode;

    @Column(length = 150)
    private String name;

    @Column(name = "contact_person", length = 100)
    private String contactPerson;

    @Column(length = 30)
    private String phone;

    @Column(length = 100)
    private String email;

    @Column(columnDefinition = "TEXT")
    private String address;

    @Column(columnDefinition = "TEXT")
    private String remarks;

    @Column(name = "supplier_status", length = 20)
    private String status;

    @Column(name = "status_reason", length = 1000)
    private String statusReason;

    private java.time.LocalDateTime deletedAt;
    private java.time.LocalDateTime purgedAt;
    @Column(length = 20)
    private String statusBeforeDelete;

    public boolean isDeleted() { return deletedAt != null; }

    public String getDisplayName() {
        String label = name != null ? name : supplierCode;
        return isDeleted() ? label + " (deleted from the system)" : name;
    }

    public String getStatus() { return status != null ? status : Boolean.TRUE.equals(isActive) ? "ACTIVE" : "INACTIVE"; }

    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private Boolean isActive = true;
}
