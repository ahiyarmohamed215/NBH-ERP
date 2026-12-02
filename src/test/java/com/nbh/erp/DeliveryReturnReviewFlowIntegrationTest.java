package com.nbh.erp;

import com.nbh.erp.delivery.dto.InvoiceReconciliation;
import com.nbh.erp.delivery.dto.UpdateDeliveryStatusRequest;
import com.nbh.erp.delivery.entity.Delivery;
import com.nbh.erp.delivery.repository.DeliveryRepository;
import com.nbh.erp.delivery.service.DeliveryCompletionService;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.InvoiceItem;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.service.InvoiceService;
import com.nbh.erp.salesreturn.controller.SalesReturnController;
import com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto;
import com.nbh.erp.salesreturn.service.DeliveryReturnService;
import com.nbh.erp.salesreturn.service.SalesReturnService;
import com.nbh.erp.common.exception.BusinessException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class DeliveryReturnReviewFlowIntegrationTest {

    @Autowired DeliveryCompletionService completion;
    @Autowired DeliveryReturnService deliveryReturns;
    @Autowired DeliveryRepository trips;
    @Autowired InvoiceRepository invoices;
    @Autowired InvoiceService invoiceService;
    @Autowired StockService stock;
    @Autowired com.nbh.erp.customer.repository.CustomerRepository customers;
    @Autowired com.nbh.erp.warehouse.repository.WarehouseRepository warehouses;
    @Autowired com.nbh.erp.category.repository.CategoryRepository categories;
    @Autowired com.nbh.erp.product.repository.ProductRepository products;
    @Autowired SalesReturnController salesReturnController;
    @Autowired SalesReturnService salesReturnService;
    @Autowired TransactionTemplate tx;

    @BeforeEach
    void auth() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("review-tester", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void deliveryReturnSentToReviewPersistsAcrossTripCompletionUntilFinalized() {
        String key = "RV-" + UUID.randomUUID().toString().substring(0, 8);
        var fixture = tx.execute(status -> {
            var customer = customers.save(com.nbh.erp.customer.entity.Customer.builder()
                    .customerCode(key).name("Review Customer").creditLimit(new BigDecimal("10000")).isActive(true).build());
            var warehouse = warehouses.save(com.nbh.erp.warehouse.entity.Warehouse.builder()
                    .code(key).name("Review WH").isActive(true).build());
            var category = categories.save(com.nbh.erp.category.entity.Category.builder().code(key).name(key).build());
            var product = products.save(com.nbh.erp.product.entity.Product.builder()
                    .sku(key).name("Review Item").category(category).defaultWarehouse(warehouse)
                    .sellingPrice(new BigDecimal("10")).costPrice(new BigDecimal("1")).isActive(true).build());
            stock.increaseStock(warehouse.getId(), product.getId(), new BigDecimal("10"), new BigDecimal("1"), "GRN", key, "Init");
            var trip = trips.save(Delivery.builder()
                    .deliveryNumber(key).warehouse(warehouse).status("IN_TRANSIT")
                    .departureTime(LocalDateTime.now().minusHours(2)).startOdometer(50d).invoices(new ArrayList<>()).build());
            var invoice = Invoice.builder()
                    .invoiceNumber("INV-" + key).customer(customer).warehouse(warehouse)
                    .invoiceDate(LocalDate.now(ZoneId.of("Asia/Colombo")))
                    .status("COMPLETED").subtotal(new BigDecimal("100")).cashDiscountAmount(BigDecimal.ZERO)
                    .netTotal(new BigDecimal("100")).balanceAmount(new BigDecimal("100"))
                    .stockDeducted(true).delivery(trip).deliveryStatus("OUT_FOR_DELIVERY").items(new ArrayList<>()).build();
            invoice.getItems().add(InvoiceItem.builder()
                    .invoice(invoice).product(product).warehouse(warehouse)
                    .quantity(new BigDecimal("10")).unitPrice(new BigDecimal("10"))
                    .costPrice(new BigDecimal("1")).totalPrice(new BigDecimal("100")).build());
            invoices.saveAndFlush(invoice);
            trip.getInvoices().add(invoice);
            trips.saveAndFlush(trip);
            return List.of(trip.getId(), customer.getId(), invoice.getId(), warehouse.getId(), product.getId());
        });

        Long tripId = fixture.get(0);
        Long customerId = fixture.get(1);
        Long invoiceId = fixture.get(2);
        Long warehouseId = fixture.get(3);
        Long productId = fixture.get(4);

        var eligible = deliveryReturns.eligible(tripId, customerId, null);
        assertEquals(1, eligible.size());
        Long itemId = eligible.getFirst().invoiceItemId();

        var draft = deliveryReturns.save(tripId, customerId, new DeliveryReturnDraftDto.Save(
                null,
                invoiceId,
                List.of(new DeliveryReturnDraftDto.Line(itemId, new BigDecimal("2"), "RESTOCKABLE", "Damaged seal"))));
        assertEquals("INV-" + key, draft.invoiceNumber());
        assertEquals(key, draft.deliveryNumber());
        assertEquals("Review Customer", draft.customerName());
        assertEquals(0, new BigDecimal("10").compareTo(stock.getAvailableStock(warehouseId, productId)));

        var openBefore = deliveryReturns.savedDrafts().stream().filter(d -> d.deliveryId().equals(tripId)).toList();
        assertEquals(1, openBefore.size());
        assertEquals("INV-" + key, openBefore.getFirst().invoiceNumber());
        assertNotNull(openBefore.getFirst().reviewDate());

        // Complete delivery directly with a payment; sales return remains in Pending Review
        var invDto = invoiceService.getInvoiceById(invoiceId);
        var entry = new InvoiceReconciliation(
                invoiceId, invDto.getRecordVersion(), List.of(),
                List.of(new InvoiceReconciliation.Collection(new BigDecimal("40"), "CASH", "")),
                "Delivered");
        var completed = completion.complete(tripId, UpdateDeliveryStatusRequest.builder()
                .returnTime(LocalDateTime.now()).endOdometer(75d).notes("Delivered").reconciliation(List.of(entry)).build());
        assertEquals("DELIVERED", completed.getStatus());
        assertEquals(0, new BigDecimal("60").compareTo(invoiceService.getInvoiceById(invoiceId).getBalanceAmount()));
        assertEquals(0, new BigDecimal("10").compareTo(stock.getAvailableStock(warehouseId, productId)));

        // Still available in Sales Return Review queue after trip completion
        var openAfter = deliveryReturns.savedDrafts().stream().filter(d -> d.deliveryId().equals(tripId)).toList();
        assertEquals(1, openAfter.size());
        var reloadedDraft = deliveryReturns.get(tripId, customerId);
        assertNotNull(reloadedDraft);
        assertEquals(1, reloadedDraft.lines().size());

        // Reviewer finalizes the Sales Return from the Sales Return Review popup
        var created = deliveryReturns.submit(tripId, customerId, reloadedDraft.recordVersion());
        assertEquals(1, created.size());
        assertEquals(0, new BigDecimal("12").compareTo(stock.getAvailableStock(warehouseId, productId)));
        assertTrue(deliveryReturns.savedDrafts().stream().noneMatch(d -> d.deliveryId().equals(tripId)));
    }

    @Test
    void salesReturnProductSearchIncludesActiveAndInactiveButExcludesDrafts() {
        String prefix = "SRPS-" + UUID.randomUUID().toString().substring(0, 6);
        List<Long> ids = tx.execute(status -> {
            var warehouse = warehouses.save(com.nbh.erp.warehouse.entity.Warehouse.builder()
                    .code(prefix).name("Search WH").isActive(true).build());
            var category = categories.save(com.nbh.erp.category.entity.Category.builder().code(prefix).name(prefix).build());
            var active = products.save(com.nbh.erp.product.entity.Product.builder()
                    .sku(prefix + "-ACT").name(prefix + " Active").category(category).defaultWarehouse(warehouse)
                    .isActive(true).status("ACTIVE").build());
            var inactive = products.save(com.nbh.erp.product.entity.Product.builder()
                    .sku(prefix + "-INA").name(prefix + " Inactive").category(category).defaultWarehouse(warehouse)
                    .isActive(false).status("INACTIVE").build());
            var draft = products.save(com.nbh.erp.product.entity.Product.builder()
                    .sku(prefix + "-DRF").name(prefix + " Draft").category(category).defaultWarehouse(warehouse)
                    .isActive(false).status("DRAFT").build());
            return List.of(active.getId(), inactive.getId(), draft.getId());
        });

        var options = (List<SalesReturnController.ProductOption>) salesReturnController.products(prefix).getData();
        var returnedIds = options.stream().map(SalesReturnController.ProductOption::id).toList();
        assertTrue(returnedIds.contains(ids.get(0)), "Active product must appear in Sales Return product search");
        assertTrue(returnedIds.contains(ids.get(1)), "Inactive product must appear in Sales Return product search");
        assertFalse(returnedIds.contains(ids.get(2)), "Draft product must NOT appear in Sales Return product search");

        assertDoesNotThrow(() -> salesReturnService.requireRejectedProduct(ids.get(0)));
        assertDoesNotThrow(() -> salesReturnService.requireRejectedProduct(ids.get(1)));
        assertThrows(BusinessException.class, () -> salesReturnService.requireRejectedProduct(ids.get(2)));
    }

    @Test
    void tripWithDeliveredOutcomeCompletesWithoutRequiringPaymentOrReturn() {
        String key = "OPT-" + UUID.randomUUID().toString().substring(0, 8);
        List<Long> ids = tx.execute(status -> {
            var customer = customers.save(com.nbh.erp.customer.entity.Customer.builder()
                    .customerCode(key).name("Optional Customer").creditLimit(new BigDecimal("10000")).isActive(true).build());
            var warehouse = warehouses.save(com.nbh.erp.warehouse.entity.Warehouse.builder()
                    .code(key).name("Optional WH").isActive(true).build());
            var category = categories.save(com.nbh.erp.category.entity.Category.builder().code(key).name(key).build());
            var product = products.save(com.nbh.erp.product.entity.Product.builder()
                    .sku(key).name("Optional Item").category(category).defaultWarehouse(warehouse)
                    .sellingPrice(new BigDecimal("50")).costPrice(new BigDecimal("1")).isActive(true).build());
            stock.increaseStock(warehouse.getId(), product.getId(), new BigDecimal("10"), new BigDecimal("1"), "GRN", key, "Init");
            var trip = trips.save(Delivery.builder()
                    .deliveryNumber(key).warehouse(warehouse).status("IN_TRANSIT")
                    .departureTime(LocalDateTime.now().minusHours(2)).startOdometer(10d).invoices(new ArrayList<>()).build());
            var invoice = Invoice.builder()
                    .invoiceNumber("INV-" + key).customer(customer).warehouse(warehouse)
                    .invoiceDate(LocalDate.now(ZoneId.of("Asia/Colombo")))
                    .status("COMPLETED").subtotal(new BigDecimal("100")).cashDiscountAmount(BigDecimal.ZERO)
                    .netTotal(new BigDecimal("100")).balanceAmount(new BigDecimal("100"))
                    .stockDeducted(true).delivery(trip).deliveryStatus("OUT_FOR_DELIVERY").items(new ArrayList<>()).build();
            invoice.getItems().add(InvoiceItem.builder()
                    .invoice(invoice).product(product).warehouse(warehouse)
                    .quantity(new BigDecimal("2")).unitPrice(new BigDecimal("50"))
                    .costPrice(new BigDecimal("1")).totalPrice(new BigDecimal("100")).build());
            invoices.saveAndFlush(invoice);
            trip.getInvoices().add(invoice);
            trips.saveAndFlush(trip);
            return List.of(trip.getId(), invoice.getId());
        });

        Long tripId = ids.get(0);
        Long invoiceId = ids.get(1);
        completion.recordOutcome(tripId, invoiceId, new DeliveryCompletionService.OutcomeRequest("DELIVERED", null, null));
        var invDto = invoiceService.getInvoiceById(invoiceId);
        var entry = new InvoiceReconciliation(invoiceId, invDto.getRecordVersion(), List.of(), List.of(), "");
        var completed = completion.complete(tripId, UpdateDeliveryStatusRequest.builder()
                .returnTime(LocalDateTime.now()).endOdometer(20d).notes("Delivered without payment").reconciliation(List.of(entry)).build());
        assertEquals("DELIVERED", completed.getStatus());
        assertEquals(0, new BigDecimal("100").compareTo(invoiceService.getInvoiceById(invoiceId).getBalanceAmount()));
    }
}
