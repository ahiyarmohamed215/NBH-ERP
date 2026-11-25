package com.nbh.erp.product.entity;

import com.nbh.erp.brand.entity.Brand;
import com.nbh.erp.category.entity.Category;
import com.nbh.erp.common.entity.BaseEntity;
import com.nbh.erp.supplier.entity.Supplier;
import com.nbh.erp.warehouse.entity.Warehouse;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;

@Entity
@Table(name = "products", indexes = {
        @Index(name = "idx_product_barcode", columnList = "barcode"),
        @Index(name = "idx_product_name", columnList = "name")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Product extends com.nbh.erp.common.entity.RecyclableEntity implements com.nbh.erp.common.publicid.HasPublicId {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "public_id", unique = true, updatable = false, length = 32)
    private String publicId;

    @Override
    public String getPublicIdPrefix() {
        return "prd";
    }

    @PrePersist
    public void ensurePublicId() {
        if (this.publicId == null || this.publicId.isBlank()) {
            this.publicId = com.nbh.erp.common.publicid.PublicIdGenerator.create("prd");
        }
    }

    @Column(nullable = false, unique = true, length = 50)
    private String sku;

    @Column(length = 50)
    private String barcode;

    @Column(length = 200)
    private String name;

    @Column(columnDefinition = "TEXT")
    private String description;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "category_id")
    private Category category;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "brand_id")
    private Brand brand;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "supplier_id")
    private Supplier defaultSupplier;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "warehouse_id")
    private Warehouse defaultWarehouse;

    @Column(name = "unit_of_measure", nullable = false, length = 20)
    @Builder.Default
    private String unitOfMeasure = "PCS";

    @Column(name = "cost_price", nullable = false)
    @Builder.Default
    private BigDecimal costPrice = BigDecimal.ZERO;

    @Column(name = "selling_price", nullable = false)
    @Builder.Default
    private BigDecimal sellingPrice = BigDecimal.ZERO;

    @Column(name = "markup_percent", precision = 9, scale = 4)
    @Builder.Default
    private BigDecimal markupPercent = BigDecimal.ZERO;

    @Column(name = "use_brand_markup")
    private Boolean useBrandMarkup;

    public boolean isBrandMarkupPricing() {
        return useBrandMarkup != null ? useBrandMarkup : sellingPrice == null || sellingPrice.signum() == 0;
    }

    public BigDecimal getSellingPrice() {
        if (!isBrandMarkupPricing()) return sellingPrice != null ? sellingPrice : BigDecimal.ZERO;
        BigDecimal cost = costPrice != null ? costPrice : BigDecimal.ZERO;
        BigDecimal markup = markupPercent != null ? markupPercent : BigDecimal.ZERO;
        return cost.multiply(BigDecimal.ONE.add(markup.movePointLeft(2))).setScale(2, java.math.RoundingMode.HALF_UP);
    }

    @Column(name = "min_stock_level", nullable = false)
    @Builder.Default
    private Integer minStockLevel = 5;

    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private Boolean isActive = true;

    @Column(name = "product_status", length = 20)
    private String status;

    @Column(name = "status_reason", length = 1000)
    private String statusReason;

    public String getStatus() {
        return status != null ? status : Boolean.TRUE.equals(isActive) ? "ACTIVE" : "INACTIVE";
    }
}
