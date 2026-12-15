package com.nbh.erp.config;

import com.nbh.erp.role.entity.Permission;
import com.nbh.erp.role.entity.Role;
import com.nbh.erp.role.repository.PermissionRepository;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Component
@RequiredArgsConstructor
public class DataInitializer implements ApplicationRunner {

    private final PermissionRepository permissionRepository;
    private final RoleRepository roleRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final com.nbh.erp.delivery.service.VehicleService vehicleService;
    private final com.nbh.erp.delivery.service.DeliveryRouteService deliveryRouteService;
    private final javax.sql.DataSource dataSource;

    @Value("${app.security.initial-admin.enabled:false}")
    private boolean initialAdminEnabled;

    @Value("${app.security.initial-admin.username:admin}")
    private String adminUsername;

    @Value("${app.security.initial-admin.password:}")
    private String adminPassword;

    @Value("${app.security.initial-admin.email:admin@nbh.com}")
    private String adminEmail;

    @Override
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public void run(ApplicationArguments args) {
        log.info("Checking system authorization & permissions initialization...");
        ensureLegacyUserColumnsHaveDefaults();

        // Remove retired supplier payment permission if previously present
        permissionRepository.findByName("SUPPLIER_PAYMENT_MANAGE").ifPresent(p -> {
            roleRepository.findAll().forEach(r -> {
                if (r.getPermissions().remove(p)) {
                    roleRepository.save(r);
                }
            });
            permissionRepository.delete(p);
            log.info("Retired and removed SUPPLIER_PAYMENT_MANAGE permission from system.");
        });

        // 1. Seed system permissions (required for @PreAuthorize and frontend Role permission builder)
        Map<String, Permission> permissionMap = seedPermissions();


        // 2. Seed only Super Admin and Enterprise Admin roles with all permissions
        Set<Permission> allPermissions = new HashSet<>(permissionMap.values());
        Role superAdminRole = seedRole("ROLE_SUPER_ADMIN", "Full unrestricted access across all ERP features", allPermissions);
        Role adminRole = seedRole("ROLE_ADMIN", "Enterprise Administrator with all management permissions", allPermissions);

        // 3. Explicit, first-account-only bootstrap. Existing security decisions are retained.
        if (initialAdminEnabled) {
            seedSuperAdminUser(superAdminRole, adminRole);
        } else {
            log.info("Initial super admin user creation is disabled via configuration (initial-admin.enabled=false).");
        }

        // 4. Seed initial distribution fleet vehicles and routes
        vehicleService.seedDefaultVehiclesIfEmpty();
        deliveryRouteService.seedDefaultRoutesIfEmpty();

        log.info("System initialization completed successfully.");
    }

    private record PermItem(String module, String name, String description) {}

    private Map<String, Permission> seedPermissions() {
        List<PermItem> defs = List.of(
                // 3 Role-Assignable Dashboards (+ legacy DASHBOARD_VIEW alias)
                new PermItem("DASHBOARD", "DASHBOARD_ADMIN_VIEW", "View Admin Dashboard with revenue, balances, inventory valuation, staff performance, and approvals"),
                new PermItem("DASHBOARD", "DASHBOARD_POS_VIEW", "View POS Users Dashboard with personal sales, rank, held bills, and quick POS launch"),
                new PermItem("DASHBOARD", "DASHBOARD_STAFF_VIEW", "View Staff Common Dashboard with role-scoped operational queues and shortcuts"),
                new PermItem("DASHBOARD", "DASHBOARD_VIEW", "View management dashboard and KPI metrics (legacy Admin Dashboard alias)"),

                // Employees & Roles (CRUD + legacy MANAGE)
                new PermItem("USER", "USER_VIEW", "View employee accounts and profiles"),
                new PermItem("USER", "USER_CREATE", "Create new employee accounts and drafts"),
                new PermItem("USER", "USER_EDIT", "Edit employee details, approve accounts, and process password resets"),
                new PermItem("USER", "USER_DELETE", "Deactivate, reject, or delete employee accounts"),
                new PermItem("USER", "USER_MANAGE", "Create, edit, approve, and deactivate system users"),
                new PermItem("ROLE", "ROLE_VIEW", "View roles and assigned permissions"),
                new PermItem("ROLE", "ROLE_CREATE", "Create new employee roles"),
                new PermItem("ROLE", "ROLE_EDIT", "Edit existing roles, staff assignments, and permissions"),
                new PermItem("ROLE", "ROLE_DELETE", "Deactivate or delete employee roles"),
                new PermItem("ROLE", "ROLE_MANAGE", "Create and modify roles and permission sets"),

                // Warehouses, Products, Brands, Categories (CRUD + legacy MANAGE)
                new PermItem("WAREHOUSE", "WAREHOUSE_VIEW", "View warehouse facilities and locations"),
                new PermItem("WAREHOUSE", "WAREHOUSE_CREATE", "Create new warehouses"),
                new PermItem("WAREHOUSE", "WAREHOUSE_EDIT", "Edit warehouse details and status"),
                new PermItem("WAREHOUSE", "WAREHOUSE_DELETE", "Deactivate or delete warehouses"),
                new PermItem("WAREHOUSE", "WAREHOUSE_MANAGE", "Create and manage warehouses"),
                new PermItem("PRODUCT", "PRODUCT_VIEW", "View product catalog, pricing, and specs"),
                new PermItem("PRODUCT", "PRODUCT_CREATE", "Create new catalog products"),
                new PermItem("PRODUCT", "PRODUCT_EDIT", "Edit product pricing, details, and status"),
                new PermItem("PRODUCT", "PRODUCT_DELETE", "Deactivate or delete products"),
                new PermItem("PRODUCT", "PRODUCT_MANAGE", "Create, edit, and deactivate products"),
                new PermItem("BRAND", "BRAND_VIEW", "View product brand listings"),
                new PermItem("BRAND", "BRAND_CREATE", "Create new product brands"),
                new PermItem("BRAND", "BRAND_EDIT", "Edit product brands"),
                new PermItem("BRAND", "BRAND_DELETE", "Deactivate or delete product brands"),
                new PermItem("BRAND", "BRAND_MANAGE", "Create, edit, and manage product brands"),
                new PermItem("CATEGORY", "CATEGORY_VIEW", "View product categories"),
                new PermItem("CATEGORY", "CATEGORY_CREATE", "Create new product categories"),
                new PermItem("CATEGORY", "CATEGORY_EDIT", "Edit product categories"),
                new PermItem("CATEGORY", "CATEGORY_DELETE", "Deactivate or delete product categories"),
                new PermItem("CATEGORY", "CATEGORY_MANAGE", "Create and manage categories"),

                // Suppliers & Purchasing (CRUD + legacy MANAGE/PROCESS)
                new PermItem("SUPPLIER", "SUPPLIER_VIEW", "View supplier records and contacts"),
                new PermItem("SUPPLIER", "SUPPLIER_CREATE", "Create new suppliers and purchase orders"),
                new PermItem("SUPPLIER", "SUPPLIER_EDIT", "Edit supplier details and status"),
                new PermItem("SUPPLIER", "SUPPLIER_DELETE", "Deactivate or delete suppliers"),
                new PermItem("SUPPLIER", "SUPPLIER_MANAGE", "Create and manage suppliers"),
                new PermItem("GRN", "GRN_VIEW", "View Goods Received Notes from suppliers"),
                new PermItem("GRN", "GRN_CREATE", "Create new Goods Received Notes"),
                new PermItem("GRN", "GRN_EDIT", "Edit and process Goods Received Notes"),
                new PermItem("GRN", "GRN_DELETE", "Cancel or delete Goods Received Notes"),
                new PermItem("GRN", "GRN_PROCESS", "Create and process incoming GRNs into stock"),
                new PermItem("GTN", "GTN_VIEW", "View Goods Transfer Notes between warehouses"),
                new PermItem("GTN", "GTN_CREATE", "Create inter-warehouse Goods Transfer Notes"),
                new PermItem("GTN", "GTN_EDIT", "Edit, dispatch, and receive Goods Transfer Notes"),
                new PermItem("GTN", "GTN_DELETE", "Cancel or delete Goods Transfer Notes"),
                new PermItem("GTN", "GTN_PROCESS", "Process inter-warehouse inventory transfers"),
                new PermItem("PRN", "PRN_VIEW", "View Purchase Return Notes to suppliers"),
                new PermItem("PRN", "PRN_CREATE", "Create Purchase Return Notes"),
                new PermItem("PRN", "PRN_EDIT", "Edit and process Purchase Return Notes"),
                new PermItem("PRN", "PRN_DELETE", "Cancel or delete Purchase Return Notes"),
                new PermItem("PRN", "PRN_PROCESS", "Process returns and decrease stock to suppliers"),

                // Customers & Targets (CRUD + legacy MANAGE)
                new PermItem("CUSTOMER", "CUSTOMER_VIEW", "View customer master and credit limits"),
                new PermItem("CUSTOMER", "CUSTOMER_CREATE", "Create new customers and customer groups"),
                new PermItem("CUSTOMER", "CUSTOMER_EDIT", "Edit customer profiles and credit limits"),
                new PermItem("CUSTOMER", "CUSTOMER_DELETE", "Deactivate or delete customers"),
                new PermItem("CUSTOMER", "CUSTOMER_MANAGE", "Create, edit, and manage customers"),
                new PermItem("CUSTOMER", "CUSTOMER_TARGET_VIEW", "View customer sales targets and discount ranges"),
                new PermItem("CUSTOMER", "CUSTOMER_TARGET_CREATE", "Create customer sales targets and ranges"),
                new PermItem("CUSTOMER", "CUSTOMER_TARGET_EDIT", "Edit customer sales targets and ranges"),
                new PermItem("CUSTOMER", "CUSTOMER_TARGET_DELETE", "Delete customer sales targets and ranges"),
                new PermItem("CUSTOMER", "CUSTOMER_TARGET_MANAGE", "Create and configure customer sales targets and discount ranges"),

                // Inventory (CRUD + legacy MANAGE/ADJUST)
                new PermItem("INVENTORY", "INVENTORY_VIEW", "View stock balances across warehouses"),
                new PermItem("INVENTORY", "INVENTORY_CREATE", "Create stock adjustments and POS stock allocations"),
                new PermItem("INVENTORY", "INVENTORY_EDIT", "Edit and approve stock adjustments and quotas"),
                new PermItem("INVENTORY", "INVENTORY_DELETE", "Cancel or delete stock adjustments and quotas"),
                new PermItem("INVENTORY", "INVENTORY_MANAGE", "Manage inventory movements and stocks"),
                new PermItem("INVENTORY", "INVENTORY_ADJUST", "Perform and approve stock count adjustments"),
                new PermItem("INVENTORY", "INVENTORY_COST_VIEW", "View inventory and product cost prices"),

                // Sales — Invoices (CRUD + legacy VOID/VIEW_ALL)
                new PermItem("SALES", "SALES_VIEW", "View sales invoices and transaction histories"),
                new PermItem("SALES", "SALES_VIEW_ALL", "View sales invoices across all branches and cashiers"),
                new PermItem("SALES", "SALES_CREATE", "Create sales invoices and issue POS bills"),
                new PermItem("SALES", "SALES_EDIT", "Edit sales invoices and invoice notes"),
                new PermItem("SALES", "SALES_DELETE", "Cancel or void sales invoices"),
                new PermItem("SALES", "SALES_VOID", "Void completed invoices and restore inventory"),

                // Sales — Onhold Bills & POS (CRUD)
                new PermItem("ONHOLD", "ONHOLD_VIEW", "View POS onhold bills and warehouse review queue"),
                new PermItem("ONHOLD", "ONHOLD_CREATE", "Open POS and create onhold bills"),
                new PermItem("ONHOLD", "ONHOLD_EDIT", "Edit onhold bills and perform warehouse stock review"),
                new PermItem("ONHOLD", "ONHOLD_DELETE", "Cancel or discard onhold bills"),

                // Sales — Sales Returns (CRUD + legacy SALES_RETURN)
                new PermItem("SALES_RETURN", "SALES_RETURN_VIEW", "View customer sales returns and credit notes"),
                new PermItem("SALES_RETURN", "SALES_RETURN_CREATE", "Create customer sales returns and drafts"),
                new PermItem("SALES_RETURN", "SALES_RETURN_EDIT", "Edit sales return drafts and credit records"),
                new PermItem("SALES_RETURN", "SALES_RETURN_DELETE", "Cancel or void customer sales returns"),
                new PermItem("SALES_RETURN", "SALES_RETURN", "Process customer returns and issue credit notes"),

                // Sales — Quotations (CRUD + legacy QUOTATION_MANAGE)
                new PermItem("QUOTATION", "QUOTATION_VIEW", "View customer sales quotations"),
                new PermItem("QUOTATION", "QUOTATION_CREATE", "Create customer quotations and drafts"),
                new PermItem("QUOTATION", "QUOTATION_EDIT", "Edit draft and active quotations"),
                new PermItem("QUOTATION", "QUOTATION_DELETE", "Cancel or delete customer quotations"),
                new PermItem("QUOTATION", "QUOTATION_MANAGE", "Create, edit, delete, and convert quotations to invoices"),

                // Sales — Staff Performance
                new PermItem("SALES_PERFORMANCE", "SALES_PERFORMANCE_VIEW", "View staff sales performance leaderboard and return summaries"),

                // Payments (CRUD + legacy CREATE)
                new PermItem("PAYMENT", "PAYMENT_VIEW", "View payment receipts, outstanding and advance balances"),
                new PermItem("PAYMENT", "PAYMENT_CREATE", "Record customer payments, advances, and refunds"),
                new PermItem("PAYMENT", "PAYMENT_EDIT", "Edit and allocate customer payment records"),
                new PermItem("PAYMENT", "PAYMENT_DELETE", "Void or cancel payment records"),

                // Delivery (CRUD + legacy MANAGE)
                new PermItem("DELIVERY", "DELIVERY_VIEW", "View delivery trips, dispatches, routes, and vehicles"),
                new PermItem("DELIVERY", "DELIVERY_CREATE", "Create delivery trips, routes, and vehicles"),
                new PermItem("DELIVERY", "DELIVERY_EDIT", "Edit, dispatch, complete, and manage deliveries"),
                new PermItem("DELIVERY", "DELIVERY_DELETE", "Cancel or delete delivery trips, routes, and vehicles"),
                new PermItem("DELIVERY", "DELIVERY_MANAGE", "Create, dispatch, deliver, and cancel delivery trips and routes"),

                // Reports
                new PermItem("REPORT", "REPORT_VIEW", "View Reports menu and business reports (Day Summary, Performance, Sales, Returns, Discounts, Delivery, Balances, Stock)"),

                // Audit
                new PermItem("AUDIT", "AUDIT_VIEW", "View system security and data change audit logs")
        );

        Map<String, Permission> permissionMap = new HashMap<>();

        for (PermItem perm : defs) {
            Permission p = permissionRepository.findByName(perm.name())
                    .map(existing -> {
                        boolean dirty = false;
                        if (!Objects.equals(existing.getModule(), perm.module())) {
                            existing.setModule(perm.module());
                            dirty = true;
                        }
                        if (!Objects.equals(existing.getDescription(), perm.description())) {
                            existing.setDescription(perm.description());
                            dirty = true;
                        }
                        if (dirty) {
                            existing.setUpdatedAt(LocalDateTime.now());
                            return permissionRepository.save(existing);
                        }
                        return existing;
                    })
                    .orElseGet(() -> permissionRepository.save(
                            Permission.builder()
                                    .name(perm.name())
                                    .module(perm.module())
                                    .description(perm.description())
                                    .createdAt(LocalDateTime.now())
                                    .updatedAt(LocalDateTime.now())
                                    .build()
                    ));
            permissionMap.put(perm.name(), p);
        }

        return permissionMap;
    }

    private Role seedRole(String roleName, String description, Set<Permission> permissions) {
        Role role = roleRepository.findByName(roleName).orElse(null);
        if (role == null) {
            role = Role.builder()
                    .name(roleName)
                    .description(description)
                    .permissions(new HashSet<>(permissions))
                    .createdAt(LocalDateTime.now())
                    .updatedAt(LocalDateTime.now())
                    .build();
            role = roleRepository.save(role);
            log.info("Initialized system role: {}", roleName);
        } else if (role.getPermissions() != null && role.getPermissions().addAll(permissions)) {
            role.setUpdatedAt(LocalDateTime.now());
            role = roleRepository.save(role);
            log.info("Synchronized newly added system permissions for role: {}", roleName);
        }
        return role;
    }

    private void seedSuperAdminUser(Role superAdminRole, Role adminRole) {
        // Serialize concurrent explicit bootstraps. READ_COMMITTED makes the count
        // observe the preceding bootstrap's commit after acquiring this row lock.
        roleRepository.findByIdForUpdate(superAdminRole.getId())
                .orElseThrow(() -> new IllegalStateException("Bootstrap role is unavailable"));
        // Includes inactive and soft-deleted accounts: startup is not account recovery.
        if (userRepository.count() != 0) {
            log.warn("Initial administrator bootstrap skipped because user accounts already exist.");
            return;
        }
        com.nbh.erp.common.validation.PasswordValidator.validate(adminPassword, adminUsername, adminEmail);
        if (adminPassword.length() < 12) throw new IllegalStateException("INITIAL_ADMIN_PASSWORD must contain at least 12 characters");
        Set<Role> roles = new HashSet<>();
        roles.add(superAdminRole);
        roles.add(adminRole);

        User superAdmin = User.builder()
                .username(adminUsername)
                .password(passwordEncoder.encode(adminPassword))
                .email(adminEmail)
                .fullName("System Super Administrator")
                .phone("+94 11 000 0000")
                .employeeCode("ADM-001")
                .commissionRate(java.math.BigDecimal.ZERO)
                .approvalStatus("APPROVED")
                .isActive(true)
                .roles(roles)
                .build();

        userRepository.save(superAdmin);
        log.info("Initialized default Super Admin user: '{}' with full ERP privileges.", adminUsername);
    }

    private void ensureLegacyUserColumnsHaveDefaults() {
        if (dataSource == null) return;
        try (java.sql.Connection conn = dataSource.getConnection()) {
            java.sql.DatabaseMetaData meta = conn.getMetaData();
            try (java.sql.ResultSet rs = meta.getColumns(conn.getCatalog(), null, "users", "failed_login_attempts")) {
                if (rs.next()) {
                    try (java.sql.Statement stmt = conn.createStatement()) {
                        stmt.execute("ALTER TABLE users ALTER COLUMN failed_login_attempts SET DEFAULT 0");
                    } catch (Exception ignored) {}
                }
            }
            try (java.sql.ResultSet rs = meta.getColumns(conn.getCatalog(), null, "users", "locked")) {
                if (rs.next()) {
                    try (java.sql.Statement stmt = conn.createStatement()) {
                        stmt.execute("ALTER TABLE users ALTER COLUMN locked SET DEFAULT 0");
                    } catch (Exception ignored) {}
                }
            }
        } catch (Exception ex) {
            log.debug("Database column check skipped: {}", ex.getMessage());
        }
    }
}
