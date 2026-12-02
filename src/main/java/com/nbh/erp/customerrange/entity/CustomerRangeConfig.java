package com.nbh.erp.customerrange.entity;

import com.nbh.erp.common.entity.RecyclableEntity;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;

@Entity
@Table(
        name = "customer_range_configs",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_crc_set_code", columnNames = {"range_set_id", "range_code"}),
                @UniqueConstraint(name = "uk_crc_set_spend", columnNames = {"range_set_id", "min_spend"})
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CustomerRangeConfig extends RecyclableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "range_set_id")
    private CustomerRangeSet rangeSet;

    @Column(name = "range_code", nullable = false, length = 30)
    private String rangeCode; // e.g. RANGE_0, RANGE_1

    @Column(length = 100)
    private String name; // e.g. Range 0, Range 1, Range 2, VIP

    @Column(name = "min_spend", precision = 38, scale = 2)
    private BigDecimal minSpend; // e.g. 0.00, 50000.00, 150000.00

    @Column(name = "display_order", nullable = false)
    private Integer displayOrder;

    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private Boolean isActive = true;

    @Column(nullable = false)
    @Builder.Default
    private Boolean draft = false;

    @Column(length = 255)
    private String description;

    @Column(name = "status_reason", length = 1000)
    private String statusReason;
}
