package com.nbh.erp.sales.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;

@Entity
@Table(name = "invoice_carried_balances", indexes = {
        @Index(name = "idx_icb_target", columnList = "target_invoice_id"),
        @Index(name = "idx_icb_source_inv", columnList = "source_invoice_id"),
        @Index(name = "idx_icb_source_pmt", columnList = "source_payment_id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class InvoiceCarriedBalance {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "target_invoice_id", nullable = false)
    private Long targetInvoiceId;

    @Column(name = "entry_type", nullable = false, length = 20)
    private String entryType; // OUTSTANDING or ADVANCE

    @Column(name = "source_invoice_id")
    private Long sourceInvoiceId;

    @Column(name = "source_payment_id")
    private Long sourcePaymentId;

    @Column(name = "document_number", nullable = false, length = 50)
    private String documentNumber;

    @Column(name = "document_date")
    private LocalDate documentDate;

    @Column(name = "source_invoice_number", length = 50)
    private String sourceInvoiceNumber;

    @Column(name = "source_invoice_date")
    private LocalDate sourceInvoiceDate;

    @Column(nullable = false, precision = 19, scale = 2)
    private BigDecimal amount;
}
