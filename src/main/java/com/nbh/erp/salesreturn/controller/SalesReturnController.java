package com.nbh.erp.salesreturn.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.salesreturn.dto.CreateSalesReturnRequest;
import com.nbh.erp.salesreturn.dto.SalesReturnDto;
import com.nbh.erp.salesreturn.service.SalesReturnService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/sales-returns")
@RequiredArgsConstructor
@PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('SALES_RETURN') or hasAnyAuthority('ROLE_MANAGER','ROLE_DIRECTOR','SALES_VIEW','SALES_VIEW_ALL')")
@Tag(name = "Sales Returns & Credit Notes", description = "Customer returns, inventory restocking, and credit note APIs")
public class SalesReturnController {

    private final SalesReturnService salesReturnService;
    private final com.nbh.erp.salesreturn.service.DeliveryReturnService deliveryReturns;
    @GetMapping("/delivery/{deliveryId}/customer/{customerId}/invoice/{invoiceId}")
    public ApiResponse<?> deliveryInvoice(@PathVariable Long deliveryId,@PathVariable Long customerId,@PathVariable Long invoiceId){return ApiResponse.ok(deliveryReturns.invoiceDetails(deliveryId,customerId,invoiceId));}
    @GetMapping("/customer/{customerId}/invoice/{invoiceId}")
    public ApiResponse<?> customerInvoice(@PathVariable Long customerId,@PathVariable Long invoiceId){return ApiResponse.ok(deliveryReturns.invoiceDetails(null,customerId,invoiceId));}
    @GetMapping("/delivery-drafts")
    public ApiResponse<?> deliveryDrafts(){return ApiResponse.ok(deliveryReturns.savedDrafts());}
    @GetMapping("/delivery-options")
    public ApiResponse<?> deliveryOptions(@RequestParam(required=false) Long customerId){return ApiResponse.ok(deliveryReturns.options(customerId));}
    @GetMapping("/delivery/{deliveryId}/customer/{customerId}/draft")
    public ApiResponse<?> deliveryDraft(@PathVariable Long deliveryId,@PathVariable Long customerId){return ApiResponse.ok(deliveryReturns.get(deliveryId,customerId));}
    @PutMapping("/delivery/{deliveryId}/customer/{customerId}/draft")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN') or T(com.nbh.erp.security.SecurityUtils).canEdit('SALES_RETURN')")
    public ApiResponse<?> saveDeliveryDraft(@PathVariable Long deliveryId,@PathVariable Long customerId,@Valid @RequestBody com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Save request){return ApiResponse.ok(deliveryReturns.save(deliveryId,customerId,request));}
    @PostMapping("/delivery/{deliveryId}/customer/{customerId}/returns")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN')")
    public ApiResponse<?> createDeliveryReturn(@PathVariable Long deliveryId,@PathVariable Long customerId,@Valid @RequestBody com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create request){return ApiResponse.ok(deliveryReturns.create(deliveryId,customerId,request));}
    @PostMapping("/delivery/{deliveryId}/customer/{customerId}/draft/submit")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN') or T(com.nbh.erp.security.SecurityUtils).canEdit('SALES_RETURN')")
    public ApiResponse<?> submitDeliveryDraft(@PathVariable Long deliveryId,@PathVariable Long customerId,@Valid @RequestBody com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Submit request){return ApiResponse.ok(deliveryReturns.submit(deliveryId,customerId,request.expectedVersion()));}
    private final com.nbh.erp.salesreturn.service.SalesReturnReasonService reasonService;
    public record ReasonRequest(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=120) String name) {}
    @GetMapping("/reasons")
    public ApiResponse<?> reasons(){return ApiResponse.ok(reasonService.list());}
    @PostMapping("/reasons")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN') or T(com.nbh.erp.security.SecurityUtils).canEdit('SALES_RETURN')")
    public ApiResponse<?> addReason(@Valid @RequestBody ReasonRequest request){return ApiResponse.ok(reasonService.add(request.name()));}


    @GetMapping
    @Operation(summary = "Search sales returns with filters")
    public ResponseEntity<ApiResponse<PagedResponse<SalesReturnDto>>> searchSalesReturns(
            @RequestParam(required = false) Long warehouseId,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String settlementStatus,
            @RequestParam(required = false) String query,
            @PageableDefault(size = 20) Pageable pageable
    ) {
        String effectiveStatus = (settlementStatus != null && !settlementStatus.isBlank() && !"ALL".equalsIgnoreCase(settlementStatus))
                ? settlementStatus
                : status;
        PagedResponse<SalesReturnDto> response = salesReturnService.searchSalesReturns(warehouseId, customerId, effectiveStatus, query, pageable);
        return ResponseEntity.ok(ApiResponse.ok(response));
    }

    private final com.nbh.erp.product.repository.ProductRepository productRepository;
    public record ProductOption(Long id,String sku,String name) {}
    @GetMapping("/products")
    public ApiResponse<?> products(@RequestParam(required=false) String query) {
        return ApiResponse.ok(productRepository.searchNonDraftProducts(query,org.springframework.data.domain.PageRequest.of(0,40,org.springframework.data.domain.Sort.by("name"))).map(p->new ProductOption(p.getId(),p.getSku(),p.getName())).getContent());
    }

    @GetMapping("/eligible-lines")
    public ApiResponse<?> eligible(@RequestParam Long customerId,@RequestParam(required=false) Long deliveryId,@RequestParam(required=false) Long draftId,@RequestParam(required=false) String query) {
        return ApiResponse.ok(deliveryId == null ? salesReturnService.eligibleLines(customerId,query,draftId)
                : deliveryReturns.eligible(deliveryId,customerId,query));
    }

    @PostMapping("/customer-return")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN')")
    public ApiResponse<?> customerReturn(@Valid @RequestBody com.nbh.erp.salesreturn.dto.CustomerReturnRequest request) {
        return ApiResponse.ok(salesReturnService.createCustomerReturn(request));
    }

    @PostMapping("/customer-drafts")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN')")
    public ApiResponse<?> saveCustomerDraft(@Valid @RequestBody com.nbh.erp.salesreturn.dto.CustomerReturnRequest request) {
        return ApiResponse.ok(salesReturnService.saveCustomerDraft(null,request));
    }

    @PutMapping("/{id}/customer-draft")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('SALES_RETURN') or T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN')")
    public ApiResponse<?> updateCustomerDraft(@PathVariable Long id,@Valid @RequestBody com.nbh.erp.salesreturn.dto.CustomerReturnRequest request) {
        return ApiResponse.ok(salesReturnService.saveCustomerDraft(id,request));
    }

    @PostMapping("/{id}/customer-draft/submit")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN') or T(com.nbh.erp.security.SecurityUtils).canEdit('SALES_RETURN')")
    public ApiResponse<?> submitCustomerDraft(@PathVariable Long id,@Valid @RequestBody com.nbh.erp.salesreturn.dto.CustomerReturnRequest request) {
        return ApiResponse.ok(salesReturnService.submitCustomerDraft(id,request));
    }

    @GetMapping("/batch/{reference}")
    public ApiResponse<?> batch(@PathVariable String reference) {
        return ApiResponse.ok(salesReturnService.getReturnBatch(reference));
    }

    public record CancelReturnRequest(String reason) {}

    @PostMapping("/{id}/cancel")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canDelete('SALES_RETURN')")
    @Operation(summary = "Cancel a sales return, reverting restocked quantities and customer credit")
    public ApiResponse<SalesReturnDto> cancelSalesReturn(@PathVariable Long id, @RequestBody(required = false) CancelReturnRequest request) {
        return ApiResponse.ok(salesReturnService.cancelReturnDocument(id, request == null ? null : request.reason()));
    }

        @PutMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('SALES_RETURN')")
    @Operation(summary = "Update an existing sales return")
    public ApiResponse<SalesReturnDto> updateSalesReturn(
            @PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.salesreturn.dto.UpdateSalesReturnRequest request
    ) {
        return ApiResponse.ok(salesReturnService.updateReturnDocument(id, request));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get sales return by ID")
    public ResponseEntity<ApiResponse<SalesReturnDto>> getSalesReturnById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(salesReturnService.getReturnDocument(id)));
    }

    @PostMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('SALES_RETURN')")
    @Operation(summary = "Process a sales return against an invoice (auto restocks restockable items and optionally issues credit note)")
    public ResponseEntity<ApiResponse<SalesReturnDto>> createSalesReturn(@Valid @RequestBody CreateSalesReturnRequest request) {
        throw new com.nbh.erp.common.exception.BusinessException("Select a customer and products in Sales Returns");
    }
}
