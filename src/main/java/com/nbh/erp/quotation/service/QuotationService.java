package com.nbh.erp.quotation.service;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.common.service.IdempotencyService;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.quotation.dto.CreateQuotationFromHeldRequest;
import com.nbh.erp.quotation.dto.CreateQuotationRequest;
import com.nbh.erp.quotation.dto.QuotationDto;
import com.nbh.erp.quotation.entity.Quotation;
import com.nbh.erp.quotation.entity.QuotationItem;
import com.nbh.erp.quotation.repository.QuotationRepository;
import com.nbh.erp.sales.dto.CreateInvoiceRequest;
import com.nbh.erp.sales.dto.InvoiceDto;
import com.nbh.erp.sales.dto.InvoiceWarehouseSection;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.entity.InvoiceItem;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.sales.service.HeldBillStaff;
import com.nbh.erp.sales.service.InvoiceService;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.sequence.service.DocumentSequenceService;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class QuotationService {

    private final QuotationRepository quotationRepository;
    private final CustomerRepository customerRepository;
    private final ProductRepository productRepository;
    private final WarehouseRepository warehouseRepository;
    private final InvoiceRepository invoiceRepository;
    private final HeldBillStaff heldStaff;
    private final IdempotencyService idempotency;
    private final Clock businessClock;
    private final DocumentSequenceService sequenceService;
    private final AuditLogService auditLogService;
    private final InvoiceService invoiceService;

    public record ReviewedCustomerSummary(
            Long id,
            String code,
            String name,
            String address,
            String phone,
            String email,
            int billCount,
            BigDecimal totalAmount
    ) {}

    public record ReviewedBillsResponse(
            List<InvoiceDto> bills,
            int totalCount,
            BigDecimal totalAmount,
            List<ReviewedCustomerSummary> customers
    ) {}

    @Transactional(readOnly = true)
    public ReviewedBillsResponse getReviewedHeldBills(
            Long customerId,
            String query,
            LocalDate startDate,
            LocalDate endDate
    ) {
        String search = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        List<Invoice> allReviewed = invoiceRepository.findByStatusIn(Set.of("STOCK_ADJUSTED")).stream()
                .filter(i -> i.getHeldNumber() != null && i.getMergedInvoiceId() == null)
                .filter(i -> i.getCustomer() != null && Boolean.TRUE.equals(i.getCustomer().getIsActive()))
                .toList();

        // Build distinct list of existing active customers who have warehouse-reviewed bills.
        Map<Long, List<Invoice>> byCustomer = new LinkedHashMap<>();
        for (Invoice bill : allReviewed) {
            byCustomer.computeIfAbsent(bill.getCustomer().getId(), ignored -> new ArrayList<>()).add(bill);
        }
        List<ReviewedCustomerSummary> customerSummaries = byCustomer.values().stream()
                .map(group -> {
                    Customer c = group.getFirst().getCustomer();
                    BigDecimal sum = group.stream()
                            .map(b -> b.getNetTotal() != null ? b.getNetTotal() : BigDecimal.ZERO)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    return new ReviewedCustomerSummary(
                            c.getId(),
                            c.getCustomerCode(),
                            c.getName(),
                            c.getAddress(),
                            c.getPhone(),
                            c.getEmail(),
                            group.size(),
                            sum
                    );
                })
                .sorted(Comparator.comparing(ReviewedCustomerSummary::name, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                        .thenComparing(ReviewedCustomerSummary::address, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .toList();

        List<InvoiceDto> rows = allReviewed.stream()
                .filter(i -> customerId == null || Objects.equals(i.getCustomer().getId(), customerId))
                .filter(i -> {
                    LocalDate billDate = i.getInvoiceDate() != null
                            ? i.getInvoiceDate()
                            : (i.getCreatedAt() != null ? i.getCreatedAt().toLocalDate() : null);
                    if (startDate != null && (billDate == null || billDate.isBefore(startDate))) return false;
                    if (endDate != null && (billDate == null || billDate.isAfter(endDate))) return false;
                    return true;
                })
                .filter(i -> {
                    if (search.isBlank()) return true;
                    Customer c = i.getCustomer();
                    String haystack = String.join(" ",
                            Objects.toString(i.getHeldNumber(), ""),
                            Objects.toString(c.getName(), ""),
                            Objects.toString(c.getCustomerCode(), ""),
                            Objects.toString(c.getAddress(), ""),
                            Objects.toString(c.getPhone(), ""),
                            Objects.toString(i.getCreatedBy(), "")
                    ).toLowerCase(Locale.ROOT);
                    return haystack.contains(search);
                })
                .sorted(Comparator.comparing(
                        (Invoice i) -> i.getReviewedAt() != null ? i.getReviewedAt() : i.getCreatedAt(),
                        Comparator.nullsLast(Comparator.reverseOrder())
                ).thenComparing(Invoice::getId, Comparator.reverseOrder()))
                .map(InvoiceDto::from)
                .toList();

        heldStaff.enrich(rows);

        BigDecimal totalAmount = rows.stream()
                .map(r -> r.getNetTotal() != null ? r.getNetTotal() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        return new ReviewedBillsResponse(rows, rows.size(), totalAmount, customerSummaries);
    }

    private String resolveHeldQuotationStatus(String rawStatus) {
        if (rawStatus == null || rawStatus.isBlank()) {
            return "CREATED";
        }
        String normalized = rawStatus.trim().toUpperCase(Locale.ROOT);
        if ("DRAFT".equals(normalized) || "CREATED".equals(normalized)) {
            return normalized;
        }
        throw new BusinessException("Quotation status must be DRAFT or CREATED");
    }

    private void populateQuotationFromHeldBills(
            Quotation quotation,
            Customer customer,
            List<Invoice> sources,
            CreateQuotationFromHeldRequest request,
            String targetStatus
    ) {
        BigDecimal discountPercent = request.getDiscountPercent() != null ? request.getDiscountPercent() : BigDecimal.ZERO;
        if (discountPercent.signum() < 0
                || discountPercent.compareTo(new BigDecimal("20")) > 0
                || discountPercent.stripTrailingZeros().scale() > 2) {
            throw new BusinessException("Overall discount percentage must be between 0 and 20 with up to two decimal places");
        }

        LocalDate qDate = request.getQuotationDate() != null
                ? request.getQuotationDate()
                : (quotation.getQuotationDate() != null ? quotation.getQuotationDate() : LocalDate.now(businessClock));
        String sourceIdsJoined = sources.stream().map(b -> String.valueOf(b.getId())).collect(Collectors.joining(","));
        String sourceNumbersJoined = sources.stream().map(Invoice::getHeldNumber).collect(Collectors.joining(","));
        String notes = request.getNotes() != null && !request.getNotes().isBlank() ? request.getNotes().trim() : null;
        String terms = request.getTerms() != null && !request.getTerms().isBlank() ? request.getTerms().trim() : null;

        quotation.setCustomer(customer);
        quotation.setCustomerName(customer.getName());
        quotation.setCustomerPhone(customer.getPhone());
        quotation.setCustomerEmail(customer.getEmail());
        quotation.setCustomerAddress(customer.getAddress());
        quotation.setQuotationDate(qDate);
        quotation.setValidUntil(request.getValidUntil());
        quotation.setDiscountPercent(discountPercent.signum() > 0 ? discountPercent : BigDecimal.ZERO);
        quotation.setSourceHeldBillIds(sourceIdsJoined);
        quotation.setSourceHeldNumbers(sourceNumbersJoined);
        quotation.setStatus(targetStatus);
        quotation.setNotes(notes);
        quotation.setTerms(terms);
        quotation.getItems().clear();

        BigDecimal subtotal = BigDecimal.ZERO;
        BigDecimal sourceBillDiscounts = BigDecimal.ZERO;
        BigDecimal rawTaxTotal = BigDecimal.ZERO;

        for (Invoice bill : sources) {
            sourceBillDiscounts = sourceBillDiscounts.add(safe(bill.getDiscountAmount()));
            rawTaxTotal = rawTaxTotal.add(safe(bill.getTaxAmount()));
            List<InvoiceItem> orderedItems = bill.getItems().stream()
                    .sorted(Comparator.comparing(InvoiceItem::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();
            for (InvoiceItem line : orderedItems) {
                BigDecimal qty = safe(line.getQuantity());
                BigDecimal unitPrice = safe(line.getUnitPrice());
                BigDecimal lineGross = qty.multiply(unitPrice).setScale(2, RoundingMode.HALF_UP);
                BigDecimal lineNet = line.getTotalPrice() != null ? line.getTotalPrice().setScale(2, RoundingMode.HALF_UP) : lineGross;
                BigDecimal lineDiscTotal = lineGross.subtract(lineNet).max(BigDecimal.ZERO);
                BigDecimal discRate = safe(line.getDiscountRate());
                Warehouse wh = line.fulfillmentWarehouse();

                QuotationItem qItem = QuotationItem.builder()
                        .product(line.getProduct())
                        .productSku(line.getProduct() != null ? line.getProduct().getSku() : "SKU")
                        .productName(line.getProduct() != null ? line.getProduct().getName() : "Product")
                        .warehouseId(wh != null ? wh.getId() : null)
                        .warehouseName(wh != null ? wh.getName() : null)
                        .sourceHeldNumber(bill.getHeldNumber())
                        .quantity(qty)
                        .unitPrice(unitPrice)
                        .discountRate(discRate)
                        .discountAmount(lineDiscTotal)
                        .totalPrice(lineNet)
                        .build();
                quotation.addItem(qItem);
                subtotal = subtotal.add(lineNet);
            }
        }

        BigDecimal discountBase = subtotal.subtract(sourceBillDiscounts).max(BigDecimal.ZERO);
        BigDecimal overallDiscount = discountPercent.signum() > 0
                ? discountBase.multiply(discountPercent).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        BigDecimal totalDiscount = sourceBillDiscounts.add(overallDiscount);

        BigDecimal taxAmount;
        if (overallDiscount.signum() == 0) {
            taxAmount = rawTaxTotal.setScale(2, RoundingMode.HALF_UP);
        } else {
            taxAmount = BigDecimal.ZERO;
            for (Invoice bill : sources) {
                BigDecimal billRate = safe(bill.getTaxRate());
                if (billRate.signum() <= 0) continue;
                BigDecimal billBase = safe(bill.getSubtotal()).subtract(safe(bill.getDiscountAmount())).max(BigDecimal.ZERO);
                BigDecimal billOverallDisc = billBase.multiply(discountPercent).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
                BigDecimal billTaxable = billBase.subtract(billOverallDisc).max(BigDecimal.ZERO);
                taxAmount = taxAmount.add(billTaxable.multiply(billRate).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP));
            }
        }

        BigDecimal grandTotal = subtotal.subtract(totalDiscount).add(taxAmount).max(BigDecimal.ZERO);

        quotation.setSubtotal(subtotal.setScale(2, RoundingMode.HALF_UP));
        quotation.setDiscountAmount(totalDiscount.setScale(2, RoundingMode.HALF_UP));
        quotation.setTaxAmount(taxAmount.setScale(2, RoundingMode.HALF_UP));
        quotation.setTotalAmount(grandTotal.setScale(2, RoundingMode.HALF_UP));
    }

    private record ValidatedHeldSelection(Customer customer, List<Invoice> sources) {}

    private ValidatedHeldSelection validateHeldSelection(CreateQuotationFromHeldRequest request) {
        if (request.getCustomerId() == null) {
            throw new BusinessException("Select an existing customer");
        }
        Customer customer = customerRepository.findById(request.getCustomerId())
                .orElseThrow(() -> new BusinessException("Selected customer does not exist"));
        if (!Boolean.TRUE.equals(customer.getIsActive())) {
            throw new BusinessException("Cannot issue quotation for inactive customer: " + customer.getName());
        }

        List<Long> ids = request.getHeldBillIds();
        if (ids == null || ids.isEmpty() || ids.size() > 100 || new HashSet<>(ids).size() != ids.size()) {
            throw new BusinessException("Select 1 to 100 distinct warehouse-reviewed onhold bills");
        }

        List<Invoice> sources = new ArrayList<>(ids.size());
        for (Long id : ids) {
            Invoice bill = invoiceRepository.findById(id)
                    .orElseThrow(() -> new BusinessException("Selected onhold bill was not found"));
            if (bill.getHeldNumber() == null || !"STOCK_ADJUSTED".equals(bill.getStatus()) || bill.getMergedInvoiceId() != null) {
                throw new BusinessException("Only uninvoiced warehouse-reviewed onhold bills can be added to a quotation ("
                        + Objects.toString(bill.getDocumentNumber(), "#" + id) + ")");
            }
            if (bill.getCustomer() == null || !Objects.equals(bill.getCustomer().getId(), customer.getId())) {
                throw new BusinessException("All selected onhold bills must belong to the chosen customer");
            }
            if (bill.getItems() == null || bill.getItems().isEmpty()) {
                throw new BusinessException("Onhold bill " + bill.getHeldNumber() + " contains no products");
            }
            sources.add(bill);
        }

        sources.sort(Comparator.comparing(Invoice::getInvoiceDate, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(Invoice::getId));
        return new ValidatedHeldSelection(customer, sources);
    }

    @Transactional
    public QuotationDto createFromHeldBills(CreateQuotationFromHeldRequest request) {
        var ticket = idempotency.reserve("createQuotationFromHeld", request);
        if (ticket != null && ticket.getResourceId() != null) {
            return getQuotationById(ticket.getResourceId());
        }

        String targetStatus = resolveHeldQuotationStatus(request.getStatus());
        ValidatedHeldSelection selection = validateHeldSelection(request);

        Quotation quotation = Quotation.builder()
                .quotationNumber(sequenceService.generateQuotationNumber())
                .items(new ArrayList<>())
                .build();
        populateQuotationFromHeldBills(quotation, selection.customer(), selection.sources(), request, targetStatus);

        Quotation saved = quotationRepository.saveAndFlush(quotation);

        String username = SecurityUtils.getCurrentUsername().orElse("system");
        auditLogService.log(
                "QUOTATION_CREATE",
                "Quotation",
                saved.getQuotationNumber(),
                String.format("%s %s %s for customer '%s' from onhold bills [%s] totaling %s by %s",
                        "DRAFT".equals(targetStatus) ? "Draft quotation" : "Quotation",
                        saved.getQuotationNumber(),
                        "DRAFT".equals(targetStatus) ? "saved" : "created",
                        saved.getCustomerName(),
                        saved.getSourceHeldNumbers(),
                        saved.getTotalAmount(),
                        username)
        );

        return idempotency.complete(ticket, saved.getId(), enrichDto(QuotationDto.from(saved), selection.sources()));
    }

    @Transactional
    public QuotationDto updateFromHeldBills(Long id, CreateQuotationFromHeldRequest request) {
        Quotation quotation = quotationRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Quotation", "id", id));
        if (!"DRAFT".equals(quotation.getStatus())) {
            throw new BusinessException("Only draft quotations can be updated.");
        }

        String targetStatus = resolveHeldQuotationStatus(request.getStatus());
        ValidatedHeldSelection selection = validateHeldSelection(request);
        populateQuotationFromHeldBills(quotation, selection.customer(), selection.sources(), request, targetStatus);

        Quotation saved = quotationRepository.saveAndFlush(quotation);

        String username = SecurityUtils.getCurrentUsername().orElse("system");
        auditLogService.log(
                "QUOTATION_UPDATE",
                "Quotation",
                saved.getQuotationNumber(),
                String.format("%s %s %s for customer '%s' from onhold bills [%s] totaling %s by %s",
                        "DRAFT".equals(targetStatus) ? "Draft quotation" : "Quotation",
                        saved.getQuotationNumber(),
                        "DRAFT".equals(targetStatus) ? "updated" : "finalized",
                        saved.getCustomerName(),
                        saved.getSourceHeldNumbers(),
                        saved.getTotalAmount(),
                        username)
        );

        return enrichDto(QuotationDto.from(saved), selection.sources());
    }

    private QuotationDto enrichDto(QuotationDto dto, List<Invoice> sourceBills) {
        if (dto == null) return null;
        Map<Long, Invoice> byId = new LinkedHashMap<>();
        for (Invoice bill : sourceBills) {
            if (bill != null && bill.getId() != null) byId.put(bill.getId(), bill);
        }
        applyWarehouseSections(dto, byId);
        return dto;
    }

    private void attachWarehouseSections(List<QuotationDto> dtos) {
        if (dtos == null || dtos.isEmpty()) return;
        Set<Long> allIds = new LinkedHashSet<>();
        for (QuotationDto dto : dtos) {
            if (dto.getSourceHeldBillIds() != null) allIds.addAll(dto.getSourceHeldBillIds());
        }
        Map<Long, Invoice> byId = new LinkedHashMap<>();
        if (!allIds.isEmpty()) {
            for (Invoice inv : invoiceRepository.findAllById(allIds)) {
                byId.put(inv.getId(), inv);
            }
        }
        for (QuotationDto dto : dtos) {
            applyWarehouseSections(dto, byId);
        }
    }

    private void applyWarehouseSections(QuotationDto dto, Map<Long, Invoice> billsById) {
        List<Long> heldIds = dto.getSourceHeldBillIds() != null ? dto.getSourceHeldBillIds() : List.of();
        List<Invoice> matched = heldIds.stream().map(billsById::get).filter(Objects::nonNull).toList();
        int dtoItemCount = dto.getItems() != null ? dto.getItems().size() : 0;
        int matchedItemCount = matched.stream().mapToInt(b -> b.getItems() != null ? b.getItems().size() : 0).sum();
        if (!matched.isEmpty() && matched.size() == heldIds.size() && matchedItemCount == dtoItemCount) {
            dto.setWarehouseSections(InvoiceWarehouseSection.from(matched));
            return;
        }
        if (dto.getItems() == null || dto.getItems().stream().noneMatch(i -> i.getSourceHeldNumber() != null && !i.getSourceHeldNumber().isBlank())) {
            return;
        }
        Map<String, Invoice> byNumber = new LinkedHashMap<>();
        for (Invoice bill : matched) {
            if (bill.getHeldNumber() != null) byNumber.put(bill.getHeldNumber(), bill);
        }
        Map<String, List<QuotationDto.QuotationItemDto>> grouped = new LinkedHashMap<>();
        for (QuotationDto.QuotationItemDto item : dto.getItems()) {
            String whKey = item.getWarehouseId() != null
                    ? String.valueOf(item.getWarehouseId())
                    : Objects.toString(item.getWarehouseName(), "DEFAULT");
            String billKey = Objects.toString(item.getSourceHeldNumber(), "ITEMS");
            grouped.computeIfAbsent(whKey + "||" + billKey, ignored -> new ArrayList<>()).add(item);
        }
        List<InvoiceWarehouseSection> sections = new ArrayList<>();
        long syntheticWh = -1L;
        long syntheticBill = -1L;
        for (List<QuotationDto.QuotationItemDto> groupItems : grouped.values()) {
            QuotationDto.QuotationItemDto first = groupItems.getFirst();
            String billNumber = first.getSourceHeldNumber() != null ? first.getSourceHeldNumber() : "Items";
            Invoice src = byNumber.get(billNumber);
            Long whId = first.getWarehouseId() != null ? first.getWarehouseId() : syntheticWh--;
            String whName = first.getWarehouseName() != null && !first.getWarehouseName().isBlank() ? first.getWarehouseName() : "Warehouse";
            String whCode = "";
            if (src != null && src.getWarehouse() != null && Objects.equals(src.getWarehouse().getId(), whId) && src.getWarehouse().getCode() != null) {
                whCode = src.getWarehouse().getCode();
            }
            Long billId = src != null ? src.getId() : syntheticBill--;
            LocalDate billDate = src != null ? src.getInvoiceDate() : dto.getQuotationDate();
            BigDecimal secTotal = groupItems.stream().map(i -> safe(i.getTotalPrice())).reduce(BigDecimal.ZERO, BigDecimal::add);
            List<InvoiceDto.InvoiceItemDto> converted = groupItems.stream()
                    .map(i -> InvoiceDto.InvoiceItemDto.builder()
                            .id(i.getId())
                            .productId(i.getProductId())
                            .productSku(i.getProductSku())
                            .productName(i.getProductName())
                            .warehouseId(whId)
                            .warehouseName(whName)
                            .quantity(safe(i.getQuantity()))
                            .unitPrice(safe(i.getUnitPrice()))
                            .discountRate(safe(i.getDiscountRate()))
                            .discountAmount(safe(i.getDiscountAmount()))
                            .totalPrice(safe(i.getTotalPrice()))
                            .build())
                    .toList();
            sections.add(new InvoiceWarehouseSection(whId, whCode, whName, billId, billNumber,
                    converted, secTotal, BigDecimal.ZERO, BigDecimal.ZERO, secTotal, null, null, billDate));
        }
        sections.sort(Comparator.comparing(InvoiceWarehouseSection::warehouseName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                .thenComparing(InvoiceWarehouseSection::billNumber, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));
        dto.setWarehouseSections(sections);
    }

    @Transactional(readOnly = true)
    public PagedResponse<QuotationDto> searchQuotations(
            Long customerId,
            String status,
            LocalDate startDate,
            LocalDate endDate,
            String query,
            Pageable pageable
    ) {
        Page<QuotationDto> page = quotationRepository
                .searchQuotations(customerId, status, startDate, endDate, query, pageable)
                .map(QuotationDto::from);
        attachWarehouseSections(page.getContent());
        return PagedResponse.from(page);
    }

    @Transactional(readOnly = true)
    public QuotationDto getQuotationById(Long id) {
        Quotation quotation = quotationRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Quotation", "id", id));
        CustomerRepository.requireActive(quotation.getCustomer());
        QuotationDto dto = QuotationDto.from(quotation);
        attachWarehouseSections(List.of(dto));
        return dto;
    }

    @Transactional
    public QuotationDto createQuotation(CreateQuotationRequest request) {
        if (request.getCustomerId() == null) {
            throw new BusinessException("Select an existing customer to create a quotation");
        }
        Customer customer = customerRepository.findByIdForUpdate(request.getCustomerId())
                .orElseThrow(() -> new BusinessException("Selected customer does not exist"));

        if (Boolean.FALSE.equals(customer.getIsActive())) {
            throw new BusinessException("Cannot issue quotation for inactive customer: " + customer.getName());
        }

        String quotationNumber = sequenceService.generateQuotationNumber();
        LocalDate qDate = request.getQuotationDate() != null ? request.getQuotationDate() : LocalDate.now(businessClock);
        LocalDateTime validUntil = request.getValidUntil();

        String initialStatus = "CREATED";
        if (request.getStatus() != null && !request.getStatus().isBlank()) {
            String s = request.getStatus().trim().toUpperCase();
            if (List.of("DRAFT", "CREATED", "CANCELLED", "PENDING", "ACCEPTED", "REJECTED").contains(s)) {
                initialStatus = s;
            }
        }

        String custAddress = request.getCustomerAddress();
        if (custAddress == null || custAddress.isBlank()) {
            custAddress = customer.getAddress();
        }

        Quotation quotation = Quotation.builder()
                .quotationNumber(quotationNumber)
                .customer(customer)
                .customerName(customer.getName())
                .customerPhone(customer.getPhone())
                .customerEmail(customer.getEmail())
                .customerAddress(custAddress)
                .quotationDate(qDate)
                .validUntil(validUntil)
                .status(initialStatus)
                .notes(request.getNotes())
                .terms(request.getTerms())
                .items(new ArrayList<>())
                .build();

        BigDecimal subtotal = BigDecimal.ZERO;
        BigDecimal totalDiscount = request.getDiscountAmount() != null ? request.getDiscountAmount() : BigDecimal.ZERO;
        BigDecimal taxAmount = request.getTaxAmount() != null ? request.getTaxAmount() : BigDecimal.ZERO;

        if (request.getItems() != null && !request.getItems().isEmpty()) {
            for (CreateQuotationRequest.CreateQuotationItemRequest itemReq : request.getItems()) {
                Product product = null;
                if (itemReq.getProductId() != null) {
                    product = productRepository.findById(itemReq.getProductId()).orElse(null);
                }

                String pName = itemReq.getProductName() != null ? itemReq.getProductName()
                        : (product != null ? product.getName() : "Product Item");
                String pSku = itemReq.getProductSku() != null ? itemReq.getProductSku()
                        : (product != null ? product.getSku() : "SKU");
                BigDecimal qty = itemReq.getQuantity() != null && itemReq.getQuantity().signum() > 0
                        ? itemReq.getQuantity() : BigDecimal.ONE;
                BigDecimal unitPrice = itemReq.getUnitPrice() != null ? itemReq.getUnitPrice()
                        : (product != null && product.getSellingPrice() != null ? product.getSellingPrice() : BigDecimal.ZERO);
                BigDecimal discRate = itemReq.getDiscountRate() != null ? itemReq.getDiscountRate() : BigDecimal.ZERO;
                if (discRate.compareTo(new BigDecimal("20")) > 0) {
                    discRate = new BigDecimal("20");
                }
                BigDecimal discAmount = itemReq.getDiscountAmount() != null ? itemReq.getDiscountAmount() : BigDecimal.ZERO;

                BigDecimal gross = unitPrice.multiply(qty);
                BigDecimal rateDisc = discRate.signum() > 0 ? gross.multiply(discRate).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP) : BigDecimal.ZERO;
                BigDecimal itemTotal = itemReq.getTotalPrice() != null ? itemReq.getTotalPrice()
                        : gross.subtract(rateDisc).subtract(discAmount);

                QuotationItem item = QuotationItem.builder()
                        .product(product)
                        .productSku(pSku)
                        .productName(pName)
                        .quantity(qty)
                        .unitPrice(unitPrice)
                        .discountRate(discRate)
                        .discountAmount(discAmount)
                        .totalPrice(itemTotal)
                        .build();

                quotation.addItem(item);
                subtotal = subtotal.add(itemTotal);
            }
        } else if (request.getTotalAmount() != null && request.getTotalAmount().compareTo(BigDecimal.ZERO) > 0) {
            subtotal = request.getTotalAmount();
        }

        quotation.setSubtotal(subtotal);
        quotation.setDiscountAmount(totalDiscount);
        quotation.setTaxAmount(taxAmount);
        BigDecimal grandTotal = subtotal.subtract(totalDiscount).add(taxAmount);
        quotation.setTotalAmount(grandTotal.compareTo(BigDecimal.ZERO) < 0 ? BigDecimal.ZERO : grandTotal);

        Quotation saved = quotationRepository.save(quotation);

        String username = SecurityUtils.getCurrentUsername().orElse("system");
        auditLogService.log(
                "QUOTATION_CREATE",
                "Quotation",
                saved.getQuotationNumber(),
                String.format("Quotation %s created for customer '%s' totaling %s by %s",
                        saved.getQuotationNumber(),
                        saved.getCustomerName(),
                        saved.getTotalAmount(),
                        username)
        );

        return QuotationDto.from(saved);
    }

    public boolean canManageAllQuotations() {
        return SecurityUtils.isAdministrator()
                || SecurityUtils.hasRole("ROLE_MANAGER")
                || SecurityUtils.hasRole("ROLE_DIRECTOR")
                || SecurityUtils.hasAuthority("SALES_VIEW_ALL");
    }

    public void enforceModifyAccess(Quotation quotation) {
        CustomerRepository.requireActive(quotation.getCustomer());
        SecurityUtils.enforceCanEdit("QUOTATION", quotation.getQuotationNumber());
        String currentUsername = SecurityUtils.getCurrentUsername().orElse(null);
        if (!canManageAllQuotations() && !Objects.equals(quotation.getCreatedBy(), currentUsername)) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "Access Denied: Quotation '" + quotation.getQuotationNumber() + "' was prepared by '" +
                    quotation.getCreatedBy() + "'. Only the creator or an authorized supervisor can modify, cancel, or delete it."
            );
        }
    }

    @Transactional
    public QuotationDto updateQuotation(Long id, CreateQuotationRequest request) {
        Quotation quotation = quotationRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Quotation", "id", id));
        enforceModifyAccess(quotation);

        if (quotation.getSourceHeldBillIds() != null && !quotation.getSourceHeldBillIds().isBlank()) {
            throw new BusinessException("Quotations generated from warehouse-reviewed onhold bills cannot be edited manually. Cancel and create a new quotation instead.");
        }
        if ("CONVERTED".equals(quotation.getStatus()) || "CANCELLED".equals(quotation.getStatus())) {
            throw new BusinessException("Cannot update quotation " + quotation.getQuotationNumber() + " because it is already " + quotation.getStatus().toLowerCase() + ".");
        }

        if (request.getStatus() != null && !request.getStatus().isBlank()) {
            String s = request.getStatus().trim().toUpperCase();
            if (List.of("DRAFT", "CREATED", "CANCELLED", "PENDING", "ACCEPTED", "REJECTED").contains(s)) {
                quotation.setStatus(s);
            }
        }

        if (request.getCustomerId() != null) {
            Customer customer = customerRepository.findByIdForUpdate(request.getCustomerId())
                    .orElseThrow(() -> new BusinessException("Unknown customer"));
            if (!Boolean.TRUE.equals(customer.getIsActive())) {
                throw new BusinessException("Cannot assign inactive customer: " + customer.getName());
            }
            quotation.setCustomer(customer);
            quotation.setCustomerName(customer.getName());
            quotation.setCustomerPhone(customer.getPhone());
            quotation.setCustomerEmail(customer.getEmail());
            quotation.setCustomerAddress(request.getCustomerAddress() != null && !request.getCustomerAddress().isBlank()
                    ? request.getCustomerAddress() : customer.getAddress());
        }

        if (request.getValidUntil() != null) quotation.setValidUntil(request.getValidUntil());
        if (request.getNotes() != null) quotation.setNotes(request.getNotes());
        if (request.getTerms() != null) quotation.setTerms(request.getTerms());

        BigDecimal subtotal = BigDecimal.ZERO;
        if (request.getItems() != null && !request.getItems().isEmpty()) {
            quotation.getItems().clear();
            for (CreateQuotationRequest.CreateQuotationItemRequest itemReq : request.getItems()) {
                Product product = itemReq.getProductId() != null
                        ? productRepository.findById(itemReq.getProductId()).orElse(null) : null;
                BigDecimal qty = itemReq.getQuantity() != null && itemReq.getQuantity().signum() > 0
                        ? itemReq.getQuantity() : BigDecimal.ONE;
                BigDecimal unitPrice = itemReq.getUnitPrice() != null ? itemReq.getUnitPrice() : BigDecimal.ZERO;
                BigDecimal discRate = itemReq.getDiscountRate() != null ? itemReq.getDiscountRate() : BigDecimal.ZERO;
                if (discRate.compareTo(new BigDecimal("20")) > 0) {
                    discRate = new BigDecimal("20");
                }
                BigDecimal discAmount = itemReq.getDiscountAmount() != null ? itemReq.getDiscountAmount() : BigDecimal.ZERO;
                BigDecimal gross = unitPrice.multiply(qty);
                BigDecimal rateDisc = discRate.signum() > 0 ? gross.multiply(discRate).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP) : BigDecimal.ZERO;
                BigDecimal itemTotal = itemReq.getTotalPrice() != null ? itemReq.getTotalPrice()
                        : gross.subtract(rateDisc).subtract(discAmount);

                QuotationItem item = QuotationItem.builder()
                        .product(product)
                        .productSku(itemReq.getProductSku())
                        .productName(itemReq.getProductName())
                        .quantity(qty)
                        .unitPrice(unitPrice)
                        .discountRate(discRate)
                        .discountAmount(discAmount)
                        .totalPrice(itemTotal)
                        .build();

                quotation.addItem(item);
                subtotal = subtotal.add(itemTotal);
            }
        } else if (request.getTotalAmount() != null) {
            subtotal = request.getTotalAmount();
        } else {
            subtotal = quotation.getSubtotal() != null ? quotation.getSubtotal() : BigDecimal.ZERO;
        }

        quotation.setSubtotal(subtotal);

        BigDecimal totalDiscount = request.getDiscountAmount() != null ? request.getDiscountAmount() : quotation.getDiscountAmount();
        BigDecimal taxAmount = request.getTaxAmount() != null ? request.getTaxAmount() : quotation.getTaxAmount();
        if (totalDiscount == null) totalDiscount = BigDecimal.ZERO;
        if (taxAmount == null) taxAmount = BigDecimal.ZERO;

        quotation.setDiscountAmount(totalDiscount);
        quotation.setTaxAmount(taxAmount);
        BigDecimal grandTotal = subtotal.subtract(totalDiscount).add(taxAmount);
        quotation.setTotalAmount(grandTotal.compareTo(BigDecimal.ZERO) < 0 ? BigDecimal.ZERO : grandTotal);

        Quotation saved = quotationRepository.save(quotation);
        String username = SecurityUtils.getCurrentUsername().orElse("system");
        auditLogService.log(
                "QUOTATION_UPDATE",
                "Quotation",
                saved.getQuotationNumber(),
                String.format("Quotation %s updated for customer '%s' totaling %s by %s",
                        saved.getQuotationNumber(),
                        saved.getCustomerName(),
                        saved.getTotalAmount(),
                        username)
        );
        return QuotationDto.from(saved);
    }

    @Transactional
    public QuotationDto cancelQuotation(Long id, String reason) {
        Quotation quotation = quotationRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Quotation", "id", id));
        enforceModifyAccess(quotation);

        if ("CONVERTED".equals(quotation.getStatus())) {
            throw new BusinessException("Cannot cancel quotation " + quotation.getQuotationNumber() + " because it is already converted to invoice " + quotation.getConvertedInvoiceNumber());
        }
        if ("CANCELLED".equals(quotation.getStatus())) {
            throw new BusinessException("Quotation " + quotation.getQuotationNumber() + " is already cancelled.");
        }

        String trimmedReason = (reason != null) ? reason.trim() : "";
        if (trimmedReason.isEmpty()) {
            throw new BusinessException("Cancellation reason is required to cancel quotation " + quotation.getQuotationNumber());
        }

        String currentUsername = SecurityUtils.getCurrentUsername().orElse("system");
        quotation.setStatus("CANCELLED");
        quotation.setCancelReason(trimmedReason);
        quotation.setCancelledAt(LocalDateTime.now(businessClock));
        quotation.setCancelledBy(currentUsername);

        Quotation saved = quotationRepository.save(quotation);

        auditLogService.log(
                "QUOTATION_CANCEL",
                "Quotation",
                saved.getQuotationNumber(),
                String.format("Quotation %s cancelled by %s. Reason: %s",
                        saved.getQuotationNumber(),
                        currentUsername,
                        trimmedReason)
        );

        return QuotationDto.from(saved);
    }

    @Transactional
    public void deleteQuotation(Long id) {
        Quotation quotation = quotationRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Quotation", "id", id));
        enforceModifyAccess(quotation);
        SecurityUtils.enforceNoDelete("Quotation", id);
    }

    @Transactional
    public InvoiceDto convertToInvoice(Long id, Long warehouseId) {
        Quotation quotation = quotationRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Quotation", "id", id));
        CustomerRepository.requireActive(quotation.getCustomer());

        if (quotation.getSourceHeldBillIds() != null && !quotation.getSourceHeldBillIds().isBlank()) {
            throw new BusinessException("This quotation was generated from warehouse-reviewed onhold bills. Create the commercial invoice from Onhold Bills so stock is not deducted twice.");
        }
        if ("CONVERTED".equals(quotation.getStatus())) {
            throw new BusinessException("Quotation " + quotation.getQuotationNumber() + " has already been converted to invoice " + quotation.getConvertedInvoiceNumber());
        }
        if ("CANCELLED".equals(quotation.getStatus())) {
            throw new BusinessException("Cannot convert cancelled quotation " + quotation.getQuotationNumber());
        }
        if ("DRAFT".equals(quotation.getStatus())) {
            throw new BusinessException("Draft quotation " + quotation.getQuotationNumber() + " cannot be converted to invoice. Please create/finalize the quotation first.");
        }

        Warehouse warehouse;
        if (warehouseId != null) {
            warehouse = warehouseRepository.findById(warehouseId)
                    .orElseThrow(() -> new ResourceNotFoundException("Warehouse", "id", warehouseId));
        } else {
            warehouse = warehouseRepository.findByIsActiveTrue().stream().findFirst()
                    .orElseGet(() -> warehouseRepository.findAll().stream().findFirst()
                            .orElseThrow(() -> new BusinessException("No active warehouse found to fulfill quotation conversion")));
        }

        List<CreateInvoiceRequest.CreateInvoiceItemRequest> invoiceItems = new ArrayList<>();
        if (quotation.getItems() != null && !quotation.getItems().isEmpty()) {
            for (QuotationItem qi : quotation.getItems()) {
                Long pId = qi.getProduct() != null ? qi.getProduct().getId() : null;
                if (pId == null) throw new BusinessException("Link every quotation line to a product before conversion");
                if (qi.getUnitPrice().compareTo(qi.getProduct().getSellingPrice()) != 0) {
                    throw new BusinessException("Quotation price differs from catalog; update and approve the quotation before conversion");
                }
                invoiceItems.add(CreateInvoiceRequest.CreateInvoiceItemRequest.builder()
                        .productId(pId)
                        .quantity(qi.getQuantity())
                        .unitPrice(qi.getUnitPrice())
                        .discountRate(qi.getDiscountRate())
                        .discountAmount(qi.getDiscountAmount())
                        .build());
            }
        }

        if (invoiceItems.isEmpty()) throw new BusinessException("Quotation has no invoiceable lines");

        CreateInvoiceRequest invoiceRequest = CreateInvoiceRequest.builder()
                .warehouseId(warehouse.getId())
                .customerId(quotation.getCustomer() != null ? quotation.getCustomer().getId() : null)
                .paymentType("CREDIT")
                .hold(false)
                .invoiceDate(LocalDate.now(businessClock))
                .notes("Converted from Quotation " + quotation.getQuotationNumber())
                .items(invoiceItems)
                .build();

        InvoiceDto invoiceDto = invoiceService.createInvoice(invoiceRequest);

        quotation.setStatus("CONVERTED");
        quotation.setConvertedInvoiceId(invoiceDto.getId());
        quotation.setConvertedInvoiceNumber(invoiceDto.getInvoiceNumber());
        quotationRepository.save(quotation);

        auditLogService.log(
                "QUOTATION_CONVERT",
                "Quotation",
                quotation.getQuotationNumber(),
                String.format("Quotation %s converted to Commercial Invoice %s",
                        quotation.getQuotationNumber(),
                        invoiceDto.getInvoiceNumber())
        );

        return invoiceDto;
    }

    private static BigDecimal safe(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }
}
