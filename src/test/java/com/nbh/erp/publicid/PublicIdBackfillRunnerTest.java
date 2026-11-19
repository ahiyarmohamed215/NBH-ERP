package com.nbh.erp.publicid;

import com.nbh.erp.common.publicid.PublicIdBackfillRunner;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
public class PublicIdBackfillRunnerTest {

    @Autowired
    private PublicIdBackfillRunner backfillRunner;

    @Autowired
    private InvoiceRepository invoiceRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private WarehouseRepository warehouseRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUp() {
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                "runner_test_admin", "pass", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
        SecurityContextHolder.getContext().setAuthentication(auth);
        backfillRunner.setExitJvmOnComplete(false); // disable JVM exit during tests
    }

    private Warehouse getOrCreateWarehouse() {
        return warehouseRepository.findAll().stream().findFirst().orElseGet(() ->
                warehouseRepository.save(Warehouse.builder()
                        .name("Test WH " + UUID.randomUUID())
                        .code("WH-" + UUID.randomUUID().toString().substring(0, 5))
                        .isActive(true)
                        .build()));
    }

    @Test
    @DisplayName("Verify runner does not execute when neither CLI nor property is enabled")
    void testRunnerDoesNotExecuteWithoutTrigger() {
        // 1. Create product and clear publicId directly via JDBC
        Product product = Product.builder()
                .name("No Run Product")
                .sku("SKU-NORUN-" + UUID.randomUUID().toString().substring(0, 8))
                .unitOfMeasure("PCS")
                .isActive(true)
                .build();
        product = productRepository.saveAndFlush(product);
        jdbcTemplate.update("UPDATE products SET public_id = NULL WHERE id = ?", product.getId());

        // 2. Run runner with empty arguments
        backfillRunner.run(new DefaultApplicationArguments(new String[]{}));

        // 3. Verify publicId remains NULL in the database
        String publicIdInDb = jdbcTemplate.queryForObject(
                "SELECT public_id FROM products WHERE id = ?", String.class, product.getId());
        assertNull(publicIdInDb, "PublicId should remain null when runner is not triggered");
    }

    @Test
    @DisplayName("Verify runner executes when triggered via --backfill-public-ids CLI argument")
    void testRunnerExecutesWithCliArgument() {
        Warehouse wh = getOrCreateWarehouse();

        // 1. Create entities
        Product product = Product.builder()
                .name("Run Test Product")
                .sku("SKU-RUN-" + UUID.randomUUID().toString().substring(0, 8))
                .unitOfMeasure("PCS")
                .isActive(true)
                .build();
        product = productRepository.saveAndFlush(product);

        Customer customer = Customer.builder()
                .name("Run Test Customer")
                .customerCode("CUS-RUN-" + UUID.randomUUID().toString().substring(0, 8))
                .isActive(true)
                .build();
        customer = customerRepository.saveAndFlush(customer);

        Invoice invoice = Invoice.builder()
                .invoiceNumber("INV-RUN-" + UUID.randomUUID().toString().substring(0, 8))
                .customer(customer)
                .warehouse(wh)
                .invoiceDate(LocalDate.now())
                .status("COMPLETED")
                .netTotal(new BigDecimal("1500.00"))
                .paidAmount(new BigDecimal("1500.00"))
                .balanceAmount(BigDecimal.ZERO)
                .returnedAmount(BigDecimal.ZERO)
                .build();
        invoice = invoiceRepository.saveAndFlush(invoice);

        // 2. Simulate legacy pre-migration records by clearing public_id via direct JDBC
        jdbcTemplate.update("UPDATE products SET public_id = NULL WHERE id = ?", product.getId());
        jdbcTemplate.update("UPDATE customers SET public_id = NULL WHERE id = ?", customer.getId());
        jdbcTemplate.update("UPDATE invoices SET public_id = NULL WHERE id = ?", invoice.getId());

        // Verify they are null prior to runner execution
        assertNull(jdbcTemplate.queryForObject("SELECT public_id FROM products WHERE id = ?", String.class, product.getId()));
        assertNull(jdbcTemplate.queryForObject("SELECT public_id FROM customers WHERE id = ?", String.class, customer.getId()));
        assertNull(jdbcTemplate.queryForObject("SELECT public_id FROM invoices WHERE id = ?", String.class, invoice.getId()));

        // 3. Trigger runner via CLI flag
        DefaultApplicationArguments args = new DefaultApplicationArguments(new String[]{"--backfill-public-ids"});
        backfillRunner.run(args);

        // 4. Verify all entities received valid public IDs via direct JDBC query
        String productPublicId = jdbcTemplate.queryForObject("SELECT public_id FROM products WHERE id = ?", String.class, product.getId());
        String customerPublicId = jdbcTemplate.queryForObject("SELECT public_id FROM customers WHERE id = ?", String.class, customer.getId());
        String invoicePublicId = jdbcTemplate.queryForObject("SELECT public_id FROM invoices WHERE id = ?", String.class, invoice.getId());

        assertNotNull(productPublicId);
        assertTrue(productPublicId.startsWith("prd_"));
        assertEquals(30, productPublicId.length());

        assertNotNull(customerPublicId);
        assertTrue(customerPublicId.startsWith("cus_"));
        assertEquals(30, customerPublicId.length());

        assertNotNull(invoicePublicId);
        assertTrue(invoicePublicId.startsWith("inv_"));
        assertEquals(30, invoicePublicId.length());

        // 5. Test idempotency: re-running does not change existing public IDs
        backfillRunner.run(args);

        String reCheckedProductPublicId = jdbcTemplate.queryForObject("SELECT public_id FROM products WHERE id = ?", String.class, product.getId());
        String reCheckedCustomerPublicId = jdbcTemplate.queryForObject("SELECT public_id FROM customers WHERE id = ?", String.class, customer.getId());
        String reCheckedInvoicePublicId = jdbcTemplate.queryForObject("SELECT public_id FROM invoices WHERE id = ?", String.class, invoice.getId());

        assertEquals(productPublicId, reCheckedProductPublicId, "Existing product public ID must be preserved");
        assertEquals(customerPublicId, reCheckedCustomerPublicId, "Existing customer public ID must be preserved");
        assertEquals(invoicePublicId, reCheckedInvoicePublicId, "Existing invoice public ID must be preserved");
    }
}
