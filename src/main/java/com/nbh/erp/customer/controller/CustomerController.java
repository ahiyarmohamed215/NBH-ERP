package com.nbh.erp.customer.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.customer.dto.CreateCustomerRequest;
import com.nbh.erp.customer.dto.CustomerDto;
import com.nbh.erp.customer.service.CustomerService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/customers")
@RequiredArgsConstructor
@Tag(name = "Customer Management", description = "Customer master APIs")
public class CustomerController {

    private final CustomerService customerService;
    private final com.nbh.erp.customer.service.PosCustomerAccess posCustomers;

    @GetMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER')")
    @Operation(summary = "List all customers")
    public ResponseEntity<ApiResponse<List<CustomerDto>>> getAllCustomers(@RequestParam(defaultValue = "false") boolean includeInactive) {
        return ResponseEntity.ok(ApiResponse.ok(includeInactive ? customerService.getDirectoryCustomers() : customerService.getAllCustomers()));
    }

    @GetMapping("/pos")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('ONHOLD') or T(com.nbh.erp.security.SecurityUtils).canCreate('SALES')")
    public ResponseEntity<ApiResponse<List<CustomerDto>>> getPosCustomers(
            @RequestParam(required = false) Long deliveryRouteId){
        return ResponseEntity.ok(ApiResponse.ok(posCustomers.customers(deliveryRouteId)));
    }

    @GetMapping("/active")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER')")
    @Operation(summary = "List active customers")
    public ResponseEntity<ApiResponse<List<CustomerDto>>> getActiveCustomers() {
        return ResponseEntity.ok(ApiResponse.ok(customerService.getActiveCustomers()));
    }

    @GetMapping("/search")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER')")
    @Operation(summary = "Search customers by name, code or phone")
    public ResponseEntity<ApiResponse<List<CustomerDto>>> searchCustomers(@RequestParam(required = false, defaultValue = "") String query) {
        return ResponseEntity.ok(ApiResponse.ok(customerService.searchCustomers(query)));
    }

    @GetMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('CUSTOMER')")
    @Operation(summary = "Get customer by ID")
    public ResponseEntity<ApiResponse<CustomerDto>> getCustomerById(@PathVariable String id) {
        return ResponseEntity.ok(ApiResponse.ok(customerService.getCustomerByIdOrPublicId(id)));
    }
    public ResponseEntity<ApiResponse<CustomerDto>> legacyGetCustomerById(Long id) {
        return ResponseEntity.ok(ApiResponse.ok(customerService.getCustomerById(id)));
    }

    @PostMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('CUSTOMER')")
    @Operation(summary = "Create a new customer")
    public ResponseEntity<ApiResponse<CustomerDto>> createCustomer(@Valid @RequestBody CreateCustomerRequest request) {
        CustomerDto created = customerService.createCustomer(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Customer created successfully", created));
    }

    @PutMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('CUSTOMER')")
    @Operation(summary = "Update customer details")
    public ResponseEntity<ApiResponse<CustomerDto>> updateCustomer(
            @PathVariable Long id,
            @Valid @RequestBody CreateCustomerRequest request
    ) {
        CustomerDto updated = customerService.updateCustomer(id, request);
        return ResponseEntity.ok(ApiResponse.ok("Customer updated successfully", updated));
    }

    @PatchMapping("/{id}/toggle-active")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('CUSTOMER') or T(com.nbh.erp.security.SecurityUtils).canDelete('CUSTOMER')")
    @Operation(summary = "Toggle customer active status")
    public ResponseEntity<ApiResponse<Void>> toggleActive(@PathVariable Long id) {
        customerService.toggleActive(id);
        return ResponseEntity.ok(ApiResponse.ok("Customer status updated", null));
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('CUSTOMER') or T(com.nbh.erp.security.SecurityUtils).canDelete('CUSTOMER')")
    public ResponseEntity<ApiResponse<CustomerDto>> changeStatus(@PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.common.dto.RecordStatusRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(customerService.changeStatus(id, request.status(), request.reason())));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canDelete('CUSTOMER')")
    @Operation(summary = "Delete a customer")
    public ResponseEntity<Void> deleteCustomer(@PathVariable Long id) {
        customerService.deleteCustomer(id);
        return ResponseEntity.noContent().build();
    }
}
