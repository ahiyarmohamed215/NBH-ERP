package com.nbh.erp;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.payment.entity.Payment;
import com.nbh.erp.payment.repository.PaymentRepository;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.quotation.dto.CreateQuotationRequest;
import com.nbh.erp.quotation.entity.Quotation;
import com.nbh.erp.quotation.repository.QuotationRepository;
import com.nbh.erp.quotation.service.QuotationService;
import com.nbh.erp.role.entity.Permission;
import com.nbh.erp.role.entity.Role;
import com.nbh.erp.role.repository.PermissionRepository;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.security.UserPrincipal;
import com.nbh.erp.security.jwt.JwtTokenProvider;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Step 2 Backend Security Hardening Integration Test Suite.
 * Validates:
 * 1. Unauthenticated request rejection (401).
 * 2. SalesReturnController permission enforcement (403 for unauthorized, 200 for SALES_RETURN/ADMIN).
 * 3. Payment voiding security (Ordinary cashiers denied 403; Supervisors/Managers/SALES_VOID allowed with mandatory reason).
 * 4. Quotation record-level security (Team view allowed; Peer editing/cancellation/deletion denied 403; Creator & Admin allowed).
 * 5. CustomerRange management dashboards restricted to management & CUSTOMER_TARGET_MANAGE; staff targets preserved.
 * 6. PDF controller document-level & role protections.
 * 7. Verification that standard authorized business workflows remain intact.
 */
@SpringBootTest
@Transactional
class BackendSecurityHardeningTest {

    @Autowired private WebApplicationContext context;
    @Autowired private UserRepository userRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private PermissionRepository permissionRepository;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private ProductRepository productRepository;
    @Autowired private PaymentRepository paymentRepository;
    @Autowired private QuotationRepository quotationRepository;
    @Autowired private QuotationService quotationService;
    @Autowired private JwtTokenProvider jwtTokenProvider;
    private final ObjectMapper objectMapper = new ObjectMapper().registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule());

    private MockMvc mvc;

    private Customer testCustomer;
    private Product testProduct;
    private User superAdminUser;
    private User adminUser;
    private User managerUser;
    private User supervisorUser;
    private User cashierUser;
    private User salesStaffA;
    private User salesStaffB;
    private User customerViewerUser;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();

        String uid = UUID.randomUUID().toString().substring(0, 8);
        testCustomer = customerRepository.save(Customer.builder()
                .customerCode("C-" + uid)
                .name("Security Audit Customer " + uid)
                .phone("0771234567")
                .isActive(true)
                .build());

        testProduct = productRepository.save(Product.builder()
                .sku("S-" + uid)
                .name("Security Test Item " + uid)
                .costPrice(BigDecimal.valueOf(500.00))
                .sellingPrice(BigDecimal.valueOf(800.00))
                .isActive(true)
                .build());

        // 1. Super Admin
        superAdminUser = createUser("sa-" + uid, List.of("ROLE_SUPER_ADMIN"), List.of());

        // 2. Admin
        adminUser = createUser("ad-" + uid, List.of("ROLE_ADMIN"), List.of());

        // 3. Manager
        managerUser = createUser("mgr-" + uid, List.of("ROLE_MANAGER"), List.of("CUSTOMER_VIEW", "QUOTATION_VIEW"));

        // 4. Supervisor with SALES_VOID & SALES_VIEW_ALL
        supervisorUser = createUser("sup-" + uid, List.of(), List.of("SALES_VOID", "SALES_VIEW_ALL", "QUOTATION_MANAGE", "PAYMENT_VIEW"));

        // 5. Cashier with PAYMENT_CREATE, PAYMENT_VIEW, SALES_CREATE (Ordinary Cashier)
        cashierUser = createUser("csh-" + uid, List.of(), List.of("PAYMENT_CREATE", "PAYMENT_VIEW", "SALES_CREATE", "QUOTATION_VIEW"));

        // 6. Sales Staff A (Quotation creator)
        salesStaffA = createUser("sta-" + uid, List.of(), List.of("QUOTATION_VIEW", "QUOTATION_MANAGE", "SALES_CREATE"));

        // 7. Sales Staff B (Peer sales rep)
        salesStaffB = createUser("stb-" + uid, List.of(), List.of("QUOTATION_VIEW", "QUOTATION_MANAGE", "SALES_CREATE"));

        // 8. General Customer Viewer without sales return or void or quotation permissions
        customerViewerUser = createUser("vw-" + uid, List.of(), List.of("CUSTOMER_VIEW", "PRODUCT_VIEW"));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private User createUser(String username, List<String> roleNames, List<String> permissionNames) {
        Set<Role> roles = new HashSet<>();
        for (String r : roleNames) {
            Role role = roleRepository.findByName(r).orElseGet(() ->
                    roleRepository.save(Role.builder()
                            .name(r)
                            .description(r + " test role")
                            .permissions(new HashSet<>())
                            .build())
            );
            roles.add(role);
        }
        if (permissionNames != null && !permissionNames.isEmpty()) {
            Set<Permission> perms = new HashSet<>();
            for (String p : permissionNames) {
                permissionRepository.findByName(p).ifPresent(perms::add);
            }
            Role customRole = roleRepository.save(Role.builder()
                    .name("ROLE_HF_" + UUID.randomUUID().toString().substring(0, 8))
                    .description("Test role")
                    .permissions(perms)
                    .build());
            roles.add(customRole);
        }
        return userRepository.save(User.builder()
                .username(username)
                .email(username + "@security-test.local")
                .fullName("Test " + username)
                .password("TestPassword123!")
                .isActive(true)
                .approvalStatus("APPROVED")
                .roles(roles)
                .build());
    }

    private String token(User user) {
        var principal = UserPrincipal.create(user);
        return jwtTokenProvider.generateAccessToken(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    private void authenticateAs(User user) {
        var principal = UserPrincipal.create(user);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities())
        );
    }

    // =========================================================================
    // Test 1: Unauthenticated Requests (401)
    // =========================================================================
    @Test
    @DisplayName("1. Unauthenticated requests to secured endpoints return 401 Unauthorized")
    void test01_unauthenticatedRequestsReturn401() throws Exception {
        mvc.perform(get("/api/v1/sales-returns"))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/v1/payments/1/void")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"mistake\"}"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/quotations"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/customer-ranges/manager-dashboard"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/pdf/invoices/1"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/pdf/employees/" + adminUser.getId()))
                .andExpect(status().isUnauthorized());
    }

    // =========================================================================
    // Test 2: SalesReturn Authorization Hardening
    // =========================================================================
    @Test
    @DisplayName("2. Sales return endpoints require SALES_RETURN or ADMIN role")
    void test02_salesReturnAuthorizationHardening() throws Exception {
        // A. Unauthorized user (customer viewer) gets 403 Forbidden
        String viewerToken = token(customerViewerUser);
        mvc.perform(get("/api/v1/sales-returns")
                        .header("Authorization", "Bearer " + viewerToken))
                .andExpect(status().isForbidden());

        mvc.perform(get("/api/v1/sales-returns/99999")
                        .header("Authorization", "Bearer " + viewerToken))
                .andExpect(status().isForbidden());

        mvc.perform(get("/api/v1/sales-returns/batch/SR-BATCH-001")
                        .header("Authorization", "Bearer " + viewerToken))
                .andExpect(status().isForbidden());

        // B. User with only SALES_VIEW can VIEW returns, but CANNOT create returns or reasons (403)
        User salesViewer = createUser("sv-" + UUID.randomUUID().toString().substring(0, 8), List.of(), List.of("SALES_VIEW"));
        String svToken = token(salesViewer);
        mvc.perform(get("/api/v1/sales-returns")
                        .header("Authorization", "Bearer " + svToken))
                .andExpect(status().isOk());

        // Attempting to list return reasons with only SALES_VIEW -> 403 Forbidden (requires SALES_RETURN)!
        mvc.perform(get("/api/v1/sales-returns/reasons")
                        .header("Authorization", "Bearer " + svToken))
                .andExpect(status().isForbidden());

        // Attempting to add return reason with only SALES_VIEW -> 403 Forbidden!
        mvc.perform(post("/api/v1/sales-returns/reasons")
                        .header("Authorization", "Bearer " + svToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Unauthorized Reason Attempt\"}"))
                .andExpect(status().isForbidden());

        // Attempting to process sales return with only SALES_VIEW -> 403 Forbidden!
        String returnPayload = "{\"invoiceId\":1,\"returnType\":\"REFUND\",\"items\":[{\"invoiceItemId\":1,\"productId\":1,\"quantity\":1,\"unitPrice\":100}]}";
        mvc.perform(post("/api/v1/sales-returns")
                        .header("Authorization", "Bearer " + svToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(returnPayload))
                .andExpect(status().isForbidden());

        // C. User with SALES_RETURN permission gets 200 OK for viewing and creation
        User returnStaff = createUser("sr-" + UUID.randomUUID().toString().substring(0, 8), List.of(), List.of("SALES_RETURN"));
        String srToken = token(returnStaff);
        mvc.perform(get("/api/v1/sales-returns")
                        .header("Authorization", "Bearer " + srToken))
                .andExpect(status().isOk());

        mvc.perform(get("/api/v1/sales-returns/reasons")
                        .header("Authorization", "Bearer " + srToken))
                .andExpect(status().isOk());

        mvc.perform(post("/api/v1/sales-returns/reasons")
                        .header("Authorization", "Bearer " + srToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Test Return Reason " + UUID.randomUUID().toString().substring(0, 6) + "\"}"))
                .andExpect(status().isOk());

        // D. Admin user gets 200 OK
        mvc.perform(get("/api/v1/sales-returns")
                        .header("Authorization", "Bearer " + token(adminUser)))
                .andExpect(status().isOk());
    }

    // =========================================================================
    // Test 3: Payment Voiding Authorization Hardening
    // =========================================================================
    @Test
    @DisplayName("3. Ordinary cashier cannot void payments; Supervisors/Managers can with mandatory reason")
    void test03_paymentVoidingAuthorizationHardening() throws Exception {
        // Create an existing completed payment
        Payment payment = paymentRepository.save(Payment.builder()
                .paymentNumber("PAY-VOID-TEST-" + System.currentTimeMillis())
                .customer(testCustomer)
                .amount(BigDecimal.valueOf(2500.00))
                .paymentMethod("CASH")
                .paymentDate(LocalDate.now())
                .status("COMPLETED")
                .paymentType("INVOICE_PAYMENT")
                .build());

        // A. Cashier with PAYMENT_CREATE tries to void payment -> 403 Forbidden!
        String cashierToken = token(cashierUser);
        mvc.perform(post("/api/v1/payments/" + payment.getId() + "/void")
                        .header("Authorization", "Bearer " + cashierToken)
                        .param("reason", "Cashier mistaken entry"))
                .andExpect(status().isForbidden());

        // Ensure payment status remained COMPLETED
        Payment unchanged = paymentRepository.findById(payment.getId()).orElseThrow();
        assertEquals("COMPLETED", unchanged.getStatus());

        // B. Supervisor with SALES_VOID attempts void with empty reason -> 400 Bad Request
        String supervisorToken = token(supervisorUser);
        mvc.perform(post("/api/v1/payments/" + payment.getId() + "/void")
                        .header("Authorization", "Bearer " + supervisorToken)
                        .param("reason", "   "))
                .andExpect(status().isBadRequest());

        // C. Supervisor with SALES_VOID voids payment with valid reason -> 200 OK
        mvc.perform(post("/api/v1/payments/" + payment.getId() + "/void")
                        .header("Authorization", "Bearer " + supervisorToken)
                        .param("reason", "Supervisor authorized reversal due to cheque bounce"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("VOIDED"));

        // Verify status in repository
        Payment voided = paymentRepository.findById(payment.getId()).orElseThrow();
        assertEquals("VOIDED", voided.getStatus());
        assertTrue(voided.getNotes().contains("Supervisor authorized reversal"));

        // D. Attempting to void an already-voided payment is rejected
        mvc.perform(post("/api/v1/payments/" + payment.getId() + "/void")
                        .header("Authorization", "Bearer " + supervisorToken)
                        .param("reason", "Supervisor authorized reversal due to cheque bounce"))
                .andExpect(status().isBadRequest());
    }

    // =========================================================================
    // Test 4: Quotation Record-Level Authorization Hardening
    // =========================================================================
    @Test
    @DisplayName("4. Quotations: Team view is allowed; Modifying/cancelling/deleting peer quotation is denied (403); Creator & Admin allowed")
    void test04_quotationRecordLevelAuthorizationHardening() throws Exception {
        // Authenticate as Staff A to create quotation
        authenticateAs(salesStaffA);
        CreateQuotationRequest createReq = CreateQuotationRequest.builder()
                .customerId(testCustomer.getId())
                .customerName(testCustomer.getName())
                .quotationDate(LocalDate.now())
                .validUntil(LocalDate.now().plusDays(14))
                .discountAmount(BigDecimal.ZERO)
                .items(List.of(
                        CreateQuotationRequest.CreateQuotationItemRequest.builder()
                                .productId(testProduct.getId())
                                .productSku(testProduct.getSku())
                                .productName(testProduct.getName())
                                .quantity(2)
                                .unitPrice(BigDecimal.valueOf(800.00))
                                .build()
                ))
                .build();
        var qDto = quotationService.createQuotation(createReq);
        Long qId = qDto.getId();
        SecurityContextHolder.clearContext();

        // Verify that the quotation was recorded with createdBy = salesStaffA.getUsername()
        Quotation savedQ = quotationRepository.findById(qId).orElseThrow();
        assertEquals(salesStaffA.getUsername(), savedQ.getCreatedBy());

        // A. Staff B (Peer) can VIEW the quotation (Team visibility preserved)
        String staffBToken = token(salesStaffB);
        mvc.perform(get("/api/v1/quotations")
                        .header("Authorization", "Bearer " + staffBToken))
                .andExpect(status().isOk());

        mvc.perform(get("/api/v1/quotations/" + qId)
                        .header("Authorization", "Bearer " + staffBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(qId));

        // B. Staff B attempts to UPDATE Staff A's quotation -> 403 Forbidden!
        CreateQuotationRequest updateReq = CreateQuotationRequest.builder()
                .customerId(testCustomer.getId())
                .customerName(testCustomer.getName())
                .quotationDate(LocalDate.now())
                .validUntil(LocalDate.now().plusDays(30))
                .items(List.of(
                        CreateQuotationRequest.CreateQuotationItemRequest.builder()
                                .productId(testProduct.getId())
                                .productSku(testProduct.getSku())
                                .productName(testProduct.getName())
                                .quantity(5)
                                .unitPrice(BigDecimal.valueOf(800.00))
                                .build()
                ))
                .build();

        mvc.perform(put("/api/v1/quotations/" + qId)
                        .header("Authorization", "Bearer " + staffBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateReq)))
                .andExpect(status().isForbidden());

        // C. Staff B attempts to CANCEL Staff A's quotation -> 403 Forbidden!
        Map<String, String> cancelReq = Map.of("reason", "Malicious peer cancellation");
        mvc.perform(post("/api/v1/quotations/" + qId + "/cancel")
                        .header("Authorization", "Bearer " + staffBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(cancelReq)))
                .andExpect(status().isForbidden());

        // D. Staff B attempts to DELETE Staff A's quotation -> 403 Forbidden!
        mvc.perform(delete("/api/v1/quotations/" + qId)
                        .header("Authorization", "Bearer " + staffBToken))
                .andExpect(status().isForbidden());

        // E. Staff A (Creator) can cancel own quotation -> 200 OK
        String staffAToken = token(salesStaffA);
        Map<String, String> validCancelReq = Map.of("reason", "Customer requested price revision");
        mvc.perform(post("/api/v1/quotations/" + qId + "/cancel")
                        .header("Authorization", "Bearer " + staffAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validCancelReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CANCELLED"));

        // F. Admin can modify/manage quotations created by any staff
        authenticateAs(salesStaffA);
        var q2Dto = quotationService.createQuotation(createReq);
        SecurityContextHolder.clearContext();

        mvc.perform(post("/api/v1/quotations/" + q2Dto.getId() + "/cancel")
                        .header("Authorization", "Bearer " + token(adminUser))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reason", "Admin override"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CANCELLED"));
    }

    // =========================================================================
    // Test 5: Customer Range Management Reports Hardening
    // =========================================================================
    @Test
    @DisplayName("5. Customer range manager dashboard & staff performance restricted to management roles and target managers")
    void test05_customerRangeManagementReportsHardening() throws Exception {
        // A. Frontline cashier (without CUSTOMER_TARGET_MANAGE / management role)
        String cashierToken = token(cashierUser);

        // Denied manager dashboard
        mvc.perform(get("/api/v1/customer-ranges/manager-dashboard")
                        .header("Authorization", "Bearer " + cashierToken))
                .andExpect(status().isForbidden());

        // Denied staff performance report
        mvc.perform(get("/api/v1/customer-ranges/staff-performance")
                        .header("Authorization", "Bearer " + cashierToken))
                .andExpect(status().isForbidden());

        // Allowed frontline staff operations
        mvc.perform(get("/api/v1/customer-ranges/my-targets")
                        .header("Authorization", "Bearer " + cashierToken))
                .andExpect(status().isOk());

        mvc.perform(get("/api/v1/customer-ranges/near-target")
                        .header("Authorization", "Bearer " + cashierToken))
                .andExpect(status().isOk());

        // B. Manager (ROLE_MANAGER) is granted manager dashboard & staff performance
        String managerToken = token(managerUser);
        mvc.perform(get("/api/v1/customer-ranges/manager-dashboard")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isOk());

        mvc.perform(get("/api/v1/customer-ranges/staff-performance")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isOk());

        // C. User explicitly granted CUSTOMER_TARGET_MANAGE is granted
        User targetManager = createUser("tm-" + UUID.randomUUID().toString().substring(0, 8), List.of(), List.of("CUSTOMER_TARGET_MANAGE"));
        String tmToken = token(targetManager);
        mvc.perform(get("/api/v1/customer-ranges/manager-dashboard")
                        .header("Authorization", "Bearer " + tmToken))
                .andExpect(status().isOk());

        mvc.perform(get("/api/v1/customer-ranges/staff-performance")
                        .header("Authorization", "Bearer " + tmToken))
                .andExpect(status().isOk());
    }

    // =========================================================================
    // Test 6: PdfController Authorization Hardening
    // =========================================================================
    @Test
    @DisplayName("6. PDF endpoints enforce document-level authorization and protect privileged employee profile downloads")
    void test06_pdfControllerAuthorizationHardening() throws Exception {
        // A. Unauthorized employee without USER_MANAGE or ROLE_ADMIN downloading another employee's card -> 403
        String cashierToken = token(cashierUser);
        mvc.perform(get("/api/v1/pdf/employees/" + salesStaffA.getId())
                        .header("Authorization", "Bearer " + cashierToken))
                .andExpect(status().isForbidden());

        // B. Regular employee downloading their OWN employee card -> 200 OK (Self-access preserved)
        mvc.perform(get("/api/v1/pdf/employees/" + cashierUser.getId())
                        .header("Authorization", "Bearer " + cashierToken))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"));

        // C. Standard Admin downloading regular employee card -> 200 OK
        String adminToken = token(adminUser);
        mvc.perform(get("/api/v1/pdf/employees/" + cashierUser.getId())
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        // D. Standard Admin attempting to download Super Admin card -> 403 Forbidden!
        // (Guards against privilege escalation / non-super-admin enumeration of super admins)
        mvc.perform(get("/api/v1/pdf/employees/" + superAdminUser.getId())
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isForbidden());

        // E. Super Admin downloading Super Admin card -> 200 OK
        String superAdminToken = token(superAdminUser);
        mvc.perform(get("/api/v1/pdf/employees/" + superAdminUser.getId())
                        .header("Authorization", "Bearer " + superAdminToken))
                .andExpect(status().isOk());

        // F. Module-specific PDF authorization checks:
        // GRN PDF blocked without GRN read permission
        mvc.perform(get("/api/v1/pdf/grns/99999")
                        .header("Authorization", "Bearer " + token(customerViewerUser)))
                .andExpect(status().isForbidden());

        // GTN PDF blocked without GTN read permission
        mvc.perform(get("/api/v1/pdf/gtns/99999")
                        .header("Authorization", "Bearer " + token(customerViewerUser)))
                .andExpect(status().isForbidden());

        // Customer PDF blocked without CUSTOMER read permission
        User inventoryStaff = createUser("inv-" + UUID.randomUUID().toString().substring(0, 8), List.of(), List.of("INVENTORY_VIEW"));
        mvc.perform(get("/api/v1/pdf/customers/" + testCustomer.getId())
                        .header("Authorization", "Bearer " + token(inventoryStaff)))
                .andExpect(status().isForbidden());

        mvc.perform(get("/api/v1/pdf/customer-groups/99999")
                        .header("Authorization", "Bearer " + token(inventoryStaff)))
                .andExpect(status().isForbidden());

        // Customer PDF allowed with CUSTOMER_VIEW
        mvc.perform(get("/api/v1/pdf/customers/" + testCustomer.getId())
                        .header("Authorization", "Bearer " + token(customerViewerUser)))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"));
    }

    // =========================================================================
    // Test 7: Authorized Legitimate Business Workflows Preserved
    // =========================================================================
    @Test
    @DisplayName("7. Authorized business workflows (cashier payments, customer lookups, quotations) operate seamlessly")
    void test07_legitimateCashierAndSalesWorkflowsPreserved() throws Exception {
        // Cashier can read customer and view payment list
        String cashierToken = token(cashierUser);
        mvc.perform(get("/api/v1/customers")
                        .header("Authorization", "Bearer " + token(customerViewerUser)))
                .andExpect(status().isOk());

        mvc.perform(get("/api/v1/payments")
                        .header("Authorization", "Bearer " + cashierToken))
                .andExpect(status().isOk());

        // Sales staff can view quotation list
        mvc.perform(get("/api/v1/quotations")
                        .header("Authorization", "Bearer " + token(salesStaffA)))
                .andExpect(status().isOk());
    }
}
