package com.nbh.erp.product.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.product.dto.CreateProductRequest;
import com.nbh.erp.product.dto.ProductDto;
import com.nbh.erp.product.service.ProductService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/products")
@RequiredArgsConstructor
@Tag(name = "Product Management", description = "Product catalog master APIs")
public class ProductController {

    private final ProductService productService;

    @GetMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('PRODUCT')")
    @Operation(summary = "Paginated product search by query and category")
    public ResponseEntity<ApiResponse<PagedResponse<ProductDto>>> getProducts(
            @RequestParam(required = false) String query,
            @RequestParam(required = false) Long categoryId,
            @PageableDefault(size = 20) Pageable pageable
    ) {
        PagedResponse<ProductDto> response = productService.getProductsPaginated(query, categoryId, pageable);
        return ResponseEntity.ok(ApiResponse.ok(response));
    }

    @GetMapping("/search")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('PRODUCT')")
    @Operation(summary = "Search active products for POS autocomplete and line item selection")
    public ResponseEntity<ApiResponse<List<ProductDto>>> searchActiveProducts(
            @RequestParam(required = false, defaultValue = "") String query
    ) {
        return ResponseEntity.ok(ApiResponse.ok(productService.searchActiveProducts(query)));
    }

    @GetMapping("/barcode/{barcode}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('PRODUCT')")
    @Operation(summary = "Find product by exact barcode scan")
    public ResponseEntity<ApiResponse<ProductDto>> getProductByBarcode(@PathVariable String barcode) {
        return ResponseEntity.ok(ApiResponse.ok(productService.getProductByBarcode(barcode)));
    }

    @GetMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('PRODUCT')")
    @Operation(summary = "Get product details by ID")
    public ResponseEntity<ApiResponse<ProductDto>> getProductById(@PathVariable String id) {
        return ResponseEntity.ok(ApiResponse.ok(productService.getProductByIdOrPublicId(id)));
    }
    public ResponseEntity<ApiResponse<ProductDto>> legacyGetProductById(Long id) {
        return ResponseEntity.ok(ApiResponse.ok(productService.getProductById(id)));
    }

    @PostMapping
    @PreAuthorize("hasAuthority('ROLE_ADMIN') or hasAuthority('PRODUCT_MANAGE')")
    @Operation(summary = "Create a new product in the catalog")
    public ResponseEntity<ApiResponse<ProductDto>> createProduct(@Valid @RequestBody CreateProductRequest request) {
        ProductDto created = productService.createProduct(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Product created successfully", created));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('ROLE_ADMIN') or hasAuthority('PRODUCT_MANAGE')")
    @Operation(summary = "Update product details")
    public ResponseEntity<ApiResponse<ProductDto>> updateProduct(
            @PathVariable Long id,
            @Valid @RequestBody CreateProductRequest request
    ) {
        ProductDto updated = productService.updateProduct(id, request);
        return ResponseEntity.ok(ApiResponse.ok("Product updated successfully", updated));
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("hasAuthority('ROLE_ADMIN') or hasAuthority('PRODUCT_MANAGE')")
    public ResponseEntity<ApiResponse<ProductDto>> changeStatus(@PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.common.dto.RecordStatusRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(productService.changeStatus(id, request.status(), request.reason())));
    }

    @PatchMapping("/{id}/toggle-active")
    @PreAuthorize("hasAuthority('ROLE_ADMIN') or hasAuthority('PRODUCT_MANAGE')")
    @Operation(summary = "Toggle product active status")
    public ResponseEntity<ApiResponse<Void>> toggleActive(@PathVariable Long id) {
        productService.toggleActive(id);
        return ResponseEntity.ok(ApiResponse.ok("Product status updated", null));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('ROLE_ADMIN') or hasAuthority('PRODUCT_MANAGE')")
    @Operation(summary = "Delete a product")
    public ResponseEntity<Void> deleteProduct(@PathVariable Long id) {
        productService.deleteProduct(id);
        return ResponseEntity.noContent().build();
    }
}
