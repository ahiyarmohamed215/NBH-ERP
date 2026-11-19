package com.nbh.erp.publicid;

import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.common.publicid.PublicIdBackfillService;
import com.nbh.erp.common.publicid.PublicIdGenerator;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.customer.service.CustomerService;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.product.service.ProductService;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.service.InvoiceService;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
public class PublicIdPilotTest {

    @Autowired
    private PublicIdGenerator publicIdGenerator;

    @Autowired
    private PublicIdBackfillService backfillService;

    @Autowired
    private InvoiceRepository invoiceRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private WarehouseRepository warehouseRepository;

    @Autowired
    private InvoiceService invoiceService;

    @Autowired
    private ProductService productService;

    @Autowired
    private CustomerService customerService;

    @BeforeEach
    void setUpSecurity() {
        setAuthUser("admin_user", "ROLE_ADMIN", "SALES_VIEW", "SALES_EDIT", "PRODUCT_VIEW", "CUSTOMER_VIEW");
    }

    private void setAuthUser(String username, String... authorities) {
        List<SimpleGrantedAuthority> auths = Arrays.stream(authorities)
                .map(SimpleGrantedAuthority::new)
                .toList();
        UsernamePasswordAuthenticationToken token = new UsernamePasswordAuthenticationToken(username, "pass", auths);
        SecurityContextHolder.getContext().setAuthentication(token);
    }

    private Warehouse getOrCreateTestWarehouse() {
        return warehouseRepository.findAll().stream().findFirst().orElseGet(() ->
                warehouseRepository.save(Warehouse.builder()
                        .name("Test Warehouse")
                        .code("WH-TEST-" + UUID.randomUUID().toString().substring(0, 6))
                        .isActive(true)
                        .build()));
    }

    @Test
    @DisplayName("1. Verify Identifier Format, Length, and RFC 4648 Base32 Encoding")
    void testIdentifierFormatAndLength() {
        String[] prefixes = {"inv", "prd", "cus"};
        for (String prefix : prefixes) {
            String id = publicIdGenerator.generate(prefix);
            assertNotNull(id);
            assertEquals(30, id.length(), "Public ID must be exactly 30 characters (4 prefix + 26 Base32)");
            assertTrue(id.startsWith(prefix + "_"), "Must start with prefix: " + prefix + "_");
            String token = id.substring(prefix.length() + 1);
            assertEquals(26, token.length(), "Base32 entropy token must be exactly 26 characters");
            assertTrue(token.matches("^[a-z2-7]{26}$"), "Token must use only lowercase RFC 4648 Base32 alphabet: " + token);
            assertTrue(PublicIdGenerator.isValid(id, prefix));
            assertFalse(PublicIdGenerator.isValid(id, "other"));
        }
    }

    @Test
    @DisplayName("2. Verify Uniqueness over 10,000 Generated Identifiers")
    void testUniquenessAcrossLargeBatch() {
        Set<String> generated = new HashSet<>();
        int count = 10000;
        for (int i = 0; i < count; i++) {
            String id = PublicIdGenerator.create("inv");
            boolean isNew = generated.add(id);
            assertTrue(isNew, "Encountered duplicate public ID: " + id);
        }
        assertEquals(count, generated.size());
    }

    @Test
    @DisplayName("3. Verify Collision Handling and Retry Mechanism")
    void testCollisionHandlingAndRetry() {
        AtomicInteger attempts = new AtomicInteger(0);
        String result = publicIdGenerator.executeWithCollisionRetry(() -> {
            int current = attempts.incrementAndGet();
            if (current == 1) {
                throw new DataIntegrityViolationException("Duplicate entry 'inv_test' for key 'uk_invoices_public_id'");
            }
            return "SUCCESS_ON_RETRY";
        });

        assertEquals(2, attempts.get(), "Must retry exactly once after collision");
        assertEquals("SUCCESS_ON_RETRY", result);
    }

    @Test
    @DisplayName("4. Verify JPA Lifecycle Auto-Populates Public ID on Entity Creation")
    @Transactional
    void testEntityLifecyclePrePersist() {
        Warehouse warehouse = getOrCreateTestWarehouse();

        // Customer
        Customer customer = Customer.builder()
                .name("Pilot Test Customer")
                .customerCode("CUS-PILOT-" + UUID.randomUUID().toString().substring(0, 8))
                .isActive(true)
                .build();
        Customer savedCustomer = customerRepository.save(customer);
        assertNotNull(savedCustomer.getId(), "Must preserve numeric BIGINT primary key");
        assertNotNull(savedCustomer.getPublicId(), "Must auto-generate public ID");
        assertTrue(savedCustomer.getPublicId().startsWith("cus_"));
        assertEquals(30, savedCustomer.getPublicId().length());

        // Product
        Product product = Product.builder()
                .name("Pilot Test Product")
                .sku("SKU-PILOT-" + UUID.randomUUID().toString().substring(0, 8))
                .unitOfMeasure("PCS")
                .isActive(true)
                .build();
        Product savedProduct = productRepository.save(product);
        assertNotNull(savedProduct.getId());
        assertNotNull(savedProduct.getPublicId());
        assertTrue(savedProduct.getPublicId().startsWith("prd_"));
        assertEquals(30, savedProduct.getPublicId().length());

        // Invoice
        Invoice invoice = Invoice.builder()
                .invoiceNumber("INV-PILOT-" + UUID.randomUUID().toString().substring(0, 8))
                .customer(savedCustomer)
                .warehouse(warehouse)
                .invoiceDate(LocalDate.now())
                .status("COMPLETED")
                .netTotal(new BigDecimal("1500.00"))
                .paidAmount(new BigDecimal("1500.00"))
                .balanceAmount(BigDecimal.ZERO)
                .returnedAmount(BigDecimal.ZERO)
                .build();
        Invoice savedInvoice = invoiceRepository.save(invoice);
        assertNotNull(savedInvoice.getId());
        assertNotNull(savedInvoice.getPublicId());
        assertTrue(savedInvoice.getPublicId().startsWith("inv_"));
        assertEquals(30, savedInvoice.getPublicId().length());
    }

    @Test
    @DisplayName("5. Verify Dual Resolution (Numeric ID vs Public ID vs Document Number)")
    @Transactional
    void testDualResolutionParity() {
        Warehouse warehouse = getOrCreateTestWarehouse();

        Customer customer = Customer.builder()
                .name("Dual Resolution Customer")
                .customerCode("CUS-DUAL-" + UUID.randomUUID().toString().substring(0, 8))
                .isActive(true)
                .build();
        customer = customerRepository.save(customer);

        Invoice invoice = Invoice.builder()
                .invoiceNumber("INV-DUAL-" + UUID.randomUUID().toString().substring(0, 8))
                .customer(customer)
                .warehouse(warehouse)
                .invoiceDate(LocalDate.now())
                .status("COMPLETED")
                .netTotal(new BigDecimal("250.00"))
                .paidAmount(new BigDecimal("250.00"))
                .balanceAmount(BigDecimal.ZERO)
                .returnedAmount(BigDecimal.ZERO)
                .build();
        invoice = invoiceRepository.save(invoice);

        // Resolve by numeric ID
        var byNumeric = invoiceService.getInvoiceByIdOrPublicId(String.valueOf(invoice.getId()));
        // Resolve by public ID
        var byPublicId = invoiceService.getInvoiceByIdOrPublicId(invoice.getPublicId());
        // Resolve by invoice number
        var byNumber = invoiceService.getInvoiceByIdOrPublicId(invoice.getInvoiceNumber());

        assertNotNull(byNumeric);
        assertNotNull(byPublicId);
        assertNotNull(byNumber);
        assertEquals(byNumeric.getId(), byPublicId.getId());
        assertEquals(byNumeric.getId(), byNumber.getId());
        assertEquals(invoice.getPublicId(), byNumeric.getPublicId());
        assertEquals(invoice.getPublicId(), byPublicId.getPublicId());
    }

    @Test
    @DisplayName("6. Verify Record-Level Cashier Isolation Enforced via Public ID")
    @Transactional
    void testCashierIsolationViaPublicId() {
        Warehouse warehouse = getOrCreateTestWarehouse();

        Customer customer = Customer.builder()
                .name("Cashier Customer")
                .customerCode("CUS-CASHIER-" + UUID.randomUUID().toString().substring(0, 8))
                .isActive(true)
                .build();
        customer = customerRepository.save(customer);

        // Bill created by cashier_alice
        Invoice invoice = Invoice.builder()
                .heldNumber("H-ALICE-" + UUID.randomUUID().toString().substring(0, 6))
                .customer(customer)
                .warehouse(warehouse)
                .invoiceDate(LocalDate.now())
                .status("HELD")
                .netTotal(new BigDecimal("500.00"))
                .paidAmount(BigDecimal.ZERO)
                .balanceAmount(new BigDecimal("500.00"))
                .returnedAmount(BigDecimal.ZERO)
                .build();
        invoice.setCreatedBy("cashier_alice");
        invoice = invoiceRepository.save(invoice);
        final String pubId = invoice.getPublicId();

        // Switch to cashier_bob (who only has SALES_VIEW, not SALES_VIEW_ALL or SALES_EDIT)
        setAuthUser("cashier_bob", "ROLE_STAFF", "SALES_VIEW");

        // Attempting to resolve Alice's held bill via public ID must throw AccessDeniedException
        assertThrows(AccessDeniedException.class, () -> invoiceService.getInvoiceByIdOrPublicId(pubId),
                "Cashier Bob must NOT be able to view Cashier Alice's held bill via public ID");
    }

    @Test
    @DisplayName("7. Verify Safe, Restartable, Idempotent Java Backfill")
    void testRestartableBatchBackfill() {
        // Run backfill service
        var report = backfillService.backfillAll(10);
        assertNotNull(report);
        assertTrue(report.isComplete(), "Backfill should complete successfully");
        assertEquals(0, report.getInvoices().getRemainingUnassigned());
        assertEquals(0, report.getProducts().getRemainingUnassigned());
        assertEquals(0, report.getCustomers().getRemainingUnassigned());

        // Run second time to verify idempotency (zero records should need updates)
        var secondRun = backfillService.backfillAll(10);
        assertEquals(0, secondRun.getTotalUpdated(), "Second run must be idempotent and update 0 records");
    }

    @Test
    @DisplayName("8. Verify Concurrent Record Creation (Thread-Safety of SecureRandom and ID Generation)")
    void testConcurrentRecordCreation() throws InterruptedException, ExecutionException {
        int threads = 20;
        int perThread = 50;
        ExecutorService executor = Executors.newFixedThreadPool(threads);
        List<Future<List<String>>> futures = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            futures.add(executor.submit(() -> {
                List<String> list = new ArrayList<>();
                for (int j = 0; j < perThread; j++) {
                    list.add(publicIdGenerator.generate("prd"));
                }
                return list;
            }));
        }

        Set<String> allGenerated = new HashSet<>();
        for (Future<List<String>> future : futures) {
            allGenerated.addAll(future.get());
        }
        executor.shutdown();

        assertEquals(threads * perThread, allGenerated.size(), "All concurrently generated IDs must be completely unique");
    }

    @Test
    @DisplayName("9. Verify Flyway V64 Migration DDL Syntax Compatibility")
    void testFlywayV64MigrationSyntax() throws Exception {
        DriverManagerDataSource dataSource = new DriverManagerDataSource();
        dataSource.setDriverClassName("org.h2.Driver");
        dataSource.setUrl("jdbc:h2:mem:flyway_v64_test;MODE=MySQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1");
        dataSource.setUsername("sa");
        dataSource.setPassword("");

        try (Connection conn = dataSource.getConnection(); Statement stmt = conn.createStatement()) {
            // Setup pre-existing tables without public_id
            stmt.execute("CREATE TABLE invoices (id BIGINT AUTO_INCREMENT PRIMARY KEY, invoice_number VARCHAR(100))");
            stmt.execute("CREATE TABLE products (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100))");
            stmt.execute("CREATE TABLE customers (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100))");

            // Insert initial rows (simulating existing records in DB prior to V64)
            stmt.execute("INSERT INTO invoices (invoice_number) VALUES ('INV-001'), ('INV-002')");
            stmt.execute("INSERT INTO products (name) VALUES ('Prod A'), ('Prod B')");
            stmt.execute("INSERT INTO customers (name) VALUES ('Cust X'), ('Cust Y')");

            // Read V64 SQL script from classpath
            ClassPathResource resource = new ClassPathResource("db/migration/V64__add_pilot_public_id_columns.sql");
            assertTrue(resource.exists(), "V64 migration script must exist on classpath");
            String sql = new String(resource.getInputStream().readAllBytes(), StandardCharsets.UTF_8);

            // Execute each DDL statement from V64
            String[] statements = sql.split(";");
            for (String s : statements) {
                String cleaned = s.replaceAll("(?m)^--.*$", "").trim();
                if (!cleaned.isEmpty()) {
                    stmt.execute(cleaned);
                }
            }

            // Verify public_id column exists and all existing rows have NULL public_id
            try (ResultSet rs = stmt.executeQuery("SELECT id, public_id FROM invoices")) {
                int count = 0;
                while (rs.next()) {
                    count++;
                    assertNull(rs.getString("public_id"), "Existing rows should have NULL public_id after expand migration");
                }
                assertEquals(2, count);
            }

            // Verify multiple NULLs can coexist in unique index without violation
            stmt.execute("INSERT INTO invoices (invoice_number, public_id) VALUES ('INV-003', NULL)");

            // Verify non-null unique index enforces uniqueness
            stmt.execute("INSERT INTO invoices (invoice_number, public_id) VALUES ('INV-004', 'inv_abcdefghijklmnopqrstuvwxyz')");
            assertThrows(SQLException.class, () -> {
                stmt.execute("INSERT INTO invoices (invoice_number, public_id) VALUES ('INV-005', 'inv_abcdefghijklmnopqrstuvwxyz')");
            }, "Duplicate non-null public_id must violate unique constraint");
        }
    }
}
