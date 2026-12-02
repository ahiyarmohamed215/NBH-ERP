package com.nbh.erp.customerrange.entity;

import com.nbh.erp.common.entity.RecyclableEntity;
import jakarta.persistence.*;
import lombok.*;

import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "customer_range_sets")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CustomerRangeSet extends RecyclableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "set_code", nullable = false, unique = true, length = 30)
    private String setCode;

    @Column(name = "name", length = 120)
    private String name;

    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private Boolean isActive = false;

    @Column(nullable = false)
    @Builder.Default
    private Boolean draft = false;

    @Column(name = "status_reason", length = 1000)
    private String statusReason;

    @OneToMany(mappedBy = "rangeSet")
    @OrderBy("displayOrder ASC, minSpend ASC")
    @Builder.Default
    private List<CustomerRangeConfig> tiers = new ArrayList<>();
}
