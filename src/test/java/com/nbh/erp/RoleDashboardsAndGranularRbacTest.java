package com.nbh.erp;

import com.nbh.erp.role.entity.Permission;
import com.nbh.erp.role.entity.Role;
import com.nbh.erp.role.repository.PermissionRepository;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.security.UserPrincipal;
import com.nbh.erp.security.jwt.JwtTokenProvider;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class RoleDashboardsAndGranularRbacTest {

    @Autowired private MockMvc mvc;
    @Autowired private PermissionRepository permissionRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JwtTokenProvider tokenProvider;

    private String tokenFor(String username, String roleName, List<String> permNames) {
        Set<Permission> perms = new HashSet<>();
        for (String name : permNames) {
            Permission p = permissionRepository.findByName(name)
                    .orElseGet(() -> permissionRepository.save(Permission.builder().name(name).module("TEST").build()));
            perms.add(p);
        }
        Role role = roleRepository.save(Role.builder()
                .name(roleName)
                .description("Test role " + roleName)
                .status("ACTIVE")
                .permissions(perms)
                .build());
        User user = userRepository.save(User.builder()
                .username(username)
                .email(username + "@nbh.test")
                .fullName("Test " + username)
                .password(passwordEncoder.encode("Password123!"))
                .isActive(true)
                .approvalStatus("APPROVED")
                .tokenVersion(0L)
                .roles(new HashSet<>(Set.of(role)))
                .build());
        UserPrincipal principal = UserPrincipal.create(user);
        UsernamePasswordAuthenticationToken auth =
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
        return tokenProvider.generateAccessToken(auth);
    }

    @Test
    @DisplayName("DataInitializer seeds all 3 dashboard permissions and granular Sales CRUD permissions")
    void seedsDashboardAndGranularCrudPermissions() {
        List<String> expected = List.of(
                "DASHBOARD_ADMIN_VIEW",
                "DASHBOARD_POS_VIEW",
                "DASHBOARD_STAFF_VIEW",
                "SALES_VIEW", "SALES_CREATE", "SALES_EDIT", "SALES_DELETE",
                "ONHOLD_VIEW", "ONHOLD_CREATE", "ONHOLD_EDIT", "ONHOLD_DELETE",
                "SALES_RETURN_VIEW", "SALES_RETURN_CREATE", "SALES_RETURN_EDIT", "SALES_RETURN_DELETE",
                "QUOTATION_VIEW", "QUOTATION_CREATE", "QUOTATION_EDIT", "QUOTATION_DELETE",
                "SALES_PERFORMANCE_VIEW"
        );
        for (String perm : expected) {
            assertTrue(permissionRepository.findByName(perm).isPresent(), "Expected seeded permission: " + perm);
        }
    }

    @Test
    @DisplayName("Dashboard workspace enforces Admin, POS, and Staff role isolation")
    void dashboardWorkspaceRoleIsolation() throws Exception {
        // 1. Admin gets all 3 dashboards and can switch across ADMIN, POS, STAFF
        String adminToken = tokenFor("dash_admin_1", "ROLE_ADMIN_TEST_WRAPPER", List.of("DASHBOARD_ADMIN_VIEW", "DASHBOARD_POS_VIEW", "DASHBOARD_STAFF_VIEW"));
        mvc.perform(get("/api/v1/dashboard/workspace")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeDashboard").value("ADMIN"))
                .andExpect(jsonPath("$.data.allowedDashboards.length()").value(3))
                .andExpect(jsonPath("$.data.admin.todaySales").exists())
                .andExpect(jsonPath("$.data.admin.totalOutstandingBalance").exists())
                .andExpect(jsonPath("$.data.admin.totalAdvanceBalance").exists());

        // 2. POS-only staff gets POS dashboard, forbidden from ADMIN and STAFF
        String posToken = tokenFor("dash_pos_1", "ROLE_POS_ONLY_TEST", List.of("DASHBOARD_POS_VIEW", "ONHOLD_CREATE"));
        mvc.perform(get("/api/v1/dashboard/workspace")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + posToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeDashboard").value("POS"))
                .andExpect(jsonPath("$.data.allowedDashboards[0]").value("POS"))
                .andExpect(jsonPath("$.data.pos.myTodaySales").exists())
                .andExpect(jsonPath("$.data.admin").doesNotExist());

        mvc.perform(get("/api/v1/dashboard/workspace?type=ADMIN")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + posToken))
                .andExpect(status().isForbidden());

        // 3. Staff-only user with DELIVERY_VIEW gets Staff dashboard with delivery counts ONLY (no user/inventory leakage)
        String staffToken = tokenFor("dash_staff_1", "ROLE_STAFF_ONLY_TEST", List.of("DASHBOARD_STAFF_VIEW", "DELIVERY_VIEW"));
        mvc.perform(get("/api/v1/dashboard/workspace")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + staffToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeDashboard").value("STAFF"))
                .andExpect(jsonPath("$.data.staff.inTransitDeliveriesCount").isNumber())
                .andExpect(jsonPath("$.data.staff.pendingApprovalsCount").doesNotExist())
                .andExpect(jsonPath("$.data.staff.lowStockCount").doesNotExist())
                .andExpect(jsonPath("$.data.admin").doesNotExist());

        mvc.perform(get("/api/v1/dashboard/workspace?type=POS")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + staffToken))
                .andExpect(status().isForbidden());

        // 4. User without any dashboard permission gets 403 Forbidden
        String noDashToken = tokenFor("dash_none_1", "ROLE_NO_DASH_TEST", List.of("QUOTATION_VIEW"));
        mvc.perform(get("/api/v1/dashboard/workspace")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + noDashToken))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Granular Quotation permissions separate View vs Create at controller layer")
    void granularQuotationCrudAuthorization() throws Exception {
        String viewOnlyToken = tokenFor("qt_view_only", "ROLE_QT_VIEW_TEST", List.of("QUOTATION_VIEW"));
        mvc.perform(get("/api/v1/quotations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewOnlyToken))
                .andExpect(status().isOk());

        mvc.perform(post("/api/v1/quotations/from-held-bills")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewOnlyToken)
                        .contentType("application/json")
                        .content("{\"customerId\":1,\"heldBillIds\":[1]}"))
                .andExpect(status().isForbidden());
    }
}
