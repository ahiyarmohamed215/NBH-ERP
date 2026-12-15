package com.nbh.erp;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.pdf.service.PdfGenerationService;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.quotation.dto.CreateQuotationFromHeldRequest;
import com.nbh.erp.quotation.dto.CreateQuotationRequest;
import com.nbh.erp.quotation.dto.QuotationDto;
import com.nbh.erp.quotation.service.QuotationService;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.InvoiceItem;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
@WithMockUser(username = "admin_user", authorities = {"ROLE_ADMIN", "SALES_CREATE", "QUOTATION_MANAGE"})
class QuotationFromHeldBillsIntegrationTest {

    @MockitoBean
    private com.nbh.erp.customer.service.PosCustomerAccess posCustomerAccess;

    @Autowired
    private QuotationService quotationService;

    @Autowired
    private PdfGenerationService pdfGenerationService;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private WarehouseRepository warehouseRepository;

    @Autowired
    private ProductRepository productRepository;

    @Autowired
    private InvoiceRepository invoiceRepository;

    @Autowired
    private StockService stockService;

    private String suffix;
    private Warehouse warehouse;
    private Customer customerAlpha;
    private Customer customerBeta;
    private Customer customerInactive;
    private Product productA;
    private Product productB;

    @BeforeEach
    void setUp() {
        suffix = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        warehouse = warehouseRepository.save(Warehouse.builder()
                .code("WH-QT-" + suffix)
                .name("Main Warehouse " + suffix)
                .isActive(true)
                .build());

        customerAlpha = customerRepository.save(Customer.builder()
                .customerCode("CA-" + suffix)
                .name("Alpha Hardware " + suffix)
                .address("12 Galle Road, Colombo")
                .phone("0771112222")
                .creditLimit(BigDecimal.valueOf(500000))
                .currentBalance(BigDecimal.ZERO)
                .isActive(true)
                .build());

        customerBeta = customerRepository.save(Customer.builder()
                .customerCode("CB-" + suffix)
                .name("Beta Traders " + suffix)
                .address("45 Kandy Road, Kelaniya")
                .phone("0773334444")
                .creditLimit(BigDecimal.valueOf(500000))
                .currentBalance(BigDecimal.ZERO)
                .isActive(true)
                .build());

        customerInactive = customerRepository.save(Customer.builder()
                .customerCode("CI-" + suffix)
                .name("Inactive Builders " + suffix)
                .creditLimit(BigDecimal.ZERO)
                .currentBalance(BigDecimal.ZERO)
                .isActive(false)
                .build());

        productA = productRepository.save(Product.builder()
                .sku("SKU-A-" + suffix)
                .name("Steel Rod 10mm " + suffix)
                .sellingPrice(new BigDecimal("1000.00"))
                .costPrice(new BigDecimal("700.00"))
                .isActive(true)
                .build());

        productB = productRepository.save(Product.builder()
                .sku("SKU-B-" + suffix)
                .name("PVC Pipe 2in " + suffix)
                .sellingPrice(new BigDecimal("600.00"))
                .costPrice(new BigDecimal("400.00"))
                .isActive(true)
                .build());

        stockService.increaseStock(warehouse.getId(), productA.getId(), new BigDecimal("50.00"), new BigDecimal("700.00"), "GRN", "TEST-" + suffix, "Opening");
    }

    private Invoice saveHeldBill(
            Customer customer,
            String heldNumber,
            String status,
            Long mergedInvoiceId,
            Product product,
            BigDecimal qty,
            BigDecimal unitPrice,
            BigDecimal lineNet
    ) {
        Invoice invoice = Invoice.builder()
                .heldNumber(heldNumber)
                .customer(customer)
                .warehouse(warehouse)
                .invoiceDate(LocalDate.now())
                .status(status)
                .mergedInvoiceId(mergedInvoiceId)
                .paymentType("CREDIT")
                .subtotal(lineNet)
                .discountAmount(BigDecimal.ZERO)
                .taxRate(BigDecimal.ZERO)
                .taxAmount(BigDecimal.ZERO)
                .netTotal(lineNet)
                .reviewedAt("STOCK_ADJUSTED".equals(status) ? LocalDateTime.now() : null)
                .items(new ArrayList<>())
                .build();
        if (product != null) {
            BigDecimal gross = qty.multiply(unitPrice);
            InvoiceItem item = InvoiceItem.builder()
                    .invoice(invoice)
                    .product(product)
                    .warehouse(warehouse)
                    .quantity(qty)
                    .unitPrice(unitPrice)
                    .costPrice(product.getCostPrice())
                    .discountRate(BigDecimal.ZERO)
                    .discountAmount(gross.subtract(lineNet).max(BigDecimal.ZERO))
                    .totalPrice(lineNet)
                    .build();
            invoice.getItems().add(item);
        }
        return invoiceRepository.saveAndFlush(invoice);
    }

    @Test
    void getReviewedHeldBillsReturnsOnlyActiveUnmergedStockAdjustedAndFiltersByCustomer() {
        Invoice alpha1 = saveHeldBill(customerAlpha, "HLD-A1-" + suffix, "STOCK_ADJUSTED", null, productA, new BigDecimal("2.00"), new BigDecimal("1000.00"), new BigDecimal("2000.00"));
        Invoice alpha2 = saveHeldBill(customerAlpha, "HLD-A2-" + suffix, "STOCK_ADJUSTED", null, productB, new BigDecimal("5.00"), new BigDecimal("600.00"), new BigDecimal("3000.00"));
        Invoice beta1 = saveHeldBill(customerBeta, "HLD-B1-" + suffix, "STOCK_ADJUSTED", null, productA, new BigDecimal("1.00"), new BigDecimal("1000.00"), new BigDecimal("1000.00"));
        Invoice unreviewed = saveHeldBill(customerAlpha, "HLD-U1-" + suffix, "SENT_TO_WAREHOUSE", null, productA, new BigDecimal("1.00"), new BigDecimal("1000.00"), new BigDecimal("1000.00"));
        Invoice merged = saveHeldBill(customerAlpha, "HLD-M1-" + suffix, "STOCK_ADJUSTED", 999999L, productA, new BigDecimal("1.00"), new BigDecimal("1000.00"), new BigDecimal("1000.00"));
        Invoice cancelled = saveHeldBill(customerAlpha, "HLD-C1-" + suffix, "CANCELLED", null, productA, new BigDecimal("1.00"), new BigDecimal("1000.00"), new BigDecimal("1000.00"));
        Invoice inactive = saveHeldBill(customerInactive, "HLD-I1-" + suffix, "STOCK_ADJUSTED", null, productA, new BigDecimal("1.00"), new BigDecimal("1000.00"), new BigDecimal("1000.00"));

        var allForSuffix = quotationService.getReviewedHeldBills(null, suffix, null, null);
        List<Long> returnedIds = allForSuffix.bills().stream().map(b -> b.getId()).toList();
        assertEquals(3, allForSuffix.totalCount());
        assertTrue(returnedIds.containsAll(List.of(alpha1.getId(), alpha2.getId(), beta1.getId())));
        assertFalse(returnedIds.contains(unreviewed.getId()));
        assertFalse(returnedIds.contains(merged.getId()));
        assertFalse(returnedIds.contains(cancelled.getId()));
        assertFalse(returnedIds.contains(inactive.getId()));
        assertEquals(0, new BigDecimal("6000.00").compareTo(allForSuffix.totalAmount()));

        List<Long> customerIds = allForSuffix.customers().stream().map(QuotationService.ReviewedCustomerSummary::id).toList();
        assertTrue(customerIds.contains(customerAlpha.getId()));
        assertTrue(customerIds.contains(customerBeta.getId()));
        assertFalse(customerIds.contains(customerInactive.getId()));

        var alphaOnly = quotationService.getReviewedHeldBills(null, "Alpha Hardware " + suffix, null, null);
        assertEquals(2, alphaOnly.totalCount());
        assertEquals(0, new BigDecimal("5000.00").compareTo(alphaOnly.totalAmount()));
        assertTrue(alphaOnly.bills().stream().allMatch(b -> customerAlpha.getId().equals(b.getCustomerId())));
    }

    @Test
    void createFromHeldBillsConsolidatesCalculatesDiscountLeavesBillsUntouchedAndGeneratesPdf() {
        BigDecimal stockBefore = stockService.getAvailableStock(warehouse.getId(), productA.getId());
        Invoice bill1 = saveHeldBill(customerAlpha, "HLD-Q1-" + suffix, "STOCK_ADJUSTED", null, productA, new BigDecimal("2.50"), new BigDecimal("1000.00"), new BigDecimal("2500.00"));
        Invoice bill2 = saveHeldBill(customerAlpha, "HLD-Q2-" + suffix, "STOCK_ADJUSTED", null, productB, new BigDecimal("2.50"), new BigDecimal("600.00"), new BigDecimal("1500.00"));

        CreateQuotationFromHeldRequest request = CreateQuotationFromHeldRequest.builder()
                .customerId(customerAlpha.getId())
                .heldBillIds(List.of(bill1.getId(), bill2.getId()))
                .discountPercent(new BigDecimal("10.00"))
                .notes("Prices valid for 30 days")
                .build();

        QuotationDto created = quotationService.createFromHeldBills(request);
        assertNotNull(created.getId());
        assertNotNull(created.getQuotationNumber());
        assertEquals("CREATED", created.getStatus());
        assertNull(created.getValidUntil());
        assertEquals(customerAlpha.getId(), created.getCustomerId());
        assertEquals(customerAlpha.getCustomerCode(), created.getCustomerCode());
        assertEquals(2, created.getSourceBillCount());
        assertEquals(List.of(bill1.getId(), bill2.getId()), created.getSourceHeldBillIds());
        assertEquals(List.of(bill1.getHeldNumber(), bill2.getHeldNumber()), created.getSourceHeldNumbers());
        assertEquals(2, created.getItems().size());
        assertEquals(0, new BigDecimal("4000.00").compareTo(created.getSubtotal()));
        assertEquals(0, new BigDecimal("10.00").compareTo(created.getDiscountPercent()));
        assertEquals(0, new BigDecimal("400.00").compareTo(created.getDiscountAmount()));
        assertEquals(0, new BigDecimal("3600.00").compareTo(created.getTotalAmount()));
        assertTrue(created.getItems().stream().anyMatch(i ->
                bill1.getHeldNumber().equals(i.getSourceHeldNumber())
                        && warehouse.getName().equals(i.getWarehouseName())
                        && new BigDecimal("2.50").compareTo(i.getQuantity()) == 0));

        // Warehouse -> onhold bill breakdown sections mirror commercial invoices.
        assertNotNull(created.getWarehouseSections());
        assertEquals(2, created.getWarehouseSections().size());
        assertTrue(created.getWarehouseSections().stream().allMatch(s ->
                warehouse.getName().equals(s.warehouseName())
                        && warehouse.getCode().equals(s.warehouseCode())));
        assertEquals(
                java.util.Set.of(bill1.getHeldNumber(), bill2.getHeldNumber()),
                created.getWarehouseSections().stream().map(s -> s.billNumber()).collect(java.util.stream.Collectors.toSet())
        );
        assertEquals(
                0,
                new BigDecimal("4000.00").compareTo(
                        created.getWarehouseSections().stream()
                                .map(s -> s.total())
                                .reduce(BigDecimal.ZERO, BigDecimal::add)
                )
        );
        QuotationDto fetched = quotationService.getQuotationById(created.getId());
        assertNotNull(fetched.getWarehouseSections());
        assertEquals(2, fetched.getWarehouseSections().size());

        // Source held bills stay warehouse-reviewed and unmerged; stock is untouched.
        Invoice refreshed1 = invoiceRepository.findById(bill1.getId()).orElseThrow();
        Invoice refreshed2 = invoiceRepository.findById(bill2.getId()).orElseThrow();
        assertEquals("STOCK_ADJUSTED", refreshed1.getStatus());
        assertNull(refreshed1.getMergedInvoiceId());
        assertEquals("STOCK_ADJUSTED", refreshed2.getStatus());
        assertNull(refreshed2.getMergedInvoiceId());
        assertEquals(0, stockBefore.compareTo(stockService.getAvailableStock(warehouse.getId(), productA.getId())));

        // Held-bill-backed quotations cannot be manually edited or converted directly to invoice.
        CreateQuotationRequest editAttempt = CreateQuotationRequest.builder()
                .customerId(customerAlpha.getId())
                .customerName(customerAlpha.getName())
                .items(List.of(CreateQuotationRequest.CreateQuotationItemRequest.builder()
                        .productId(productA.getId())
                        .quantity(1)
                        .unitPrice(new BigDecimal("1000.00"))
                        .totalPrice(new BigDecimal("1000.00"))
                        .build()))
                .build();
        assertThrows(BusinessException.class, () -> quotationService.updateQuotation(created.getId(), editAttempt));
        assertThrows(BusinessException.class, () -> quotationService.convertToInvoice(created.getId(), warehouse.getId()));

        // PDF bytes are generated properly.
        byte[] pdfBytes = pdfGenerationService.generateQuotationPdf(created.getId());
        assertNotNull(pdfBytes);
        assertTrue(pdfBytes.length > 500, "Generated quotation PDF should be non-trivial");
        assertEquals("%PDF-", new String(pdfBytes, 0, 5, StandardCharsets.US_ASCII));
    }

    @Test
    void rejectsWalkInCrossCustomerUnreviewedAndMergedBills() {
        Invoice alphaBill = saveHeldBill(customerAlpha, "HLD-VA-" + suffix, "STOCK_ADJUSTED", null, productA, BigDecimal.ONE, new BigDecimal("1000.00"), new BigDecimal("1000.00"));
        Invoice betaBill = saveHeldBill(customerBeta, "HLD-VB-" + suffix, "STOCK_ADJUSTED", null, productA, BigDecimal.ONE, new BigDecimal("1000.00"), new BigDecimal("1000.00"));
        Invoice unreviewed = saveHeldBill(customerAlpha, "HLD-VU-" + suffix, "SENT_TO_WAREHOUSE", null, productA, BigDecimal.ONE, new BigDecimal("1000.00"), new BigDecimal("1000.00"));
        Invoice merged = saveHeldBill(customerAlpha, "HLD-VM-" + suffix, "STOCK_ADJUSTED", 888888L, productA, BigDecimal.ONE, new BigDecimal("1000.00"), new BigDecimal("1000.00"));

        // Missing customer (walk-in)
        assertThrows(BusinessException.class, () -> quotationService.createFromHeldBills(
                CreateQuotationFromHeldRequest.builder()
                        .customerId(null)
                        .heldBillIds(List.of(alphaBill.getId()))
                        .build()));
        assertThrows(BusinessException.class, () -> quotationService.createQuotation(
                CreateQuotationRequest.builder()
                        .customerId(null)
                        .customerName("Walk-in Guest")
                        .items(List.of(CreateQuotationRequest.CreateQuotationItemRequest.builder()
                                .productId(productA.getId())
                                .quantity(1)
                                .unitPrice(new BigDecimal("1000.00"))
                                .totalPrice(new BigDecimal("1000.00"))
                                .build()))
                        .build()));

        // Cross-customer selection
        assertThrows(BusinessException.class, () -> quotationService.createFromHeldBills(
                CreateQuotationFromHeldRequest.builder()
                        .customerId(customerAlpha.getId())
                        .heldBillIds(List.of(alphaBill.getId(), betaBill.getId()))
                        .build()));

        // Unreviewed bill
        assertThrows(BusinessException.class, () -> quotationService.createFromHeldBills(
                CreateQuotationFromHeldRequest.builder()
                        .customerId(customerAlpha.getId())
                        .heldBillIds(List.of(unreviewed.getId()))
                        .build()));

        // Already merged bill
        assertThrows(BusinessException.class, () -> quotationService.createFromHeldBills(
                CreateQuotationFromHeldRequest.builder()
                        .customerId(customerAlpha.getId())
                        .heldBillIds(List.of(merged.getId()))
                        .build()));
    }

    @Test
    void saveUpdateAndFinalizeDraftHeldBillQuotation() {
        Invoice bill1 = saveHeldBill(customerAlpha, "HLD-D1-" + suffix, "STOCK_ADJUSTED", null, productA, BigDecimal.ONE, new BigDecimal("1000.00"), new BigDecimal("1000.00"));
        Invoice bill2 = saveHeldBill(customerAlpha, "HLD-D2-" + suffix, "STOCK_ADJUSTED", null, productB, BigDecimal.valueOf(2), new BigDecimal("600.00"), new BigDecimal("1200.00"));

        QuotationDto draft = quotationService.createFromHeldBills(
                CreateQuotationFromHeldRequest.builder()
                        .customerId(customerAlpha.getId())
                        .heldBillIds(List.of(bill1.getId()))
                        .status("DRAFT")
                        .build());
        assertEquals("DRAFT", draft.getStatus());
        assertEquals(0, new BigDecimal("1000.00").compareTo(draft.getTotalAmount()));
        assertEquals(List.of(bill1.getId()), draft.getSourceHeldBillIds());

        QuotationDto updatedDraft = quotationService.updateFromHeldBills(
                draft.getId(),
                CreateQuotationFromHeldRequest.builder()
                        .customerId(customerAlpha.getId())
                        .heldBillIds(List.of(bill1.getId(), bill2.getId()))
                        .status("DRAFT")
                        .build());
        assertEquals("DRAFT", updatedDraft.getStatus());
        assertEquals(0, new BigDecimal("2200.00").compareTo(updatedDraft.getTotalAmount()));
        assertEquals(2, updatedDraft.getSourceBillCount());

        QuotationDto finalized = quotationService.updateFromHeldBills(
                draft.getId(),
                CreateQuotationFromHeldRequest.builder()
                        .customerId(customerAlpha.getId())
                        .heldBillIds(List.of(bill1.getId(), bill2.getId()))
                        .status("CREATED")
                        .build());
        assertEquals("CREATED", finalized.getStatus());
        assertEquals(0, new BigDecimal("2200.00").compareTo(finalized.getTotalAmount()));

        // Once finalized, updateFromHeldBills must reject edits.
        assertThrows(BusinessException.class, () -> quotationService.updateFromHeldBills(
                draft.getId(),
                CreateQuotationFromHeldRequest.builder()
                        .customerId(customerAlpha.getId())
                        .heldBillIds(List.of(bill1.getId()))
                        .status("DRAFT")
                        .build()));
    }
}
