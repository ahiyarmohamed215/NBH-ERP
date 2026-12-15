package com.nbh.erp.sales.controller;

import com.nbh.erp.sales.service.*;
import com.nbh.erp.sales.repository.*;
import com.nbh.erp.common.dto.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.access.prepost.PreAuthorize;

@RestController @RequestMapping("/api/v1/invoices/held") @RequiredArgsConstructor
public class HeldWarehouseController {
    private final HeldWarehouseWorkflow workflow;
    private final HeldBillBatchService batches;
    private final PosStaffPerformanceService performance;

    @GetMapping({"/performance", "/rankings"})
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('SALES_PERFORMANCE')")
    public ApiResponse<?> performance(
            @RequestParam(required = false) String month,
            @RequestParam(required = false) String fromDate,
            @RequestParam(required = false) String toDate
    ) {
        return ApiResponse.ok(performance.performance(month, fromDate, toDate));
    }

    @PostMapping("/save-split")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('ONHOLD')")
    public ApiResponse<?> saveSplit(@jakarta.validation.Valid @RequestBody HeldBillBatchService.SaveRequest request) {
        return ApiResponse.ok(batches.save(request));
    }

    @PostMapping("/{id}/send")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('ONHOLD') or T(com.nbh.erp.security.SecurityUtils).canEdit('ONHOLD')")
    public ApiResponse<?> send(@PathVariable Long id,@RequestBody HeldWarehouseWorkflow.SendRequest request){
        return ApiResponse.ok(workflow.send(id,request));
    }

    @GetMapping("/{id}/review-limits")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('ONHOLD')")
    public ApiResponse<?> reviewLimits(@PathVariable Long id){return ApiResponse.ok(workflow.reviewLimits(id));}

    @PostMapping("/{id}/review")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('ONHOLD')")
    public ApiResponse<?> review(@PathVariable Long id,@RequestBody HeldWarehouseWorkflow.ReviewRequest request){
        return ApiResponse.ok(workflow.review(id,request));
    }

    @PostMapping("/{id}/print")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('ONHOLD')")
    public ApiResponse<?> print(@PathVariable Long id,@RequestParam(required=false) Long warehouseId){
        return ApiResponse.ok(workflow.reprint(id,warehouseId));
    }
}
