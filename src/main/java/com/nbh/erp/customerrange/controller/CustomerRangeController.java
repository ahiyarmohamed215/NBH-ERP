package com.nbh.erp.customerrange.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.customerrange.dto.*;
import com.nbh.erp.customerrange.service.CustomerRangeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/api/v1/customer-ranges")
@RequiredArgsConstructor
public class CustomerRangeController {

    private final CustomerRangeService customerRangeService;

    // =========================================================================
    // 1. Range Configuration Endpoints (Admin / Settings)
    // =========================================================================

    @GetMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER_TARGET') or hasAuthority('SALES_CREATE')")
    public ResponseEntity<ApiResponse<List<CustomerRangeConfigDto>>> getAllRanges() {
        List<CustomerRangeConfigDto> ranges = customerRangeService.getAllRanges();
        return ResponseEntity.ok(ApiResponse.ok(ranges));
    }

    @GetMapping("/sets")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER_TARGET') or hasAuthority('SALES_CREATE')")
    public ResponseEntity<ApiResponse<List<CustomerRangeSetDto>>> getAllRangeSets() {
        return ResponseEntity.ok(ApiResponse.ok(customerRangeService.getAllRangeSets()));
    }

    @GetMapping("/sets/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER_TARGET') or hasAuthority('SALES_CREATE')")
    public ResponseEntity<ApiResponse<CustomerRangeSetDto>> getRangeSet(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(customerRangeService.getRangeSet(id)));
    }

    @PostMapping("/sets")
    @PreAuthorize("hasAuthority('CUSTOMER_TARGET_MANAGE') or hasAuthority('CUSTOMER_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CustomerRangeSetDto>> createRangeSet(
            @Valid @RequestBody SaveCustomerRangeSetRequest request) {
        CustomerRangeSetDto dto = customerRangeService.createRangeSet(request);
        String msg = Boolean.TRUE.equals(dto.getDraft()) ? "Range saved as draft" : "Range created as inactive";
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(msg, dto));
    }

    @PutMapping("/sets/{id}")
    @PreAuthorize("hasAuthority('CUSTOMER_TARGET_MANAGE') or hasAuthority('CUSTOMER_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CustomerRangeSetDto>> updateRangeSet(
            @PathVariable Long id,
            @Valid @RequestBody SaveCustomerRangeSetRequest request) {
        CustomerRangeSetDto dto = customerRangeService.updateRangeSet(id, request);
        String msg = Boolean.TRUE.equals(dto.getDraft()) ? "Range draft updated" : "Range updated";
        return ResponseEntity.ok(ApiResponse.ok(msg, dto));
    }

    @PostMapping("/sets/{id}/activate")
    @PreAuthorize("hasAuthority('CUSTOMER_TARGET_MANAGE') or hasAuthority('CUSTOMER_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CustomerRangeSetDto>> activateRangeSet(
            @PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.common.dto.StatusChangeRequest request) {
        CustomerRangeSetDto dto = customerRangeService.activateRangeSet(id, request.reason());
        return ResponseEntity.ok(ApiResponse.ok("Range activated", dto));
    }

    @PostMapping("/sets/{id}/deactivate")
    @PreAuthorize("hasAuthority('CUSTOMER_TARGET_MANAGE') or hasAuthority('CUSTOMER_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CustomerRangeSetDto>> deactivateRangeSet(
            @PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.common.dto.StatusChangeRequest request) {
        CustomerRangeSetDto dto = customerRangeService.deactivateRangeSet(id, request.reason());
        return ResponseEntity.ok(ApiResponse.ok("Range deactivated", dto));
    }

    @PostMapping
    @PreAuthorize("hasAuthority('CUSTOMER_TARGET_MANAGE') or hasAuthority('CUSTOMER_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CustomerRangeConfigDto>> createRange(
            @Valid @RequestBody CreateCustomerRangeConfigRequest request) {
        CustomerRangeConfigDto dto = customerRangeService.createRange(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(dto));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('CUSTOMER_TARGET_MANAGE') or hasAuthority('CUSTOMER_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CustomerRangeConfigDto>> updateRange(
            @PathVariable Long id,
            @Valid @RequestBody UpdateCustomerRangeConfigRequest request) {
        CustomerRangeConfigDto dto = customerRangeService.updateRange(id, request);
        return ResponseEntity.ok(ApiResponse.ok(dto));
    }

    @GetMapping("/audit-trail")
    @PreAuthorize("hasAuthority('CUSTOMER_TARGET_MANAGE') or hasAuthority('CUSTOMER_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<List<RangeAuditLogDto>>> getAuditTrail() {
        List<RangeAuditLogDto> logs = customerRangeService.getAuditLogs();
        return ResponseEntity.ok(ApiResponse.ok(logs));
    }

    // =========================================================================
    // 2. Customer Progress & POS Cart Projection Endpoints
    // =========================================================================

    @GetMapping("/customer/{customerId}/progress")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER_TARGET') or hasAuthority('SALES_CREATE')")
    public ResponseEntity<ApiResponse<CustomerMonthlyProgressDto>> getCustomerProgress(
            @PathVariable Long customerId,
            @RequestParam(required = false) BigDecimal cartTotal,
            @RequestParam(required = false) String yearMonth) {
        String month = yearMonth == null || yearMonth.isBlank() ? customerRangeService.getCurrentYearMonth() : yearMonth;
        try { java.time.YearMonth.parse(month); } catch (java.time.format.DateTimeParseException e) { throw new com.nbh.erp.common.exception.BusinessException("Select a valid calculation month"); }
        CustomerMonthlyProgressDto dto = customerRangeService.getCustomerProgress(customerId, cartTotal, month);
        return ResponseEntity.ok(ApiResponse.ok(dto));
    }

    @GetMapping("/customer/{customerId}/history")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER_TARGET')")
    public ResponseEntity<ApiResponse<List<CustomerRangeHistoryDto>>> getCustomerRangeHistory(
            @PathVariable Long customerId) {
        List<CustomerRangeHistoryDto> history = customerRangeService.getCustomerRangeHistory(customerId);
        return ResponseEntity.ok(ApiResponse.ok(history));
    }

    // =========================================================================
    // 3. Sales Staff Dashboard: "My Customer Targets"
    // =========================================================================

    @GetMapping("/my-targets")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER_TARGET')")
    public ResponseEntity<ApiResponse<Page<StaffCustomerTargetDto>>> getMyCustomerTargets(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Long rangeId,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        Pageable pageable = PageRequest.of(page, size, Sort.by("qualifyingPurchases").descending());
        Page<StaffCustomerTargetDto> result = customerRangeService.getMyCustomerTargets(search, rangeId, sort, pageable);
        return ResponseEntity.ok(ApiResponse.ok(result));
    }

    @GetMapping("/near-target")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER_TARGET')")
    public ResponseEntity<ApiResponse<List<StaffCustomerTargetDto>>> getMyCustomersNearTarget() {
        List<StaffCustomerTargetDto> list = customerRangeService.getMyCustomersNearTarget();
        return ResponseEntity.ok(ApiResponse.ok(list));
    }

    // =========================================================================
    // 4. Manager Dashboard & Staff Performance
    // =========================================================================

    @GetMapping("/manager-dashboard")
    @PreAuthorize("hasAnyAuthority('ROLE_SUPER_ADMIN','ROLE_ADMIN','ROLE_MANAGER','ROLE_DIRECTOR','CUSTOMER_TARGET_MANAGE')")
    public ResponseEntity<ApiResponse<ManagerRangeDashboardDto>> getManagerDashboard(
            @RequestParam(required = false) String yearMonth,
            @RequestParam(required = false) Long staffId,
            @RequestParam(required = false) Long rangeId,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        Pageable pageable = PageRequest.of(page, size, Sort.by("qualifyingPurchases").descending());
        ManagerRangeDashboardDto dto = customerRangeService.getManagerDashboard(yearMonth, staffId, rangeId, search, pageable);
        return ResponseEntity.ok(ApiResponse.ok(dto));
    }

    @GetMapping("/staff-performance")
    @PreAuthorize("hasAnyAuthority('ROLE_SUPER_ADMIN','ROLE_ADMIN','ROLE_MANAGER','ROLE_DIRECTOR','CUSTOMER_TARGET_MANAGE')")
    public ResponseEntity<ApiResponse<List<StaffPerformanceDto>>> getStaffPerformance(
            @RequestParam(required = false) String yearMonth) {
        List<StaffPerformanceDto> report = customerRangeService.getStaffPerformanceReport(yearMonth);
        return ResponseEntity.ok(ApiResponse.ok(report));
    }

    @PutMapping("/customer/{customerId}/assign-staff")
    @PreAuthorize("hasAuthority('ROLE_ADMIN') or hasAuthority('CUSTOMER_MANAGE') or hasAuthority('CUSTOMER_TARGET_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CustomerMonthlyProgressDto>> assignStaff(
            @PathVariable Long customerId,
            @RequestParam(required = false) Long staffId) {
        CustomerMonthlyProgressDto dto = customerRangeService.assignStaff(customerId, staffId);
        return ResponseEntity.ok(ApiResponse.ok("Customer assigned to staff successfully", dto));
    }

    @PostMapping("/sync-month")
    @PreAuthorize("hasAuthority('ROLE_ADMIN') or hasAuthority('CUSTOMER_MANAGE') or hasAuthority('CUSTOMER_TARGET_MANAGE') or hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> syncMonth(@RequestParam(required = false) String yearMonth) {
        customerRangeService.synchronizeMonth(yearMonth);
        return ResponseEntity.ok(ApiResponse.ok("Monthly customer ranges synchronized", null));
    }
}
