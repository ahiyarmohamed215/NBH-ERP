package com.nbh.erp.delivery.entity;

import com.nbh.erp.common.entity.BaseEntity;
import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "delivery_invoice_outcomes", uniqueConstraints = @UniqueConstraint(columnNames = {"delivery_id", "invoice_id"}))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
@Builder
public class DeliveryInvoiceOutcome extends BaseEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "delivery_id", nullable = false)
    private Long deliveryId;

    @Column(name = "invoice_id", nullable = false)
    private Long invoiceId;

    @Setter
    @Column(nullable = false, length = 20)
    private String outcome;

    @Setter
    @Column(name = "not_delivered_reason", length = 1000)
    private String notDeliveredReason;
}
