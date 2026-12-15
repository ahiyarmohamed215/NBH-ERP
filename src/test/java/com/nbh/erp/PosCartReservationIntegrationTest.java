package com.nbh.erp;

import com.nbh.erp.category.entity.Category;
import com.nbh.erp.category.repository.CategoryRepository;
import com.nbh.erp.common.exception.InsufficientStockException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.sales.dto.CreateInvoiceRequest;
import com.nbh.erp.sales.repository.PosCartReservationRepository;
import com.nbh.erp.sales.service.PosCartReservationService;
import com.nbh.erp.sales.service.PosCartReservationService.CartLine;
import com.nbh.erp.sales.service.InvoiceService;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class PosCartReservationIntegrationTest {

    @MockitoBean
    com.nbh.erp.customer.service.PosCustomerAccess posCustomerAccess;

    @Autowired PosCartReservationService cartReservations;
    @Autowired PosCartReservationRepository reservationRepository;
    @Autowired InvoiceService invoiceService;
    @Autowired StockService stockService;
    @Autowired UserRepository users;
    @Autowired CustomerRepository customers;
    @Autowired WarehouseRepository warehouses;
    @Autowired CategoryRepository categories;
    @Autowired ProductRepository products;
    @Autowired Clock clock;

    record Fixture(User rep1, User rep2, Customer customer, Warehouse warehouse, Product product) {}

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    private void authenticate(User user) {
        var auth = new UsernamePasswordAuthenticationToken(
                user.getUsername(),
                "n/a",
                List.of(new SimpleGrantedAuthority("SALES_CREATE"))
        );
        var ctx = SecurityContextHolder.createEmptyContext();
        ctx.setAuthentication(auth);
        SecurityContextHolder.setContext(ctx);
    }

    private User createUser(String prefix) {
        String key = prefix + "_" + UUID.randomUUID().toString().substring(0, 8);
        return users.save(User.builder()
                .username(key)
                .email(key + "@example.com")
                .fullName("Rep " + prefix)
                .password("encoded-password")
                .approvalStatus("APPROVED")
                .isActive(true)
                .tokenVersion(0L)
                .build());
    }

    private Fixture fixture(int openingQty) {
        String key = UUID.randomUUID().toString().substring(0, 8);
        User rep1 = createUser("rep1");
        User rep2 = createUser("rep2");
        Customer customer = customers.save(Customer.builder()
                .customerCode("C-" + key)
                .name("POS Customer " + key)
                .creditLimit(BigDecimal.valueOf(100000))
                .currentBalance(BigDecimal.ZERO)
                .isActive(true)
                .build());
        Warehouse warehouse = warehouses.save(Warehouse.builder()
                .code("W-" + key)
                .name("Main Warehouse")
                .isActive(true)
                .build());
        Category category = categories.save(Category.builder()
                .code("CAT-" + key)
                .name("Category " + key)
                .build());
        Product product = products.save(Product.builder()
                .sku("SKU-" + key)
                .name("POS Cart Product")
                .category(category)
                .defaultWarehouse(warehouse)
                .sellingPrice(BigDecimal.TEN)
                .costPrice(BigDecimal.ONE)
                .isActive(true)
                .build());
        stockService.increaseStock(warehouse.getId(), product.getId(), BigDecimal.valueOf(openingQty), BigDecimal.ONE, "GRN", "GRN-" + key, "Opening");
        return new Fixture(rep1, rep2, customer, warehouse, product);
    }

    private void assertAvailable(Fixture f, int expected) {
        assertEquals(0, BigDecimal.valueOf(expected).compareTo(stockService.getAvailableStock(f.warehouse().getId(), f.product().getId())));
    }

    @Test
    void addToTableReservesImmediatelyRejectsExcessWithLiveCountAndReleasesOnEditOrClear() {
        Fixture f = fixture(100);
        String rep1Session = UUID.randomUUID().toString();
        String rep2Session = UUID.randomUUID().toString();

        authenticate(f.rep1());
        var res1 = cartReservations.sync(rep1Session, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(50))));
        assertEquals(1, res1.items().size());
        assertEquals(0, BigDecimal.valueOf(50).compareTo(res1.balances().getFirst().availableQuantity()));
        assertAvailable(f, 50);

        authenticate(f.rep2());
        InsufficientStockException ex = assertThrows(InsufficientStockException.class, () ->
                cartReservations.sync(rep2Session, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(100))))
        );
        assertEquals("Only 50 units of 'POS Cart Product' available in Main Warehouse.", ex.getMessage());
        assertAvailable(f, 50);

        cartReservations.sync(rep2Session, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(50))));
        assertAvailable(f, 0);

        authenticate(f.rep1());
        cartReservations.sync(rep1Session, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(20))));
        assertAvailable(f, 30);

        cartReservations.release(rep1Session);
        assertAvailable(f, 50);
    }

    @Test
    void concurrentAddToTableGrantsStockOnlyToFirstCommitter() throws Exception {
        Fixture f = fixture(100);
        String s1 = UUID.randomUUID().toString();
        String s2 = UUID.randomUUID().toString();
        var ready = new CountDownLatch(2);
        var start = new CountDownLatch(1);

        Callable<String> attempt1 = () -> runAttempt(f.rep1(), s1, f, 100, ready, start);
        Callable<String> attempt2 = () -> runAttempt(f.rep2(), s2, f, 100, ready, start);

        try (var pool = Executors.newFixedThreadPool(2)) {
            var r1 = pool.submit(attempt1);
            var r2 = pool.submit(attempt2);
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            List<String> outcomes = List.of(r1.get(30, TimeUnit.SECONDS), r2.get(30, TimeUnit.SECONDS));
            assertEquals(1, outcomes.stream().filter("OK"::equals).count());
            assertTrue(outcomes.stream().anyMatch(msg -> msg.contains("Only 0 units of 'POS Cart Product' available")));
        }
        assertAvailable(f, 0);
    }

    private String runAttempt(User user, String sessionId, Fixture f, int qty, CountDownLatch ready, CountDownLatch start) throws Exception {
        authenticate(user);
        try {
            ready.countDown();
            assertTrue(start.await(10, TimeUnit.SECONDS));
            cartReservations.sync(sessionId, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(qty))));
            return "OK";
        } catch (InsufficientStockException expected) {
            return expected.getMessage();
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void savingHeldInvoiceTransfersCartReservationWithoutDoubleReserving() {
        Fixture f = fixture(100);
        String sessionId = UUID.randomUUID().toString();

        authenticate(f.rep1());
        cartReservations.sync(sessionId, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(50))));
        assertAvailable(f, 50);

        CreateInvoiceRequest request = CreateInvoiceRequest.builder()
                .customerId(f.customer().getId())
                .warehouseId(f.warehouse().getId())
                .hold(true)
                .reserveStock(true)
                .cartSessionId(sessionId)
                .items(List.of(CreateInvoiceRequest.CreateInvoiceItemRequest.builder()
                        .productId(f.product().getId())
                        .warehouseId(f.warehouse().getId())
                        .quantity(BigDecimal.valueOf(50))
                        .unitPrice(BigDecimal.TEN)
                        .build()))
                .build();

        var saved = invoiceService.createInvoice(request);
        assertNotNull(saved.getHeldNumber());
        assertAvailable(f, 50);
        assertTrue(reservationRepository.findSessionKeys(sessionId).isEmpty());
    }

    @Test
    void expiredReservationsAreReclaimedOnDemandByCleanupAndHeartbeat() {
        Fixture f = fixture(100);
        String s1 = UUID.randomUUID().toString();
        String s2 = UUID.randomUUID().toString();

        authenticate(f.rep1());
        cartReservations.sync(s1, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(60))));
        assertTrue(cartReservations.heartbeat(s1).active());
        assertAvailable(f, 40);

        expireSession(s1);
        authenticate(f.rep2());
        cartReservations.sync(s2, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(100))));
        assertAvailable(f, 0);

        expireSession(s2);
        assertFalse(cartReservations.heartbeat(s2).active());
        assertAvailable(f, 100);

        cartReservations.sync(s2, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(35))));
        assertAvailable(f, 65);
        expireSession(s2);
        assertTrue(cartReservations.releaseExpired() >= 1);
        assertAvailable(f, 100);
    }

    @Test
    void crossUserSessionAccessIsRejectedAndLogoutReleaseClearsAllUserSessions() {
        Fixture f = fixture(100);
        String s1 = UUID.randomUUID().toString();
        String s2 = UUID.randomUUID().toString();

        authenticate(f.rep1());
        cartReservations.sync(s1, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(20))));
        cartReservations.sync(s2, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.valueOf(15))));
        assertAvailable(f, 65);

        authenticate(f.rep2());
        assertThrows(AccessDeniedException.class, () -> cartReservations.release(s1));
        assertThrows(AccessDeniedException.class, () -> cartReservations.heartbeat(s1));
        assertThrows(AccessDeniedException.class, () ->
                cartReservations.sync(s1, List.of(new CartLine(f.warehouse().getId(), f.product().getId(), BigDecimal.ONE))));
        assertAvailable(f, 65);

        cartReservations.releaseAllForUsername(f.rep1().getUsername());
        assertAvailable(f, 100);
    }

    private void expireSession(String sessionId) {
        LocalDateTime past = LocalDateTime.now(clock).minusMinutes(10);
        var rows = reservationRepository.findAll().stream()
                .filter(r -> sessionId.equals(r.getSessionId()))
                .toList();
        for (var row : rows) {
            row.setExpiresAt(past);
        }
        reservationRepository.saveAllAndFlush(rows);
    }
}
