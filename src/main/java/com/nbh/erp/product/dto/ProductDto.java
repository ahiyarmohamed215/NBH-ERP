package com.nbh.erp.product.dto;

import com.nbh.erp.product.entity.Product;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ProductDto {
    private Long id;
    private String publicId;
    private String sku;
    private String barcode;
    private String name;
    private String description;
    private Long categoryId;
    private String categoryName;
    private Long brandId;
    private String brandName;
    private BigDecimal markupPercent;
    private BigDecimal brandMarkupPercent;
    private Long supplierId;
    private String supplierName;
    private Long warehouseId;
    private String warehouseName;
    private String warehouseCode;
    private Long defaultWarehouseId;
    private String defaultWarehouseName;
    private String unitOfMeasure;
    private BigDecimal costPrice;
    private BigDecimal sellingPrice;
    private Boolean useBrandMarkup;
    private Integer minStockLevel;
    private Boolean isActive;
    private String status;
    private String statusReason;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Boolean getActive() {
        return isActive;
    }

    public static ProductDto from(Product p) {
        return from(p, com.nbh.erp.security.SecurityUtils.canViewCostPrice());
    }

    public static ProductDto from(Product p, boolean allowCostPrice) {
        if (p == null) return null;
        BigDecimal mp = p.getMarkupPercent() != null ? p.getMarkupPercent() : BigDecimal.ZERO;
        return ProductDto.builder()
                .id(p.getId())
                .publicId(p.getPublicId())
                .sku(p.getSku())
                .barcode(p.getBarcode())
                .name(p.getName())
                .description(p.getDescription())
                .categoryId(p.getCategory() != null ? p.getCategory().getId() : null)
                .categoryName(p.getCategory() != null ? p.getCategory().getName() : null)
                .brandId(p.getBrand() != null ? p.getBrand().getId() : null)
                .brandName(p.getBrand() != null ? p.getBrand().getName() : null)
                .markupPercent(mp)
                .brandMarkupPercent(mp)
                .supplierId(p.getDefaultSupplier() != null ? p.getDefaultSupplier().getId() : null)
                .supplierName(p.getDefaultSupplier() != null ? p.getDefaultSupplier().getDisplayName() : null)
                .warehouseId(p.getDefaultWarehouse() != null ? p.getDefaultWarehouse().getId() : null)
                .warehouseName(p.getDefaultWarehouse() != null ? p.getDefaultWarehouse().getName() : null)
                .warehouseCode(p.getDefaultWarehouse() != null ? p.getDefaultWarehouse().getCode() : null)
                .defaultWarehouseId(p.getDefaultWarehouse() != null ? p.getDefaultWarehouse().getId() : null)
                .defaultWarehouseName(p.getDefaultWarehouse() != null ? p.getDefaultWarehouse().getName() : null)
                .unitOfMeasure(p.getUnitOfMeasure())
                .costPrice(allowCostPrice ? p.getCostPrice() : null)
                .sellingPrice(p.getSellingPrice())
                .useBrandMarkup(p.isBrandMarkupPricing())
                .minStockLevel(p.getMinStockLevel())
                .isActive(p.getIsActive())
                .status(p.getStatus())
                .statusReason(p.getStatusReason())
                .createdAt(p.getCreatedAt())
                .updatedAt(p.getUpdatedAt())
                .build();
    }
}
