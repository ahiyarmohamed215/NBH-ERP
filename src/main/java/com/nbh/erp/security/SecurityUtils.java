package com.nbh.erp.security;

import com.nbh.erp.common.exception.BusinessException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Collection;
import java.util.Collections;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

public final class SecurityUtils {

    private SecurityUtils() {}

    public static Optional<String> getCurrentUsername() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated() || "anonymousUser".equals(authentication.getPrincipal())) {
            return Optional.empty();
        }
        return Optional.of(authentication.getName());
    }

    public static Optional<Long> getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof UserPrincipal principal) {
            return Optional.of(principal.getId());
        }
        return Optional.empty();
    }

    public static Optional<UserPrincipal> getCurrentUserPrincipal() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof UserPrincipal principal) {
            return Optional.of(principal);
        }
        return Optional.empty();
    }

    public static String getCurrentUserFullName() {
        return getCurrentUserPrincipal()
                .map(UserPrincipal::getFullName)
                .filter(name -> name != null && !name.isBlank())
                .orElseGet(() -> getCurrentUsername().orElse("System"));
    }

    public static Set<String> getCurrentUserAuthorities() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return Collections.emptySet();
        }
        Collection<? extends GrantedAuthority> authorities = authentication.getAuthorities();
        if (authorities == null) {
            return Collections.emptySet();
        }
        return authorities.stream()
                .map(GrantedAuthority::getAuthority)
                .collect(Collectors.toSet());
    }

    public static boolean hasRole(String roleName) {
        String target = roleName.startsWith("ROLE_") ? roleName : "ROLE_" + roleName;
        return getCurrentUserAuthorities().contains(target);
    }

    public static boolean hasAuthority(String authorityName) {
        return getCurrentUserAuthorities().contains(authorityName);
    }

    /** Shared read policy, including the reference records required by an assigned workflow. */
    public static boolean canRead(String module) {
        if (isAdministrator()) return true;
        Set<String> authorities = getCurrentUserAuthorities();
        String upper = module.toUpperCase(java.util.Locale.ROOT);
        if (java.util.stream.Stream.of(
                        upper + "_VIEW",
                        upper + "_CREATE",
                        upper + "_EDIT",
                        upper + "_DELETE",
                        upper + "_MANAGE",
                        upper + "_PROCESS")
                .anyMatch(authorities::contains)) return true;
        Set<String> references = switch (upper) {
            case "DASHBOARD" -> Set.of("DASHBOARD_VIEW", "DASHBOARD_ADMIN_VIEW", "DASHBOARD_POS_VIEW", "DASHBOARD_STAFF_VIEW", "INVENTORY_VIEW");
            case "ROLE" -> Set.of("USER_MANAGE");
            case "STAFF" -> Set.of(
                    "USER_VIEW", "USER_CREATE", "USER_EDIT", "USER_DELETE", "USER_MANAGE",
                    "CUSTOMER_VIEW", "CUSTOMER_CREATE", "CUSTOMER_EDIT", "CUSTOMER_DELETE", "CUSTOMER_MANAGE",
                    "CUSTOMER_TARGET_VIEW", "CUSTOMER_TARGET_CREATE", "CUSTOMER_TARGET_EDIT", "CUSTOMER_TARGET_DELETE", "CUSTOMER_TARGET_MANAGE",
                    "INVENTORY_VIEW", "INVENTORY_CREATE", "INVENTORY_EDIT", "INVENTORY_DELETE", "INVENTORY_MANAGE", "INVENTORY_ADJUST",
                    "SALES_CREATE", "SALES_VIEW_ALL", "ONHOLD_CREATE", "ONHOLD_EDIT", "SALES_PERFORMANCE_VIEW",
                    "DELIVERY_VIEW", "DELIVERY_CREATE", "DELIVERY_EDIT", "DELIVERY_DELETE", "DELIVERY_MANAGE"
            );
            case "PAYMENT" -> Set.of("PAYMENT_CREATE", "PAYMENT_EDIT", "PAYMENT_DELETE");
            case "QUOTATION" -> Set.of("QUOTATION_VIEW", "QUOTATION_CREATE", "QUOTATION_EDIT", "QUOTATION_DELETE", "QUOTATION_MANAGE", "SALES_CREATE", "SALES_VIEW_ALL");
            case "SALES_RETURN" -> Set.of("SALES_RETURN", "SALES_RETURN_VIEW", "SALES_RETURN_CREATE", "SALES_RETURN_EDIT", "SALES_RETURN_DELETE");
            case "SALES_PERFORMANCE" -> Set.of("SALES_PERFORMANCE_VIEW", "SALES_VIEW_ALL", "SALES_VIEW", "USER_VIEW", "USER_MANAGE");
            case "ONHOLD" -> Set.of("ONHOLD_VIEW", "ONHOLD_CREATE", "ONHOLD_EDIT", "ONHOLD_DELETE", "SALES_CREATE", "SALES_EDIT", "SALES_VIEW", "SALES_VIEW_ALL");
            case "SALES" -> Set.of(
                    "SALES_VIEW_ALL", "SALES_CREATE", "SALES_EDIT", "SALES_DELETE", "SALES_RETURN", "SALES_RETURN_VIEW",
                    "SALES_RETURN_CREATE", "SALES_RETURN_EDIT", "SALES_RETURN_DELETE", "SALES_VOID",
                    "ONHOLD_VIEW", "ONHOLD_CREATE", "ONHOLD_EDIT", "ONHOLD_DELETE",
                    "SALES_PERFORMANCE_VIEW", "PAYMENT_CREATE", "DELIVERY_VIEW", "DELIVERY_MANAGE"
            );
            case "PRODUCT", "BRAND", "CATEGORY" -> Set.of(
                    "PRODUCT_VIEW", "PRODUCT_CREATE", "PRODUCT_EDIT", "PRODUCT_DELETE", "PRODUCT_MANAGE",
                    "INVENTORY_VIEW", "INVENTORY_CREATE", "INVENTORY_EDIT", "INVENTORY_DELETE", "INVENTORY_MANAGE", "INVENTORY_ADJUST",
                    "GRN_PROCESS", "GRN_CREATE", "GRN_EDIT", "GTN_PROCESS", "GTN_CREATE", "GTN_EDIT", "PRN_PROCESS", "PRN_CREATE", "PRN_EDIT",
                    "SALES_CREATE", "ONHOLD_CREATE", "ONHOLD_EDIT", "QUOTATION_MANAGE", "QUOTATION_CREATE", "QUOTATION_EDIT"
            );
            case "WAREHOUSE", "INVENTORY" -> Set.of(
                    "INVENTORY_VIEW", "INVENTORY_CREATE", "INVENTORY_EDIT", "INVENTORY_DELETE", "INVENTORY_MANAGE", "INVENTORY_ADJUST",
                    "GRN_PROCESS", "GRN_CREATE", "GRN_EDIT", "GTN_PROCESS", "GTN_CREATE", "GTN_EDIT", "PRN_PROCESS", "PRN_CREATE", "PRN_EDIT",
                    "SALES_CREATE", "ONHOLD_CREATE", "ONHOLD_EDIT", "QUOTATION_MANAGE", "QUOTATION_CREATE", "QUOTATION_EDIT",
                    "DELIVERY_VIEW", "DELIVERY_CREATE", "DELIVERY_EDIT", "DELIVERY_MANAGE"
            );
            case "SUPPLIER" -> Set.of("GRN_VIEW", "GRN_CREATE", "GRN_EDIT", "GRN_PROCESS", "PRN_VIEW", "PRN_CREATE", "PRN_EDIT", "PRN_PROCESS");
            case "CUSTOMER" -> Set.of(
                    "SALES_CREATE", "ONHOLD_CREATE", "ONHOLD_EDIT", "ONHOLD_VIEW",
                    "QUOTATION_VIEW", "QUOTATION_CREATE", "QUOTATION_EDIT", "QUOTATION_MANAGE",
                    "SALES_RETURN", "SALES_RETURN_VIEW", "SALES_RETURN_CREATE",
                    "PAYMENT_CREATE", "PAYMENT_VIEW",
                    "DELIVERY_VIEW", "DELIVERY_CREATE", "DELIVERY_EDIT", "DELIVERY_MANAGE",
                    "CUSTOMER_TARGET_VIEW", "CUSTOMER_TARGET_CREATE", "CUSTOMER_TARGET_EDIT", "CUSTOMER_TARGET_MANAGE"
            );
            case "CUSTOMER_TARGET" -> Set.of("CUSTOMER_VIEW", "CUSTOMER_MANAGE", "SALES_CREATE", "ONHOLD_CREATE");
            case "GRN" -> Set.of("PRN_PROCESS", "PRN_CREATE", "PRN_EDIT");
            case "STOCK_ADJUSTMENT" -> Set.of("INVENTORY_VIEW", "INVENTORY_CREATE", "INVENTORY_EDIT", "INVENTORY_DELETE", "INVENTORY_MANAGE", "INVENTORY_ADJUST");
            default -> Set.of();
        };
        return references.stream().anyMatch(authorities::contains);
    }

    public static boolean canCreate(String module) {
        if (isAdministrator()) return true;
        Set<String> authorities = getCurrentUserAuthorities();
        if (authorities.isEmpty() || module == null || module.isBlank()) return false;
        String upper = module.toUpperCase(java.util.Locale.ROOT);
        if (authorities.contains(upper + "_CREATE") || authorities.contains(upper + "_MANAGE") || authorities.contains(upper + "_PROCESS")) {
            return true;
        }
        Set<String> aliases = switch (upper) {
            case "ROLE" -> Set.of("USER_MANAGE");
            case "CUSTOMER_TARGET" -> Set.of("CUSTOMER_MANAGE");
            case "INVENTORY", "STOCK_ADJUSTMENT" -> Set.of("INVENTORY_ADJUST");
            case "ONHOLD" -> Set.of("SALES_CREATE");
            case "SALES_RETURN" -> Set.of("SALES_RETURN");
            case "QUOTATION" -> Set.of("QUOTATION_MANAGE");
            case "BRAND", "CATEGORY" -> Set.of("PRODUCT_MANAGE");
            default -> Set.of();
        };
        return aliases.stream().anyMatch(authorities::contains);
    }

    public static boolean canDelete(String module) {
        if (isAdministrator()) return true;
        Set<String> authorities = getCurrentUserAuthorities();
        if (authorities.isEmpty() || module == null || module.isBlank()) return false;
        String upper = module.toUpperCase(java.util.Locale.ROOT);
        if (authorities.contains(upper + "_DELETE") || authorities.contains(upper + "_MANAGE") || authorities.contains(upper + "_PROCESS")) {
            return true;
        }
        Set<String> aliases = switch (upper) {
            case "ROLE" -> Set.of("USER_MANAGE");
            case "CUSTOMER_TARGET" -> Set.of("CUSTOMER_MANAGE");
            case "INVENTORY", "STOCK_ADJUSTMENT" -> Set.of("INVENTORY_ADJUST");
            case "SALES" -> Set.of("SALES_VOID");
            case "ONHOLD" -> Set.of("SALES_CREATE", "SALES_EDIT", "SALES_DELETE");
            case "SALES_RETURN" -> Set.of("SALES_RETURN", "SALES_VOID");
            case "QUOTATION" -> Set.of("QUOTATION_MANAGE");
            case "PAYMENT" -> Set.of("PAYMENT_CREATE");
            case "BRAND", "CATEGORY" -> Set.of("PRODUCT_MANAGE");
            default -> Set.of();
        };
        return aliases.stream().anyMatch(authorities::contains);
    }

    public static java.util.List<String> getAllowedDashboards() {
        if (isAdministrator()) {
            return java.util.List.of("ADMIN", "POS", "STAFF");
        }
        Set<String> authorities = getCurrentUserAuthorities();
        java.util.List<String> allowed = new java.util.ArrayList<>();
        if (authorities.contains("DASHBOARD_ADMIN_VIEW") || authorities.contains("DASHBOARD_VIEW")) {
            allowed.add("ADMIN");
        }
        if (authorities.contains("DASHBOARD_POS_VIEW")) {
            allowed.add("POS");
        }
        if (authorities.contains("DASHBOARD_STAFF_VIEW")) {
            allowed.add("STAFF");
        }
        return allowed;
    }

    public static boolean canViewDashboard(String type) {
        if (type == null || type.isBlank()) return !getAllowedDashboards().isEmpty();
        return getAllowedDashboards().contains(type.trim().toUpperCase(java.util.Locale.ROOT));
    }

    /**
     * Determines whether the current authenticated staff member has permission to edit records.
     * Administrators have full access; other staff need the module's write permission.
     */
    public static boolean canEdit(String module) {
        Set<String> authorities = getCurrentUserAuthorities();
        if (authorities.isEmpty()) {
            return false;
        }

        // Super Admin or Admin can always edit
        if (isAdministrator()) {
            return true;
        }

        // Module-specific edit authorities
        if (module != null && !module.isBlank()) {
            String upper = module.toUpperCase(java.util.Locale.ROOT);
            if (authorities.contains(upper + "_MANAGE") || authorities.contains(upper + "_EDIT") || authorities.contains(upper + "_PROCESS")) {
                return true;
            }
        }

        Set<String> aliases = switch (module == null ? "" : module.toUpperCase(java.util.Locale.ROOT)) {
            case "ROLE" -> Set.of("USER_MANAGE");
            case "CUSTOMER_TARGET" -> Set.of("CUSTOMER_MANAGE");
            case "INVENTORY", "STOCK_ADJUSTMENT" -> Set.of("INVENTORY_ADJUST");
            case "PAYMENT" -> Set.of("PAYMENT_CREATE");
            case "QUOTATION" -> Set.of("QUOTATION_MANAGE", "QUOTATION_EDIT");
            case "ONHOLD" -> Set.of("SALES_EDIT", "SALES_CREATE");
            case "SALES_RETURN" -> Set.of("SALES_RETURN");
            case "BRAND", "CATEGORY" -> Set.of("PRODUCT_MANAGE");
            default -> Set.of();
        };
        return aliases.stream().anyMatch(authorities::contains);
    }

    /**
     * Determines whether the current authenticated user can view cost prices and valuations.
     * Authorized staff include:
     * - Privileged roles: ROLE_SUPER_ADMIN, ROLE_ADMIN, ROLE_MANAGER, ROLE_DIRECTOR
     * - Role allocation permissions: INVENTORY_COST_VIEW, INVENTORY_MANAGE, PRODUCT_MANAGE, GRN_PROCESS, PRN_PROCESS
     */
    public static boolean canViewCostPrice() {
        Set<String> authorities = getCurrentUserAuthorities();
        if (authorities.isEmpty()) {
            return false;
        }

        return authorities.contains("ROLE_SUPER_ADMIN")
                || authorities.contains("ROLE_ADMIN")
                || authorities.contains("ROLE_MANAGER")
                || authorities.contains("ROLE_DIRECTOR")
                || authorities.contains("INVENTORY_COST_VIEW")
                || authorities.contains("INVENTORY_MANAGE")
                || authorities.contains("PRODUCT_MANAGE")
                || authorities.contains("GRN_PROCESS")
                || authorities.contains("PRN_PROCESS");
    }

    /**
     * Enforces edit permission. Throws AccessDeniedException if the user is not authorized.
     */
    public static void enforceCanEdit(String module, String recordName) {
        if (!canEdit(module)) {
            String staff = getCurrentUsername().orElse("Current user");
            throw new AccessDeniedException(
                    "Access Denied: Staff member '" + staff + "' does not have permission to edit " +
                    (recordName != null ? recordName : "records") +
                    ". Only authorized management personnel can edit existing records in NBH ERP."
            );
        }
    }

    /**
     * Enforces ERP compliance rule: records cannot be deleted once created.
     */
    public static void enforceNoDelete(String entityName, Object entityId) {
        throw new BusinessException(
                "Permanent deletion of " + entityName + (entityId != null ? " (ID: " + entityId + ")" : "") +
                " is strictly prohibited in NBH ERP. Once added, records are preserved for audit and compliance. " +
                "Please deactivate or change the record status instead."
        );
    }

    public static boolean isSuperAdmin() {
        Set<String> authorities = getCurrentUserAuthorities();
        return authorities.contains("ROLE_SUPER_ADMIN") || authorities.contains("SUPER_ADMIN");
    }

    public static boolean isSuperAdmin(com.nbh.erp.user.entity.User user) {
        if (user == null) return false;
        if (user.getRoles() != null) {
            return user.getRoles().stream().anyMatch(r -> r != null && "ACTIVE".equals(r.getStatus()) &&
                    ("ROLE_SUPER_ADMIN".equalsIgnoreCase(r.getName()) || "SUPER_ADMIN".equalsIgnoreCase(r.getName())));
        }
        return false;
    }

    public static boolean isAdministrator() { return isSuperAdmin() || hasRole("ADMIN") || hasRole("SUPER_ADMIN"); }
    public static void requirePermission(String permission) {
        if (!isAdministrator() && !hasAuthority(permission)) throw new AccessDeniedException("Missing permission: " + permission);
    }
    public static void checkRoleGrant(com.nbh.erp.role.entity.Role role) {
        if (hasRole("SUPER_ADMIN") || isSuperAdmin()) return;
        String roleName=role.getName().trim().toUpperCase(java.util.Locale.ROOT).replaceFirst("^ROLE_", "");
        if ("SUPER_ADMIN".equals(roleName)) throw new AccessDeniedException("Only a super administrator can grant this role");
        if (hasRole("ADMIN")) return;
        if (java.util.Set.of("ADMIN", "MANAGER", "DIRECTOR").contains(roleName) ||
            !role.getPermissions().stream().allMatch(p -> hasAuthority(p.getName())))
            throw new AccessDeniedException("Cannot grant privileges beyond your own");
    }
    public static void protectUser(com.nbh.erp.user.entity.User user) {
        if (isSuperAdmin(user) && !isSuperAdmin()) {
            throw new AccessDeniedException("Only a Super Administrator can manage Super Administrator accounts");
        }
        user.getRoles().forEach(SecurityUtils::checkRoleGrant);
    }
    public static void checkPermissionGrant(java.util.Collection<String> permissions) {
        if (isAdministrator() || permissions == null) return;
        if (!permissions.stream().allMatch(SecurityUtils::hasAuthority)) throw new AccessDeniedException("Cannot grant privileges beyond your own");
    }
}
