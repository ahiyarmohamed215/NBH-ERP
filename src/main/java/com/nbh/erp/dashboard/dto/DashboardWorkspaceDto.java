package com.nbh.erp.dashboard.dto;

import com.nbh.erp.grn.dto.GrnDto;
import com.nbh.erp.sales.dto.InvoiceDto;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DashboardWorkspaceDto {
    private String activeDashboard;
    private List<String> allowedDashboards;
    private String staffName;
    private String username;
    private String employeeCode;
    private LocalDate businessDate;
    private AdminSection admin;
    private PosSection pos;
    private StaffSection staff;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class LowStockItemDto {
        private Long productId;
        private String sku;
        private String productName;
        private String warehouseName;
        private BigDecimal quantity;
        private BigDecimal minStockLevel;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StaffPerformanceRowDto {
        private int rank;
        private String username;
        private String fullName;
        private long billCount;
        private BigDecimal salesAmount;
        private BigDecimal salesReturnAmount;
        private long customerCount;
        private long rangeMilestones;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class HeldBillSummaryDto {
        private Long id;
        private String heldNumber;
        private String customerName;
        private String status;
        private BigDecimal netTotal;
        private LocalDate invoiceDate;
        private LocalDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CustomerHighlightDto {
        private Long customerId;
        private String customerName;
        private String customerCode;
        private long billCount;
        private BigDecimal monthlyAmount;
        private String rangeName;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StaffWorkItemDto {
        private String category;
        private String reference;
        private String title;
        private String subtitle;
        private String status;
        private String targetView;
        private String targetTab;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AdminSection {
        private BigDecimal todaySales;
        private long todayOrders;
        private BigDecimal monthlySales;
        private long monthlyOrders;
        private BigDecimal totalOutstandingBalance;
        private BigDecimal totalAdvanceBalance;
        private BigDecimal totalInventoryValue;
        private long lowStockCount;
        private long heldInvoicesCount;
        private long pendingWarehouseReviewCount;
        private long reviewedReadyToInvoiceCount;
        private long inTransitDeliveriesCount;
        private long scheduledDeliveriesCount;
        private long pendingDeliveryInvoicesCount;
        private long pendingApprovalsCount;
        private long pendingPasswordResetsCount;
        private List<LowStockItemDto> lowStockItems;
        private List<StaffPerformanceRowDto> topStaffPerformance;
        private List<InvoiceDto> recentInvoices;
        private List<GrnDto> recentGrns;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PosSection {
        private BigDecimal myTodaySales;
        private long myTodayBillsCount;
        private BigDecimal myMonthlySales;
        private long myMonthlyBillsCount;
        private BigDecimal myMonthlyReturns;
        private int myRank;
        private int totalRankedStaff;
        private BigDecimal gapToNextRank;
        private BigDecimal leaderAmount;
        private long myCustomerCount;
        private long myRangeMilestones;
        private long myTargetAchievementsCount;
        private long myDraftHeldCount;
        private long myAwaitingWarehouseCount;
        private long myReviewedReadyCount;
        private List<HeldBillSummaryDto> myRecentHeldBills;
        private List<CustomerHighlightDto> topCustomers;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StaffSection {
        private Long awaitingWarehouseReviewCount;
        private Long reviewedReadyToInvoiceCount;
        private Long inTransitDeliveriesCount;
        private Long scheduledDeliveriesCount;
        private Long pendingDeliveryInvoicesCount;
        private Long lowStockCount;
        private Long pendingGrnDraftsCount;
        private Long pendingApprovalsCount;
        private Long pendingPasswordResetsCount;
        private List<LowStockItemDto> lowStockItems;
        private List<StaffWorkItemDto> recentWorkItems;
    }
}
