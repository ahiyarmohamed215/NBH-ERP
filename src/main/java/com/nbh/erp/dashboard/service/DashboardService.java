package com.nbh.erp.dashboard.service;

import com.nbh.erp.dashboard.dto.DashboardDto;
import com.nbh.erp.dashboard.dto.DashboardWorkspaceDto;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.grn.dto.GrnDto;
import com.nbh.erp.grn.repository.GrnRepository;
import com.nbh.erp.inventory.entity.StockBalance;
import com.nbh.erp.inventory.repository.StockBalanceRepository;
import com.nbh.erp.payment.repository.PaymentRepository;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.service.PosStaffPerformanceService;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.security.UserPrincipal;
import com.nbh.erp.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DashboardService {

    private static final List<String> WAREHOUSE_PENDING_STATUSES = List.of("YET_TO_PRINT", "SENT_TO_WAREHOUSE");
    private static final List<String> ACTIVE_HELD_STATUSES = List.of("HELD", "YET_TO_PRINT", "SENT_TO_WAREHOUSE", "STOCK_ADJUSTED");

    private final InvoiceRepository invoiceRepository;
    private final GrnRepository grnRepository;
    private final StockBalanceRepository stockBalanceRepository;
    private final PaymentRepository paymentRepository;
    private final DeliveryRepository deliveryRepository;
    private final UserRepository userRepository;
    private final PosStaffPerformanceService posStaffPerformanceService;

    @Transactional(readOnly = true)
    public DashboardDto getDashboardSummary() {
        LocalDate today = LocalDate.now();

        InvoiceRepository.TodaySalesSummary todaySummary = invoiceRepository.getTodaySalesSummary(today);
        BigDecimal todaySales = todaySummary != null && todaySummary.getTotalSales() != null
                ? todaySummary.getTotalSales()
                : BigDecimal.ZERO;
        long todayOrders = todaySummary != null && todaySummary.getOrderCount() != null
                ? todaySummary.getOrderCount()
                : 0L;

        // High performance SQL aggregations (0 N+1 queries, <15ms execution)
        BigDecimal totalInventoryValue = stockBalanceRepository.getTotalCostValuation(null);
        long lowStockCount = stockBalanceRepository.countLowStockAlerts(null);
        long heldCount = invoiceRepository.countByStatus("HELD");

        List<InvoiceDto> recentInvoices = invoiceRepository
                .findRecentInvoices(PageRequest.of(0, 5))
                .stream()
                .map(InvoiceDto::fromSummary)
                .collect(Collectors.toList());

        List<GrnDto> recentGrns = grnRepository
                .findRecentGrns(PageRequest.of(0, 5))
                .stream()
                .map(GrnDto::fromSummary)
                .collect(Collectors.toList());

        return DashboardDto.builder()
                .todaySales(todaySales != null ? todaySales : BigDecimal.ZERO)
                .todayOrders(todayOrders)
                .totalInventoryValue(totalInventoryValue != null ? totalInventoryValue : BigDecimal.ZERO)
                .lowStockCount(lowStockCount)
                .heldInvoicesCount(heldCount)
                .recentInvoices(recentInvoices)
                .recentGrns(recentGrns)
                .build();
    }

    @Transactional(readOnly = true)
    public DashboardWorkspaceDto getDashboardWorkspace(String requestedType) {
        List<String> allowed = SecurityUtils.getAllowedDashboards();
        if (allowed.isEmpty()) {
            throw new AccessDeniedException("No dashboard permission is assigned to your role.");
        }

        String activeType;
        if (requestedType != null && !requestedType.isBlank()) {
            String normalized = requestedType.trim().toUpperCase(Locale.ROOT);
            if (!allowed.contains(normalized)) {
                throw new AccessDeniedException("You do not have permission to view the " + normalized + " dashboard.");
            }
            activeType = normalized;
        } else {
            activeType = allowed.get(0);
        }

        Optional<UserPrincipal> principalOpt = SecurityUtils.getCurrentUserPrincipal();
        String username = SecurityUtils.getCurrentUsername().orElse("");
        String staffName = SecurityUtils.getCurrentUserFullName();
        String employeeCode = principalOpt.map(UserPrincipal::getEmployeeCode).orElse(null);
        LocalDate today = LocalDate.now();

        DashboardWorkspaceDto.DashboardWorkspaceDtoBuilder builder = DashboardWorkspaceDto.builder()
                .activeDashboard(activeType)
                .allowedDashboards(allowed)
                .staffName(staffName)
                .username(username)
                .employeeCode(employeeCode)
                .businessDate(today);

        switch (activeType) {
            case "ADMIN" -> builder.admin(buildAdminSection(today));
            case "POS" -> builder.pos(buildPosSection(today, username));
            case "STAFF" -> builder.staff(buildStaffSection());
            default -> throw new AccessDeniedException("Unsupported dashboard type: " + activeType);
        }

        return builder.build();
    }

    private DashboardWorkspaceDto.AdminSection buildAdminSection(LocalDate today) {
        YearMonth currentMonth = YearMonth.from(today);
        LocalDate monthStart = currentMonth.atDay(1);
        LocalDate monthEnd = currentMonth.atEndOfMonth();

        InvoiceRepository.TodaySalesSummary todaySummary = invoiceRepository.getTodaySalesSummary(today);
        InvoiceRepository.TodaySalesSummary monthlySummary = invoiceRepository.getSalesSummaryBetween(monthStart, monthEnd);

        BigDecimal todaySales = zeroIfNull(todaySummary == null ? null : todaySummary.getTotalSales());
        long todayOrders = todaySummary != null && todaySummary.getOrderCount() != null ? todaySummary.getOrderCount() : 0L;
        BigDecimal monthlySales = zeroIfNull(monthlySummary == null ? null : monthlySummary.getTotalSales());
        long monthlyOrders = monthlySummary != null && monthlySummary.getOrderCount() != null ? monthlySummary.getOrderCount() : 0L;

        BigDecimal totalOutstanding = zeroIfNull(invoiceRepository.getTotalUnassignedOutstandingBalance());
        BigDecimal totalAdvance = zeroIfNull(paymentRepository.getTotalUnassignedAdvanceBalance());
        BigDecimal totalInventoryValue = zeroIfNull(stockBalanceRepository.getTotalCostValuation(null));
        long lowStockCount = stockBalanceRepository.countLowStockAlerts(null);
        long heldCount = invoiceRepository.countByStatusIn(ACTIVE_HELD_STATUSES);
        long pendingReviewCount = invoiceRepository.countByStatusIn(WAREHOUSE_PENDING_STATUSES);
        long reviewedReadyCount = invoiceRepository.countByStatus("STOCK_ADJUSTED");

        long inTransitDeliveries = deliveryRepository.countByStatus("IN_TRANSIT");
        long scheduledDeliveries = deliveryRepository.countByStatus("SCHEDULED") + deliveryRepository.countByStatus("RESCHEDULED");
        long pendingDeliveryInvoices = invoiceRepository.countPendingDeliveryInvoices();

        long pendingApprovals = userRepository.countByApprovalStatusAndDeletedAtIsNull("PENDING");
        long pendingPasswordResets = userRepository.countByPasswordResetRequestedTrueAndDeletedAtIsNull();

        List<DashboardWorkspaceDto.LowStockItemDto> lowStockItems = stockBalanceRepository
                .findLowStockPreview(PageRequest.of(0, 6))
                .stream()
                .map(this::toLowStockItem)
                .toList();

        List<DashboardWorkspaceDto.StaffPerformanceRowDto> topStaff = List.of();
        try {
            PosStaffPerformanceService.Performance perf = posStaffPerformanceService.performance(null, null, null);
            if (perf != null && perf.staff() != null) {
                topStaff = perf.staff().stream()
                        .limit(5)
                        .map(s -> DashboardWorkspaceDto.StaffPerformanceRowDto.builder()
                                .rank(s.rank())
                                .username(s.username())
                                .fullName(s.fullName())
                                .billCount(s.billCount())
                                .salesAmount(zeroIfNull(s.originalAmount()))
                                .salesReturnAmount(zeroIfNull(s.salesReturnAmount()))
                                .customerCount(s.customerCount())
                                .rangeMilestones(s.rangeMilestones())
                                .build())
                        .toList();
            }
        } catch (Exception ignored) {
            topStaff = List.of();
        }

        List<InvoiceDto> recentInvoices = invoiceRepository
                .findRecentInvoices(PageRequest.of(0, 5))
                .stream()
                .map(InvoiceDto::fromSummary)
                .toList();

        List<GrnDto> recentGrns = grnRepository
                .findRecentGrns(PageRequest.of(0, 5))
                .stream()
                .map(GrnDto::fromSummary)
                .toList();

        return DashboardWorkspaceDto.AdminSection.builder()
                .todaySales(todaySales)
                .todayOrders(todayOrders)
                .monthlySales(monthlySales)
                .monthlyOrders(monthlyOrders)
                .totalOutstandingBalance(totalOutstanding)
                .totalAdvanceBalance(totalAdvance)
                .totalInventoryValue(totalInventoryValue)
                .lowStockCount(lowStockCount)
                .heldInvoicesCount(heldCount)
                .pendingWarehouseReviewCount(pendingReviewCount)
                .reviewedReadyToInvoiceCount(reviewedReadyCount)
                .inTransitDeliveriesCount(inTransitDeliveries)
                .scheduledDeliveriesCount(scheduledDeliveries)
                .pendingDeliveryInvoicesCount(pendingDeliveryInvoices)
                .pendingApprovalsCount(pendingApprovals)
                .pendingPasswordResetsCount(pendingPasswordResets)
                .lowStockItems(lowStockItems)
                .topStaffPerformance(topStaff)
                .recentInvoices(recentInvoices)
                .recentGrns(recentGrns)
                .build();
    }

    private DashboardWorkspaceDto.PosSection buildPosSection(LocalDate today, String username) {
        InvoiceRepository.TodaySalesSummary todayHeld = username.isBlank()
                ? null
                : invoiceRepository.getStaffHeldSummaryBetween(username, today.atStartOfDay(), today.plusDays(1).atStartOfDay());

        BigDecimal myTodaySales = zeroIfNull(todayHeld == null ? null : todayHeld.getTotalSales());
        long myTodayBills = todayHeld != null && todayHeld.getOrderCount() != null ? todayHeld.getOrderCount() : 0L;

        BigDecimal myMonthlySales = BigDecimal.ZERO;
        long myMonthlyBills = 0L;
        BigDecimal myMonthlyReturns = BigDecimal.ZERO;
        int myRank = 0;
        int totalRankedStaff = 0;
        BigDecimal gapToNext = BigDecimal.ZERO;
        BigDecimal leaderAmount = BigDecimal.ZERO;
        long myCustomerCount = 0L;
        long myRangeMilestones = 0L;
        long myTargetAchievements = 0L;
        List<DashboardWorkspaceDto.CustomerHighlightDto> topCustomers = List.of();

        try {
            PosStaffPerformanceService.Performance perf = posStaffPerformanceService.performance(null, null, null);
            if (perf != null && perf.staff() != null) {
                totalRankedStaff = perf.staff().size();
                if (!perf.staff().isEmpty()) {
                    leaderAmount = zeroIfNull(perf.staff().get(0).originalAmount());
                }
                Optional<PosStaffPerformanceService.Staff> mine = perf.staff().stream()
                        .filter(s -> s.username() != null && s.username().equalsIgnoreCase(username))
                        .findFirst();
                if (mine.isPresent()) {
                    PosStaffPerformanceService.Staff s = mine.get();
                    myMonthlySales = zeroIfNull(s.originalAmount());
                    myMonthlyBills = s.billCount();
                    myMonthlyReturns = zeroIfNull(s.salesReturnAmount());
                    myRank = s.rank();
                    gapToNext = zeroIfNull(s.gapToNext());
                    myCustomerCount = s.customerCount();
                    myRangeMilestones = s.rangeMilestones();
                    myTargetAchievements = s.targetAchievements() == null ? 0L : s.targetAchievements().size();
                    if (s.customers() != null) {
                        topCustomers = s.customers().stream()
                                .sorted(Comparator.comparing(
                                        c -> zeroIfNull(c.monthlyAmount()),
                                        Comparator.reverseOrder()))
                                .limit(5)
                                .map(c -> DashboardWorkspaceDto.CustomerHighlightDto.builder()
                                        .customerId(c.id())
                                        .customerName(c.name())
                                        .customerCode(c.code())
                                        .billCount(c.billCount())
                                        .monthlyAmount(zeroIfNull(c.monthlyAmount()))
                                        .rangeName(c.range())
                                        .build())
                                .toList();
                    }
                }
            }
        } catch (Exception ignored) {
            topCustomers = List.of();
        }

        long myDraftHeld = username.isBlank() ? 0L : invoiceRepository.countByCreatedByAndStatusIn(username, List.of("HELD"));
        long myAwaitingWarehouse = username.isBlank() ? 0L : invoiceRepository.countByCreatedByAndStatusIn(username, WAREHOUSE_PENDING_STATUSES);
        long myReviewedReady = username.isBlank() ? 0L : invoiceRepository.countByCreatedByAndStatusIn(username, List.of("STOCK_ADJUSTED"));

        List<DashboardWorkspaceDto.HeldBillSummaryDto> recentHeld = username.isBlank()
                ? List.of()
                : invoiceRepository.findRecentHeldBillsByUser(username, PageRequest.of(0, 8))
                        .stream()
                        .map(this::toHeldBillSummary)
                        .toList();

        return DashboardWorkspaceDto.PosSection.builder()
                .myTodaySales(myTodaySales)
                .myTodayBillsCount(myTodayBills)
                .myMonthlySales(myMonthlySales)
                .myMonthlyBillsCount(myMonthlyBills)
                .myMonthlyReturns(myMonthlyReturns)
                .myRank(myRank)
                .totalRankedStaff(totalRankedStaff)
                .gapToNextRank(gapToNext)
                .leaderAmount(leaderAmount)
                .myCustomerCount(myCustomerCount)
                .myRangeMilestones(myRangeMilestones)
                .myTargetAchievementsCount(myTargetAchievements)
                .myDraftHeldCount(myDraftHeld)
                .myAwaitingWarehouseCount(myAwaitingWarehouse)
                .myReviewedReadyCount(myReviewedReady)
                .myRecentHeldBills(recentHeld)
                .topCustomers(topCustomers)
                .build();
    }

    private DashboardWorkspaceDto.StaffSection buildStaffSection() {
        boolean isAdmin = SecurityUtils.isAdministrator();
        java.util.Set<String> auth = SecurityUtils.getCurrentUserAuthorities();
        boolean canSeeWarehouseQueue = isAdmin || hasAny(auth, "ONHOLD_VIEW", "ONHOLD_CREATE", "ONHOLD_EDIT", "ONHOLD_DELETE", "SALES_CREATE", "SALES_EDIT");
        boolean canSeeSalesInvoices = isAdmin || hasAny(auth, "SALES_VIEW", "SALES_VIEW_ALL", "SALES_CREATE", "SALES_EDIT", "SALES_DELETE", "ONHOLD_VIEW", "ONHOLD_EDIT");
        boolean canSeeDelivery = isAdmin || hasAny(auth, "DELIVERY_VIEW", "DELIVERY_CREATE", "DELIVERY_EDIT", "DELIVERY_DELETE", "DELIVERY_MANAGE");
        boolean canSeeInventory = isAdmin || hasAny(auth, "INVENTORY_VIEW", "INVENTORY_CREATE", "INVENTORY_EDIT", "INVENTORY_DELETE", "INVENTORY_MANAGE", "INVENTORY_ADJUST", "PRODUCT_VIEW", "PRODUCT_CREATE", "PRODUCT_EDIT", "PRODUCT_DELETE", "PRODUCT_MANAGE");
        boolean canSeeGrn = isAdmin || hasAny(auth, "GRN_VIEW", "GRN_CREATE", "GRN_EDIT", "GRN_DELETE", "GRN_PROCESS");
        boolean canSeeUsers = isAdmin || hasAny(auth, "USER_VIEW", "USER_CREATE", "USER_EDIT", "USER_DELETE", "USER_MANAGE");

        Long awaitingWarehouse = canSeeWarehouseQueue ? invoiceRepository.countByStatusIn(WAREHOUSE_PENDING_STATUSES) : null;
        Long reviewedReady = canSeeSalesInvoices ? invoiceRepository.countByStatus("STOCK_ADJUSTED") : null;
        Long inTransitDeliveries = canSeeDelivery ? deliveryRepository.countByStatus("IN_TRANSIT") : null;
        Long scheduledDeliveries = canSeeDelivery
                ? (deliveryRepository.countByStatus("SCHEDULED") + deliveryRepository.countByStatus("RESCHEDULED"))
                : null;
        Long pendingDeliveryInvoices = canSeeDelivery ? invoiceRepository.countPendingDeliveryInvoices() : null;
        Long lowStockCount = canSeeInventory ? stockBalanceRepository.countLowStockAlerts(null) : null;
        Long pendingGrnDrafts = canSeeGrn ? grnRepository.countByStatus("DRAFT") : null;
        Long pendingApprovals = canSeeUsers ? userRepository.countByApprovalStatusAndDeletedAtIsNull("PENDING") : null;
        Long pendingPasswordResets = canSeeUsers ? userRepository.countByPasswordResetRequestedTrueAndDeletedAtIsNull() : null;

        List<DashboardWorkspaceDto.LowStockItemDto> lowStockItems = canSeeInventory
                ? stockBalanceRepository.findLowStockPreview(PageRequest.of(0, 5))
                        .stream()
                        .map(this::toLowStockItem)
                        .toList()
                : List.of();

        List<DashboardWorkspaceDto.StaffWorkItemDto> workItems = new ArrayList<>();
        if (canSeeWarehouseQueue) {
            List<Invoice> pendingBills = invoiceRepository.findRecentHeldBillsByStatuses(
                    WAREHOUSE_PENDING_STATUSES, PageRequest.of(0, 4));
            for (Invoice bill : pendingBills) {
                workItems.add(DashboardWorkspaceDto.StaffWorkItemDto.builder()
                        .category("Warehouse Review")
                        .reference(bill.getHeldNumber())
                        .title(bill.getCustomer() != null ? bill.getCustomer().getName() : "Customer Bill")
                        .subtitle("Submitted by " + (bill.getCreatedBy() != null ? bill.getCreatedBy() : "Staff"))
                        .status(bill.getStatus())
                        .targetView("invoicing")
                        .targetTab("hold-bills")
                        .build());
            }
        }
        if (canSeeDelivery && workItems.size() < 6) {
            List<Delivery> activeTrips = deliveryRepository.findByStatus("IN_TRANSIT");
            for (Delivery d : activeTrips.stream().limit(Math.max(0, 6 - workItems.size())).toList()) {
                workItems.add(DashboardWorkspaceDto.StaffWorkItemDto.builder()
                        .category("Delivery")
                        .reference(d.getDeliveryNumber())
                        .title(d.getRoute() != null ? d.getRoute().getRouteName() : (d.getVehicleNumber() != null ? d.getVehicleNumber() : "Active Trip"))
                        .subtitle(d.getScheduledDate() != null ? "Scheduled " + d.getScheduledDate() : "In transit")
                        .status(d.getStatus())
                        .targetView("delivery")
                        .targetTab("deliveries")
                        .build());
            }
        }

        return DashboardWorkspaceDto.StaffSection.builder()
                .awaitingWarehouseReviewCount(awaitingWarehouse)
                .reviewedReadyToInvoiceCount(reviewedReady)
                .inTransitDeliveriesCount(inTransitDeliveries)
                .scheduledDeliveriesCount(scheduledDeliveries)
                .pendingDeliveryInvoicesCount(pendingDeliveryInvoices)
                .lowStockCount(lowStockCount)
                .pendingGrnDraftsCount(pendingGrnDrafts)
                .pendingApprovalsCount(pendingApprovals)
                .pendingPasswordResetsCount(pendingPasswordResets)
                .lowStockItems(lowStockItems)
                .recentWorkItems(workItems)
                .build();
    }

    private DashboardWorkspaceDto.LowStockItemDto toLowStockItem(StockBalance sb) {
        return DashboardWorkspaceDto.LowStockItemDto.builder()
                .productId(sb.getProduct() != null ? sb.getProduct().getId() : null)
                .sku(sb.getProduct() != null ? sb.getProduct().getSku() : "")
                .productName(sb.getProduct() != null ? sb.getProduct().getName() : "Unknown Product")
                .warehouseName(sb.getWarehouse() != null ? sb.getWarehouse().getName() : "Main Warehouse")
                .quantity(zeroIfNull(sb.getQuantity()))
                .minStockLevel(sb.getProduct() != null && sb.getProduct().getMinStockLevel() != null
                        ? BigDecimal.valueOf(sb.getProduct().getMinStockLevel())
                        : BigDecimal.ZERO)
                .build();
    }

    private DashboardWorkspaceDto.HeldBillSummaryDto toHeldBillSummary(Invoice inv) {
        return DashboardWorkspaceDto.HeldBillSummaryDto.builder()
                .id(inv.getId())
                .heldNumber(inv.getHeldNumber() != null ? inv.getHeldNumber() : inv.getInvoiceNumber())
                .customerName(inv.getCustomer() != null ? inv.getCustomer().getName() : "Walk-in")
                .status(inv.getStatus())
                .netTotal(zeroIfNull(inv.getNetTotal()))
                .invoiceDate(inv.getInvoiceDate())
                .createdAt(inv.getCreatedAt())
                .build();
    }

    private static BigDecimal zeroIfNull(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }

    private static boolean hasAny(java.util.Set<String> authorities, String... required) {
        for (String perm : required) {
            if (authorities.contains(perm)) return true;
        }
        return false;
    }
}

