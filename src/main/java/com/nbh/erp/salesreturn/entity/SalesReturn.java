package com.nbh.erp.salesreturn.entity;

import com.nbh.erp.common.entity.BaseEntity;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.warehouse.entity.Warehouse;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "sales_returns")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SalesReturn extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "return_number", nullable = false, unique = true, length = 50)
    private String returnNumber;

    @Column(name="batch_reference",length=36)
    private String batchReference;
    @Column(name="submission_reference",length=36)
    private String submissionReference;
    @Column(name="delivery_id") private Long deliveryId;
    @Column(name="carry_forward_credit", nullable=false) @Builder.Default
    private boolean carryForwardCredit = false;
    @Column(name="retained_payment_credit", nullable=false) @Builder.Default
    private BigDecimal retainedPaymentCredit = BigDecimal.ZERO;
    @ManyToOne(fetch=FetchType.LAZY) @JoinColumn(name="rejected_delivery_id")
    private com.nbh.erp.delivery.entity.Delivery rejectedDelivery;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "invoice_id")
    private Invoice invoice;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "warehouse_id")
    private Warehouse warehouse;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id", nullable = false)
    private Customer customer;

    @Column(nullable = false, length = 30)
    @Builder.Default
    private String status = "GOOD_RETURN"; // DRAFT, GOOD_RETURN, APPROVED, DAMAGED, REJECTED, CANCELLED, DEDUCTED_FROM_INVOICE; credit application is derived from allocations

    @Column(name = "return_type", nullable = false, length = 30)
    @Builder.Default
    private String returnType = "REFUND"; // REFUND, CREDIT_NOTE, RESTOCK

    @Column(name = "total_amount", nullable = false)
    @Builder.Default
    private BigDecimal totalAmount = BigDecimal.ZERO;

    @Column(nullable = false)
    @Builder.Default
    private BigDecimal refundAmount = BigDecimal.ZERO;

    @Column(name = "return_date", nullable = false)
    private LocalDate returnDate;

    @Column(columnDefinition = "TEXT")
    private String reason;

    @OneToMany(mappedBy = "salesReturn", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<SalesReturnItem> items = new ArrayList<>();
}
