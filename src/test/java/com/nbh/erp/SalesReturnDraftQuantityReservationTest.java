package com.nbh.erp;

import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.security.UserPrincipal;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.sales.dto.CreateInvoiceRequest;
import com.nbh.erp.sales.service.InvoiceService;
import com.nbh.erp.salesreturn.dto.CustomerReturnRequest;
import com.nbh.erp.salesreturn.service.SalesReturnService;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class SalesReturnDraftQuantityReservationTest {

    @MockitoBean private com.nbh.erp.customer.service.PosCustomerAccess posCustomerAccess;

    @Autowired private SalesReturnService salesReturnService;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private ProductRepository productRepository;
    @Autowired private WarehouseRepository warehouseRepository;
    @Autowired private StockService stockService;
    @Autowired private InvoiceService invoiceService;
    @Autowired private com.nbh.erp.sales.repository.InvoiceRepository invoiceRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private PasswordEncoder passwordEncoder;

    private Customer customer;
    private Product product;
    private Warehouse warehouse;
    private User admin;

    private BigDecimal n(String val) {
        return new BigDecimal(val);
    }

    @BeforeEach
    void setUp() {
        var adminRole = roleRepository.findByName("ROLE_ADMIN").orElseThrow();
        admin = userRepository.save(User.builder()
                .username("draft-admin-" + System.nanoTime())
                .email("draft-admin-" + System.nanoTime() + "@test.local")
                .fullName("Draft Admin")
                .password(passwordEncoder.encode("safe-test-password"))
                .isActive(true)
                .approvalStatus("APPROVED")
                .roles(new HashSet<>(List.of(adminRole)))
                .build());
        var p = UserPrincipal.create(admin);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities())
        );

        long suffix = System.currentTimeMillis() % 1000000;
        warehouse = warehouseRepository.save(Warehouse.builder().code("WHD-" + suffix).name("Draft WH").isActive(true).build());
        customer = customerRepository.save(Customer.builder().customerCode("CD-" + suffix).name("Draft Customer").phone("0771239999").isActive(true).creditLimit(n("100000")).currentBalance(BigDecimal.ZERO).build());
        product = productRepository.save(Product.builder().sku("SKU-" + suffix).name("Draft Test Product").costPrice(n("50")).sellingPrice(n("100")).defaultWarehouse(warehouse).isActive(true).build());
        stockService.increaseStock(warehouse.getId(), product.getId(), n("100"), n("50"), "INITIAL", "WH-INIT", "Stock");
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void savingDraftsReducesAvailableInvoiceQuantityAndPreventsOverDrafting() {
        // Customer purchases 10 units on an invoice
        var invoiceReq = CreateInvoiceRequest.builder()
                .customerId(customer.getId())
                .warehouseId(warehouse.getId())
                .invoiceDate(LocalDate.now())
                .paymentType("CREDIT")
                .items(List.of(CreateInvoiceRequest.CreateInvoiceItemRequest.builder()
                        .productId(product.getId())
                        .quantity(n("10"))
                        .unitPrice(n("100"))
                        .build()))
                .build();
        var invoice = invoiceService.createInvoice(invoiceReq);
        Long lineId = invoice.getItems().getFirst().getId();

        // 0. Pending & Scheduled invoices must not be returnable; On Delivery (OUT_FOR_DELIVERY) and Delivered/Pickup are returnable
        assertTrue(salesReturnService.eligibleLines(customer.getId(), null).isEmpty(), "Pending invoice must not appear in eligibleLines");
        var pendingReq = new CustomerReturnRequest(
                customer.getId(),
                LocalDate.now(),
                "Undelivered invoice return",
                List.of(new CustomerReturnRequest.ProductReturn(product.getId(), n("1"), "RESTOCKABLE", "Wrong item")),
                List.of(new CustomerReturnRequest.ExpectedAllocation(lineId, n("1")))
        );
        var pendingRejectedReq = new CustomerReturnRequest(
                customer.getId(),
                LocalDate.now(),
                "Pending rejected return",
                List.of(new CustomerReturnRequest.ProductReturn(product.getId(), n("1"), "REJECTED", "Wrong item")),
                List.of()
        );
        assertThrows(BusinessException.class, () -> salesReturnService.saveCustomerDraft(null, pendingReq));
        assertThrows(BusinessException.class, () -> salesReturnService.createCustomerReturn(pendingReq));
        assertThrows(BusinessException.class, () -> salesReturnService.createCustomerReturn(pendingRejectedReq));

        var invoiceEntity = invoiceRepository.findById(invoice.getId()).orElseThrow();
        invoiceEntity.setDeliveryStatus("SCHEDULED");
        invoiceRepository.saveAndFlush(invoiceEntity);
        assertTrue(salesReturnService.eligibleLines(customer.getId(), null).isEmpty(), "Scheduled invoice must not appear in eligibleLines");
        assertThrows(BusinessException.class, () -> salesReturnService.createCustomerReturn(pendingReq));

        invoiceEntity.setDeliveryStatus("OUT_FOR_DELIVERY");
        invoiceRepository.saveAndFlush(invoiceEntity);
        assertEquals(1, salesReturnService.eligibleLines(customer.getId(), null).size(), "On Delivery invoice must appear in eligibleLines");

        invoiceEntity.setDeliveryStatus("PICKUP");
        invoiceRepository.saveAndFlush(invoiceEntity);
        assertEquals(1, salesReturnService.eligibleLines(customer.getId(), null).size(), "Pickup invoice must appear in eligibleLines");

        invoiceEntity.setDeliveryStatus("DELIVERED");
        invoiceRepository.saveAndFlush(invoiceEntity);

        // 1. Initial available quantity is 10
        var initialEligible = salesReturnService.eligibleLines(customer.getId(), null);
        assertEquals(1, initialEligible.size());
        assertEquals(0, n("10").compareTo(initialEligible.getFirst().availableQuantity()));

        // 2. Save Draft 1 for 4 units -> remaining available should reduce to 6
        var draftReq1 = new CustomerReturnRequest(
                customer.getId(),
                LocalDate.now(),
                "Customer return draft 1",
                List.of(new CustomerReturnRequest.ProductReturn(product.getId(), n("4"), "RESTOCKABLE", "Wrong item")),
                List.of(new CustomerReturnRequest.ExpectedAllocation(lineId, n("4")))
        );
        var draft1 = salesReturnService.saveCustomerDraft(null, draftReq1);
        assertEquals("DRAFT", draft1.getStatus());

        var afterDraft1 = salesReturnService.eligibleLines(customer.getId(), null);
        assertEquals(1, afterDraft1.size());
        assertEquals(0, n("6").compareTo(afterDraft1.getFirst().availableQuantity()), "Available quantity should be reduced from 10 to 6 by draft 1");

        // 3. Save Draft 2 for 4 units -> remaining available should reduce to 2
        var draftReq2 = new CustomerReturnRequest(
                customer.getId(),
                LocalDate.now(),
                "Customer return draft 2",
                List.of(new CustomerReturnRequest.ProductReturn(product.getId(), n("4"), "RESTOCKABLE", "Wrong item 2")),
                List.of(new CustomerReturnRequest.ExpectedAllocation(lineId, n("4")))
        );
        var draft2 = salesReturnService.saveCustomerDraft(null, draftReq2);

        var afterDraft2 = salesReturnService.eligibleLines(customer.getId(), null);
        assertEquals(1, afterDraft2.size());
        assertEquals(0, n("2").compareTo(afterDraft2.getFirst().availableQuantity()), "Available quantity should be reduced from 6 to 2 by draft 2");

        // 4. Trying to save Draft 3 for 5 units must fail because only 2 units remain available across invoices
        var excessDraftReq = new CustomerReturnRequest(
                customer.getId(),
                LocalDate.now(),
                "Customer return draft 3 (excess)",
                List.of(new CustomerReturnRequest.ProductReturn(product.getId(), n("5"), "RESTOCKABLE", "Excess")),
                List.of(new CustomerReturnRequest.ExpectedAllocation(lineId, n("5")))
        );
        assertThrows(BusinessException.class, () -> salesReturnService.saveCustomerDraft(null, excessDraftReq));

        // 5. Editing Draft 1 itself (passing draft1.getId()) should see its own 4 units + remaining 2 units = 6 units
        var forDraft1 = salesReturnService.eligibleLines(customer.getId(), null, draft1.getId());
        assertEquals(0, n("6").compareTo(forDraft1.getFirst().availableQuantity()), "Editing draft 1 must retain its own 4 units plus 2 unallocated units");

        // 6. Cancelling Draft 2 releases its 4 units back to available (2 + 4 = 6)
        salesReturnService.cancelReturnDocument(draft2.getId(), "Cancel duplicate draft");
        var afterCancelDraft2 = salesReturnService.eligibleLines(customer.getId(), null);
        assertEquals(0, n("6").compareTo(afterCancelDraft2.getFirst().availableQuantity()), "Cancelling draft 2 releases its 4 units back to available");

        // 7. Submitting Draft 1 succeeds without error and locks invoice line
        var submittedReturns = salesReturnService.submitCustomerDraft(draft1.getId(), draftReq1);
        assertEquals(1, submittedReturns.size());
        assertEquals(draft1.getId(), submittedReturns.getFirst().getId());
        assertEquals("GOOD_RETURN", submittedReturns.getFirst().getStatus());

        // 8. Now 4 units are permanently returned, 6 units remain available for new returns
        var finalEligible = salesReturnService.eligibleLines(customer.getId(), null);
        assertEquals(0, n("6").compareTo(finalEligible.getFirst().availableQuantity()));
    }
}
