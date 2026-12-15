package com.nbh.erp.dashboard.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.dashboard.dto.DashboardDto;
import com.nbh.erp.dashboard.dto.DashboardWorkspaceDto;
import com.nbh.erp.dashboard.service.DashboardService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/dashboard")
@RequiredArgsConstructor
@Tag(name = "Dashboard", description = "Executive KPI metrics and operational summary APIs")
public class DashboardController {

    private final DashboardService dashboardService;

    @GetMapping("/summary")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DASHBOARD')")
    @Operation(summary = "Get executive dashboard metrics, stock valuations, and recent transactions")
    public ResponseEntity<ApiResponse<DashboardDto>> getDashboardSummary() {
        return ResponseEntity.ok(ApiResponse.ok(dashboardService.getDashboardSummary()));
    }

    @GetMapping("/workspace")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canViewDashboard(#type)")
    @Operation(summary = "Get role-scoped Admin, POS, or Staff dashboard workspace payload")
    public ResponseEntity<ApiResponse<DashboardWorkspaceDto>> getDashboardWorkspace(
            @RequestParam(required = false) String type
    ) {
        return ResponseEntity.ok(ApiResponse.ok(dashboardService.getDashboardWorkspace(type)));
    }
}
