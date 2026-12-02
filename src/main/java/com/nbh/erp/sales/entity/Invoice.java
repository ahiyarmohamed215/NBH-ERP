package com.nbh.erp.sales.entity;

import com.nbh.erp.common.entity.BaseEntity;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.warehouse.entity.Warehouse;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "invoices", indexes = {
        @Index(name = "idx_inv_date", columnList = "invoice_date"),
        @Index(name = "idx_inv_status", columnList = "status")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Invoice extends BaseEntity implements com.nbh.erp.common.publicid.HasPublicId {

    @Column(name="stock_reserved",nullable=false)
    @Builder.Default
    private Boolean stockReserved=false;

    // Tracks stock issued at warehouse review or invoice completion, independently of reservations.
    @Column(name="stock_deducted",nullable=false)
    @Builder.Default
    private Boolean stockDeducted=false;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "public_id", unique = true, updatable = false, length = 32)
    private String publicId;

    @Override
    public String getPublicIdPrefix() {
        return "inv";
    }

    @PrePersist
    public void ensurePublicId() {
        if (this.publicId == null || this.publicId.isBlank()) {
            this.publicId = com.nbh.erp.common.publicid.PublicIdGenerator.create("inv");
        }
    }

    @Column(name = "invoice_number", unique = true, length = 50)
    private String invoiceNumber;

    @Column(name = "held_number", unique = true, length = 50)
    private String heldNumber;

    @Column(name="packing_boxes") @Builder.Default private Integer packingBoxes=0;
    @Column(name="packing_bags") @Builder.Default private Integer packingBags=0;
    @Column(name="packing_p_bags") @Builder.Default private Integer packingPBags=0;
    @Column(name="packing_others") @Builder.Default private Integer packingOthers=0;
    @Column(name="packing_others_text",length=1000) private String packingOthersText;
    @ElementCollection
    @CollectionTable(name="invoice_warehouse_packing",joinColumns=@JoinColumn(name="invoice_id"))
    @MapKeyColumn(name="warehouse_id")
    @Builder.Default private java.util.Map<Long,WarehousePacking> warehousePacking=new java.util.LinkedHashMap<>();
    private String assignedStaff;
    private String reviewedBy;
    private java.time.LocalDateTime reviewedAt;
    // First completed warehouse review fixes the range month, even after later edits/invoicing.
    private java.time.LocalDateTime firstReviewedAt;

    @Column(columnDefinition="LONGTEXT") private String originalHeldSnapshot;
    @Column(precision=19,scale=2) private BigDecimal originalHeldTotal;
    private java.time.LocalDateTime originalHeldCapturedAt;
    private java.time.LocalDateTime originalHeldSentAt;
    @Column(length=1000) private String cancellationReason;

    @Column(name = "merged_invoice_id")
    private Long mergedInvoiceId;

    @Column(name = "carried_to_invoice_id")
    private Long carriedToInvoiceId;

    @Column(name="held_batch_id")
    private Long heldBatchId;

    public String getDocumentNumber() { return invoiceNumber != null ? invoiceNumber : heldNumber; }

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id", nullable = false)
    private Customer customer;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "warehouse_id", nullable = false)
    private Warehouse warehouse;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sales_rep_id")
    private User salesRep;

    public User getSalesman() {
        return salesRep;
    }

    public void setSalesman(User salesRep) {
        this.salesRep = salesRep;
    }

    @Column(nullable = false, length = 30)
    @Builder.Default
    private String status = "COMPLETED"; // HELD, COMPLETED, CANCELLED, REFUNDED

    @Column(name = "payment_type", nullable = false, length = 30)
    @Builder.Default
    private String paymentType = "CASH"; // CASH, CARD, CREDIT, BANK_TRANSFER

    @Column(length = 30)
    private String paymentMethod;

    @Column(nullable = false)
    @Builder.Default
    private BigDecimal returnedAmount = BigDecimal.ZERO;

    @Column(name="deferred_return_credit_amount",nullable=false,precision=19,scale=2)
    @Builder.Default private BigDecimal deferredReturnCreditAmount=BigDecimal.ZERO;
    @Column(name="cash_discount_amount",nullable=false,precision=19,scale=2)
    @Builder.Default private BigDecimal cashDiscountAmount=BigDecimal.ZERO;

    @Column(nullable = false)
    @Builder.Default
    private BigDecimal subtotal = BigDecimal.ZERO;

    @Column(name = "discount_amount", nullable = false)
    @Builder.Default
    private BigDecimal discountAmount = BigDecimal.ZERO;

    @Column(name = "tax_rate", nullable = false)
    @Builder.Default
    private BigDecimal taxRate = BigDecimal.ZERO;

    @Column(name = "tax_amount", nullable = false)
    @Builder.Default
    private BigDecimal taxAmount = BigDecimal.ZERO;

    @Column(name = "net_total", nullable = false)
    @Builder.Default
    private BigDecimal netTotal = BigDecimal.ZERO;

    @Column(name = "paid_amount", nullable = false)
    @Builder.Default
    private BigDecimal paidAmount = BigDecimal.ZERO;

    @Column(name = "balance_amount", nullable = false)
    @Builder.Default
    private BigDecimal balanceAmount = BigDecimal.ZERO;

    @Column(name = "invoice_date", nullable = false)
    private LocalDate invoiceDate;

    @Column(name = "delivery_status", length = 30)
    @Builder.Default
    private String deliveryStatus = "PENDING"; // PENDING, OUT_FOR_DELIVERY, DELIVERED, CANCELLED

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "delivery_id")
    private com.nbh.erp.delivery.entity.Delivery delivery;

    @Column(name = "delivery_date")
    private LocalDate deliveryDate;

    @Column(name = "delivery_notes", columnDefinition = "TEXT")
    private String deliveryNotes;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @OneToMany(mappedBy = "invoice", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<InvoiceItem> items = new ArrayList<>();
}
