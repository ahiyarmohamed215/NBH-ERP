package com.nbh.erp.quotation.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.quotation.dto.CancelQuotationRequest;
import com.nbh.erp.quotation.dto.CreateQuotationFromHeldRequest;
import com.nbh.erp.quotation.dto.CreateQuotationRequest;
import com.nbh.erp.quotation.dto.QuotationDto;
import com.nbh.erp.quotation.service.QuotationService;
import com.nbh.erp.sales.dto.InvoiceDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/v1/quotations")
@RequiredArgsConstructor
@Tag(name = "Customer Quotations", description = "Quotation management, calculation, and invoice conversion REST APIs")
public class QuotationController {

    private final QuotationService quotationService;

    @GetMapping("/reviewed-bills")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('QUOTATION')")
    @Operation(summary = "List uninvoiced warehouse-reviewed onhold bills eligible for quotation")
    public ResponseEntity<ApiResponse<QuotationService.ReviewedBillsResponse>> getReviewedHeldBills(
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) String query,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                quotationService.getReviewedHeldBills(customerId, query, startDate, endDate)));
    }

    @PostMapping("/from-held-bills")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('QUOTATION')")
    @Operation(summary = "Create or save a draft customer quotation by combining warehouse-reviewed onhold bills")
    public ResponseEntity<ApiResponse<QuotationDto>> createFromHeldBills(
            @Valid @RequestBody CreateQuotationFromHeldRequest request
    ) {
        QuotationDto quotation = quotationService.createFromHeldBills(request);
        String msg = "DRAFT".equals(quotation.getStatus())
                ? "Quotation draft saved successfully"
                : "Quotation created successfully";
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(msg, quotation));
    }

    @PutMapping("/{id}/from-held-bills")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('QUOTATION') or T(com.nbh.erp.security.SecurityUtils).canCreate('QUOTATION')")
    @Operation(summary = "Update or finalize a draft held-bill customer quotation")
    public ResponseEntity<ApiResponse<QuotationDto>> updateFromHeldBills(
            @PathVariable Long id,
            @Valid @RequestBody CreateQuotationFromHeldRequest request
    ) {
        QuotationDto quotation = quotationService.updateFromHeldBills(id, request);
        String msg = "DRAFT".equals(quotation.getStatus())
                ? "Quotation draft updated successfully"
                : "Quotation created successfully";
        return ResponseEntity.ok(ApiResponse.ok(msg, quotation));
    }

    @GetMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('QUOTATION')")
    @Operation(summary = "Search quotations")
    public ResponseEntity<ApiResponse<PagedResponse<QuotationDto>>> searchQuotations(
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(required = false) String query,
            @PageableDefault(size = 20) Pageable pageable
    ) {
        PagedResponse<QuotationDto> response = quotationService.searchQuotations(
                customerId, status, startDate, endDate, query, pageable);
        return ResponseEntity.ok(ApiResponse.ok(response));
    }

    @GetMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('QUOTATION')")
    @Operation(summary = "Get quotation by ID")
    public ResponseEntity<ApiResponse<QuotationDto>> getQuotationById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(quotationService.getQuotationById(id)));
    }

    @PostMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('QUOTATION')")
    @Operation(summary = "Create quotation with backend number generation and calculations")
    public ResponseEntity<ApiResponse<QuotationDto>> createQuotation(@Valid @RequestBody CreateQuotationRequest request) {
        QuotationDto quotation = quotationService.createQuotation(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Quotation created successfully", quotation));
    }

    @PutMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('QUOTATION')")
    @Operation(summary = "Update existing quotation")
    public ResponseEntity<ApiResponse<QuotationDto>> updateQuotation(
            @PathVariable Long id,
            @Valid @RequestBody CreateQuotationRequest request
    ) {
        QuotationDto quotation = quotationService.updateQuotation(id, request);
        return ResponseEntity.ok(ApiResponse.ok("Quotation updated successfully", quotation));
    }

    @PostMapping("/{id}/cancel")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canDelete('QUOTATION')")
    @Operation(summary = "Cancel quotation with mandatory audit reason")
    public ResponseEntity<ApiResponse<QuotationDto>> cancelQuotation(
            @PathVariable Long id,
            @Valid @RequestBody CancelQuotationRequest request
    ) {
        QuotationDto quotation = quotationService.cancelQuotation(id, request.getReason());
        return ResponseEntity.ok(ApiResponse.ok("Quotation cancelled successfully", quotation));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canDelete('QUOTATION')")
    @Operation(summary = "Delete quotation")
    public ResponseEntity<ApiResponse<Void>> deleteQuotation(@PathVariable Long id) {
        quotationService.deleteQuotation(id);
        return ResponseEntity.ok(ApiResponse.ok("Quotation deleted successfully", null));
    }

    @PostMapping("/{id}/convert-to-invoice")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES') or T(com.nbh.erp.security.SecurityUtils).canEdit('QUOTATION')")
    @Operation(summary = "Convert accepted quotation to commercial invoice")
    public ResponseEntity<ApiResponse<InvoiceDto>> convertToInvoice(
            @PathVariable Long id,
            @RequestParam(required = false) Long warehouseId
    ) {
        InvoiceDto invoice = quotationService.convertToInvoice(id, warehouseId);
        return ResponseEntity.ok(ApiResponse.ok("Quotation converted to commercial invoice successfully", invoice));
    }
}
