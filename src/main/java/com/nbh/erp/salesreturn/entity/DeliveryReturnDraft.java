package com.nbh.erp.salesreturn.entity;

import com.nbh.erp.common.entity.BaseEntity;
import jakarta.persistence.*;
import lombok.*;
import java.math.BigDecimal;
import java.util.*;

@Entity @Table(name="delivery_return_drafts",uniqueConstraints=@UniqueConstraint(columnNames={"delivery_id","customer_id"}))
@Getter @Setter @NoArgsConstructor
public class DeliveryReturnDraft extends BaseEntity {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="delivery_id",nullable=false) private Long deliveryId;
    @Column(name="customer_id",nullable=false) private Long customerId;
    @Column(name="invoice_id") private Long invoiceId;
    private Long submittedVersion;
    @Column(length=36) private String batchReference;
    @ElementCollection @CollectionTable(name="delivery_return_draft_lines",joinColumns=@JoinColumn(name="draft_id"))
    @OrderColumn(name="line_order") private List<Line> lines=new ArrayList<>();

    @Embeddable @Getter @Setter @NoArgsConstructor @AllArgsConstructor
    public static class Line {
        @Column(name="invoice_item_id") private Long invoiceItemId;
        @Column(nullable=false,precision=19,scale=3) private BigDecimal quantity;
        @Column(name="condition_type",nullable=false,length=20) private String conditionType;
        @Column(nullable=false,length=200) private String reason;
        @Column(name="product_id") private Long productId;
        public Line(Long invoiceItemId,BigDecimal quantity,String conditionType,String reason) {
            this(invoiceItemId,quantity,conditionType,reason,null);
        }
    }
}
