package com.nbh.erp.quotation.service;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.quotation.dto.CreateQuotationRequest;
import com.nbh.erp.quotation.dto.QuotationDto;
import com.nbh.erp.quotation.entity.Quotation;
import com.nbh.erp.quotation.entity.QuotationItem;
import com.nbh.erp.quotation.repository.QuotationRepository;
import com.nbh.erp.sales.dto.CreateInvoiceRequest;
import com.nbh.erp.sales.dto.InvoiceDto;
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
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Slf4j
@Service
@RequiredArgsConstructor
public class QuotationService {

    private final QuotationRepository quotationRepository;
    private final CustomerRepository customerRepository;
    private final ProductRepository productRepository;
    private final WarehouseRepository warehouseRepository;
    private final DocumentSequenceService sequenceService;
    private final AuditLogService auditLogService;
    private final InvoiceService invoiceService;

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
        return PagedResponse.from(page);
    }

    @Transactional(readOnly = true)
    public QuotationDto getQuotationById(Long id) {
        Quotation quotation = quotationRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Quotation", "id", id));
        CustomerRepository.requireActive(quotation.getCustomer());
        return QuotationDto.from(quotation);
    }

    @Transactional
    public QuotationDto createQuotation(CreateQuotationRequest request) {
        Customer customer = null;
        if (request.getCustomerId() != null) {
            customer = customerRepository.findByIdForUpdate(request.getCustomerId())
                    .orElse(null);
        } else if (request.getCustomerName() != null && !request.getCustomerName().isBlank()) {
            List<Customer> matching = customerRepository.searchCustomers(request.getCustomerName().trim());
            if (!matching.isEmpty()) {
                customer = matching.get(0);
            }
        }

        if (customer != null && Boolean.FALSE.equals(customer.getIsActive())) {
            throw new BusinessException("Cannot issue quotation for inactive customer: " + customer.getName());
        }

        String quotationNumber = sequenceService.generateQuotationNumber();
        LocalDate qDate = request.getQuotationDate() != null ? request.getQuotationDate() : LocalDate.now();
        LocalDateTime validUntil = request.getValidUntil() != null
                ? request.getValidUntil()
                : qDate.plusDays(30).atTime(23, 59, 59);

        String initialStatus = "CREATED";
        if (request.getStatus() != null && !request.getStatus().isBlank()) {
            String s = request.getStatus().trim().toUpperCase();
            if (List.of("DRAFT", "CREATED", "CANCELLED", "PENDING", "ACCEPTED", "REJECTED").contains(s)) {
                initialStatus = s;
            }
        }

        boolean isDraft = "DRAFT".equalsIgnoreCase(initialStatus);
        if (isDraft) {
            boolean hasCustomer = (request.getCustomerName() != null && !request.getCustomerName().trim().isEmpty())
                    || request.getCustomerId() != null
                    || customer != null;
            boolean hasNotes = (request.getNotes() != null && !request.getNotes().trim().isEmpty())
                    || (request.getTerms() != null && !request.getTerms().trim().isEmpty());
            boolean hasContact = (request.getCustomerPhone() != null && !request.getCustomerPhone().trim().isEmpty())
                    || (request.getCustomerEmail() != null && !request.getCustomerEmail().trim().isEmpty());
            boolean hasItems = request.getItems() != null && !request.getItems().isEmpty();
            if (!hasCustomer && !hasNotes && !hasContact && !hasItems) {
                throw new BusinessException("Please fill at least one text field to save as draft");
            }
        }

        String custAddress = request.getCustomerAddress();
        if (customer != null && (custAddress == null || custAddress.isBlank())) {
            custAddress = customer.getAddress();
        }

        Quotation quotation = Quotation.builder()
                .quotationNumber(quotationNumber)
                .customer(customer)
                .customerName(customer != null ? customer.getName() : request.getCustomerName())
                .customerPhone(customer != null ? customer.getPhone() : request.getCustomerPhone())
                .customerEmail(customer != null ? customer.getEmail() : request.getCustomerEmail())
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
                int qty = itemReq.getQuantity() != null && itemReq.getQuantity() > 0 ? itemReq.getQuantity() : 1;
                BigDecimal unitPrice = itemReq.getUnitPrice() != null ? itemReq.getUnitPrice()
                        : (product != null && product.getSellingPrice() != null ? product.getSellingPrice() : BigDecimal.ZERO);
                BigDecimal discRate = itemReq.getDiscountRate() != null ? itemReq.getDiscountRate() : BigDecimal.ZERO;
                if (discRate.compareTo(new BigDecimal("20")) > 0) {
                    discRate = new BigDecimal("20");
                }
                BigDecimal discAmount = itemReq.getDiscountAmount() != null ? itemReq.getDiscountAmount() : BigDecimal.ZERO;

                BigDecimal gross = unitPrice.multiply(BigDecimal.valueOf(qty));
                BigDecimal rateDisc = discRate.signum() > 0 ? gross.multiply(discRate).divide(BigDecimal.valueOf(100), 2, java.math.RoundingMode.HALF_UP) : BigDecimal.ZERO;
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
            Customer customer = customerRepository.findByIdForUpdate(request.getCustomerId()).orElseThrow(() -> new BusinessException("Unknown customer"));
            quotation.setCustomer(customer);
            if (customer != null) {
                quotation.setCustomerName(customer.getName());
                quotation.setCustomerPhone(customer.getPhone());
                quotation.setCustomerEmail(customer.getEmail());
                quotation.setCustomerAddress(request.getCustomerAddress() != null && !request.getCustomerAddress().isBlank() ? request.getCustomerAddress() : customer.getAddress());
            }
        } else if (request.getCustomerName() != null) {
            quotation.setCustomer(null);
            quotation.setCustomerName(request.getCustomerName());
            if (request.getCustomerPhone() != null) quotation.setCustomerPhone(request.getCustomerPhone());
            if (request.getCustomerEmail() != null) quotation.setCustomerEmail(request.getCustomerEmail());
            if (request.getCustomerAddress() != null) quotation.setCustomerAddress(request.getCustomerAddress());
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
                int qty = itemReq.getQuantity() != null && itemReq.getQuantity() > 0 ? itemReq.getQuantity() : 1;
                BigDecimal unitPrice = itemReq.getUnitPrice() != null ? itemReq.getUnitPrice() : BigDecimal.ZERO;
                BigDecimal discRate = itemReq.getDiscountRate() != null ? itemReq.getDiscountRate() : BigDecimal.ZERO;
                if (discRate.compareTo(new BigDecimal("20")) > 0) {
                    discRate = new BigDecimal("20");
                }
                BigDecimal discAmount = itemReq.getDiscountAmount() != null ? itemReq.getDiscountAmount() : BigDecimal.ZERO;
                BigDecimal gross = unitPrice.multiply(BigDecimal.valueOf(qty));
                BigDecimal rateDisc = discRate.signum() > 0 ? gross.multiply(discRate).divide(BigDecimal.valueOf(100), 2, java.math.RoundingMode.HALF_UP) : BigDecimal.ZERO;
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
        quotation.setCancelledAt(LocalDateTime.now());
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
                if (qi.getUnitPrice().compareTo(qi.getProduct().getSellingPrice()) != 0) throw new BusinessException("Quotation price differs from catalog; update and approve the quotation before conversion");
                if (pId != null) {
                    invoiceItems.add(CreateInvoiceRequest.CreateInvoiceItemRequest.builder()
                            .productId(pId)
                            .quantity(BigDecimal.valueOf(qi.getQuantity()))
                            .unitPrice(qi.getUnitPrice())
                            .discountRate(qi.getDiscountRate())
                            .discountAmount(qi.getDiscountAmount())
                            .build());
                }
            }
        }

        if (invoiceItems.isEmpty()) throw new BusinessException("Quotation has no invoiceable lines");

        CreateInvoiceRequest invoiceRequest = CreateInvoiceRequest.builder()
                .warehouseId(warehouse.getId())
                .customerId(quotation.getCustomer() != null ? quotation.getCustomer().getId() : null)
                .paymentType("CREDIT")
                .hold(false)
                .invoiceDate(LocalDate.now())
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
}
