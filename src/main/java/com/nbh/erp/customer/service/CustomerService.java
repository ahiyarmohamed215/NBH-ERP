package com.nbh.erp.customer.service;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.DuplicateResourceException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.customer.dto.CreateCustomerRequest;
import com.nbh.erp.customer.dto.CustomerDto;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CustomerService {
    @org.springframework.beans.factory.annotation.Autowired private com.nbh.erp.recyclebin.RecycleBinService recycleBin;

    private final CustomerRepository customerRepository;
    private final CustomerAccountService accounts;
    private final InvoiceRepository invoiceRepository;
    private final AuditLogService auditLogService;
    private final CustomerAssignmentPolicy assignmentPolicy;

    @Transactional(readOnly = true)
    public List<CustomerDto> getAllCustomers() {
        return customerRepository.findByIsActiveTrue().stream()
                .map(c -> accounts.enrich(CustomerDto.from(c)))
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<CustomerDto> getDirectoryCustomers() {
        return customerRepository.findAll().stream().map(c -> accounts.enrich(CustomerDto.from(c))).toList();
    }

    @Transactional(readOnly = true)
    public List<CustomerDto> getActiveCustomers() {
        return customerRepository.findByIsActiveTrue().stream()
                .map(c -> accounts.enrich(CustomerDto.from(c)))
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<CustomerDto> searchCustomers(String query) {
        if (!StringUtils.hasText(query)) {
            return getAllCustomers();
        }
        return customerRepository.searchCustomers(query).stream()
                .map(c -> accounts.enrich(CustomerDto.from(c)))
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public Customer findEntityByIdOrPublicId(String idOrPublicId) {
        if (idOrPublicId == null || idOrPublicId.isBlank()) {
            throw new ResourceNotFoundException("Customer identifier cannot be blank");
        }
        if (idOrPublicId.matches("^\\d+$")) {
            return customerRepository.findById(Long.valueOf(idOrPublicId))
                    .orElseThrow(() -> new ResourceNotFoundException("Customer", "id", idOrPublicId));
        }
        if (idOrPublicId.startsWith("cus_")) {
            return customerRepository.findByPublicId(idOrPublicId)
                    .orElseThrow(() -> new ResourceNotFoundException("Customer", "publicId", idOrPublicId));
        }
        return customerRepository.findByCustomerCode(idOrPublicId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", "customerCode", idOrPublicId));
    }

    @Transactional(readOnly = true)
    public CustomerDto getCustomerByIdOrPublicId(String idOrPublicId) {
        Customer customer = findEntityByIdOrPublicId(idOrPublicId);
        customer.requireNotDeleted();
        return accounts.enrich(CustomerDto.from(customer));
    }

    @Transactional(readOnly = true)
    public CustomerDto getCustomerById(Long id) {
        Customer customer = customerRepository.findByIdAndIsActiveTrue(id)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", "id", id));
        return accounts.enrich(CustomerDto.from(customer));
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public CustomerDto createCustomer(CreateCustomerRequest request) {
        String code = request.getCustomerCode();
        if (!StringUtils.hasText(code)) {
            long count = customerRepository.count() + 1;
            code = String.format("CUST-%04d", count);
        } else {
            code = code.trim().toUpperCase();
        }

        if (customerRepository.existsByCustomerCode(code)) {
            throw new DuplicateResourceException("Customer", "code", code);
        }

        List<Long> groupIds = request.getEffectiveCustomerGroupIds();
        Set<com.nbh.erp.customergroup.entity.CustomerGroup> groups = new java.util.LinkedHashSet<>();
        if (groupIds != null && !groupIds.isEmpty()) {
            groups.addAll(assignmentPolicy.customerGroups(groupIds));
        }
        com.nbh.erp.customergroup.entity.CustomerGroup primaryGroup = groups.isEmpty() ? null : groups.iterator().next();

        Customer customer = Customer.builder()
                .customerCode(code)
                .name(request.getName().trim())
                .contactPerson(request.getContactPerson())
                .phone(request.getPhone())
                .email(request.getEmail())
                .address(request.getAddress())
                .creditLimit(request.getCreditLimit() != null ? request.getCreditLimit() : BigDecimal.ZERO)
                .currentBalance(BigDecimal.ZERO)
                .customerGroup(primaryGroup)
                .customerGroups(groups)
                .draft(Boolean.TRUE.equals(request.getDraft()))
                .isActive(!Boolean.TRUE.equals(request.getDraft()))
                .build();

        Customer saved = customerRepository.save(customer);

        auditLogService.log("CUSTOMER_CREATE", "CUSTOMERS", "Customer", saved.getCustomerCode(),
                String.format("Created customer '%s' (Code: %s, Phone: %s)", saved.getName(), saved.getCustomerCode(), saved.getPhone()));

        return CustomerDto.from(saved);
    }

    @Transactional
    public CustomerDto updateCustomer(Long id, CreateCustomerRequest request) {
        boolean hasGroupUpdate = request.getCustomerGroupIds() != null
                || request.getCustomerGroupId() != null
                || request.getRouteIds() != null
                || request.getRouteId() != null;
        List<com.nbh.erp.customergroup.entity.CustomerGroup> requestedGroups = hasGroupUpdate
                ? assignmentPolicy.customerGroups(request.getEffectiveCustomerGroupIds())
                : null;

        Customer customer = customerRepository.findAnyByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", "id", id));
        customer.requireNotDeleted();

        if (!Boolean.TRUE.equals(customer.getDraft())) {
            if (Boolean.TRUE.equals(request.getDraft())) throw new BusinessException("An existing customer cannot be changed to a draft");
        }

        // Enforce that only authorized staff can edit
        SecurityUtils.enforceCanEdit("CUSTOMER", "Customer: " + customer.getName());

        if (StringUtils.hasText(request.getCustomerCode())) {
            String newCode = request.getCustomerCode().trim().toUpperCase();
            customerRepository.findByCustomerCode(newCode).ifPresent(existing -> {
                if (!existing.getId().equals(id)) {
                    throw new DuplicateResourceException("Customer", "code", newCode);
                }
            });
            customer.setCustomerCode(newCode);
        }

        customer.setName(request.getName().trim());
        customer.setContactPerson(request.getContactPerson());
        customer.setPhone(request.getPhone());
        customer.setEmail(request.getEmail());
        customer.setAddress(request.getAddress());
        if (request.getDraft() != null && Boolean.TRUE.equals(customer.getDraft())) {
            customer.setDraft(request.getDraft());
            customer.setIsActive(!request.getDraft());
        }
        if (request.getCreditLimit() != null) {
            customer.setCreditLimit(request.getCreditLimit());
        }
        if (requestedGroups != null) {
            Set<com.nbh.erp.customergroup.entity.CustomerGroup> nextGroups = new java.util.LinkedHashSet<>(requestedGroups);
            com.nbh.erp.customergroup.entity.CustomerGroup primaryGroup = requestedGroups.isEmpty() ? null : requestedGroups.get(0);
            customer.setCustomerGroup(null);
            customer.getCustomerGroups().clear();
            customer.getCustomerGroups().addAll(nextGroups);
            customer.setCustomerGroup(primaryGroup);
        }

        Customer saved = customerRepository.save(customer);

        auditLogService.log("CUSTOMER_UPDATE", "CUSTOMERS", "Customer", saved.getCustomerCode(),
                String.format("Updated customer details for '%s' (Code: %s)", saved.getName(), saved.getCustomerCode()));

        return CustomerDto.from(saved);
    }

    @Transactional
    public void toggleActive(Long id) {
        Customer customer = customerRepository.findAnyByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", "id", id));

        SecurityUtils.enforceCanEdit("CUSTOMER", "Customer: " + customer.getName());
        if (Boolean.TRUE.equals(customer.getDraft())) {
            throw new BusinessException("Continue and save the draft customer in Edit before changing status");
        }

        customer.setIsActive(!customer.getIsActive());
        customerRepository.save(customer);

        auditLogService.log("CUSTOMER_STATUS", "CUSTOMERS", "Customer", customer.getCustomerCode(),
                String.format("Set customer '%s' (Code: %s) active status to %s", customer.getName(), customer.getCustomerCode(), customer.getIsActive()));
    }

    @Transactional
    public CustomerDto changeStatus(Long id, String target, String reason) {
        reason = com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
        if (!Set.of("ACTIVE", "INACTIVE").contains(target)) throw new BusinessException("Customer status must be ACTIVE or INACTIVE");
        Customer customer = customerRepository.findAnyByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", "id", id));
        SecurityUtils.enforceCanEdit("CUSTOMER", "Customer: " + customer.getName());
        customer.requireNotDeleted();
        if (Boolean.TRUE.equals(customer.getDraft())) {
            throw new BusinessException("Continue and save the draft customer in Edit before changing status");
        }
        boolean active = "ACTIVE".equals(target);
        if (Boolean.TRUE.equals(customer.getIsActive()) != active) customer.setStatusReason(reason);
        customer.setIsActive(active);
        Customer saved = customerRepository.save(customer);
        auditLogService.log("CUSTOMER_STATUS", "CUSTOMERS", "Customer", saved.getCustomerCode(),
                "Set customer status to " + target + ": " + reason);
        return accounts.enrich(CustomerDto.from(saved));
    }

    @Transactional
    public void deleteCustomer(Long id) {
        // Enforce ERP policy: records cannot be deleted once created
        recycleBin.delete("CUSTOMER", id);
    }
}
