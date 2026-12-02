package com.nbh.erp.delivery.controller;
import org.springframework.security.access.prepost.PreAuthorize;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.delivery.dto.CreateDeliveryRequest;
import com.nbh.erp.delivery.dto.RescheduleDeliveryRequest;
import com.nbh.erp.delivery.dto.DeliveryDto;
import com.nbh.erp.delivery.dto.DeliverySummaryDto;
import com.nbh.erp.delivery.dto.UpdateDeliveryStatusRequest;
import com.nbh.erp.delivery.service.DeliveryService;
import com.nbh.erp.sales.dto.InvoiceDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/v1/deliveries")
@RequiredArgsConstructor
@Tag(name = "Delivery & Distribution", description = "Delivery dispatches, vehicle trips, staff assignment, and lifecycle management APIs")
public class DeliveryController {

    private final DeliveryService deliveryService;
    private final com.nbh.erp.delivery.service.DeliveryCompletionService completionService;

    @GetMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    @Operation(summary = "Search and list delivery trips")
    public ResponseEntity<ApiResponse<List<DeliveryDto>>> searchDeliveries(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Long routeId,
            @RequestParam(required = false) Long vehicleId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(ApiResponse.ok(
                deliveryService.searchDeliveries(status, routeId, vehicleId, startDate, endDate, search)
        ));
    }

    @GetMapping("/summary")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    @Operation(summary = "Get delivery KPI metrics summary")
    public ResponseEntity<ApiResponse<DeliverySummaryDto>> getSummaryMetrics() {
        return ResponseEntity.ok(ApiResponse.ok(deliveryService.getSummaryMetrics()));
    }

    @GetMapping("/pending-invoices")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    @Operation(summary = "Get completed sales invoices available to be loaded for delivery")
    public ResponseEntity<ApiResponse<List<InvoiceDto>>> getPendingInvoicesForDelivery() {
        return ResponseEntity.ok(ApiResponse.ok(deliveryService.getPendingInvoicesForDelivery()));
    }

    @GetMapping("/pending-rejected-returns")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    public ResponseEntity<ApiResponse<List<com.nbh.erp.delivery.dto.RejectedReturnDto>>> pendingRejected(
            @RequestParam(required=false) List<Long> invoiceIds,
            @RequestParam(required=false) Long deliveryId) {
        return ResponseEntity.ok(ApiResponse.ok(deliveryService.pendingRejected(invoiceIds, deliveryId)));
    }

    @GetMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    @Operation(summary = "Get delivery trip details with manifest of assigned invoices")
    public ResponseEntity<ApiResponse<DeliveryDto>> getDeliveryById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(deliveryService.getDeliveryById(id)));
    }

    @PostMapping
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Create and schedule a new delivery trip")
    public ResponseEntity<ApiResponse<DeliveryDto>> createDelivery(@Valid @RequestBody CreateDeliveryRequest req) {
        DeliveryDto created = deliveryService.createDelivery(req);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Delivery trip scheduled successfully", created));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Edit a draft, scheduled, or rescheduled delivery trip")
    public ResponseEntity<ApiResponse<DeliveryDto>> updateDelivery(
            @PathVariable Long id,
            @Valid @RequestBody CreateDeliveryRequest req) {
        DeliveryDto updated = deliveryService.updateDelivery(id, req);
        return ResponseEntity.ok(ApiResponse.ok("Delivery trip updated successfully", updated));
    }

    @PostMapping("/{id}/dispatch")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Confirm departure and planned arrival and mark delivery In Transit")
    public ResponseEntity<ApiResponse<DeliveryDto>> dispatchDelivery(
            @PathVariable Long id,
            @jakarta.validation.Valid @RequestBody(required = false) UpdateDeliveryStatusRequest req) {
        DeliveryDto dispatched = deliveryService.dispatchDelivery(id, req);
        return ResponseEntity.ok(ApiResponse.ok("Vehicle dispatched on route", dispatched));
    }

    @GetMapping("/{id}/reconciliation")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    public ApiResponse<?> reconciliation(@PathVariable Long id){return ApiResponse.ok(completionService.preview(id));}

    @PutMapping("/{id}/arrival")
    public ApiResponse<DeliveryDto> recordArrival(@PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.delivery.service.DeliveryCompletionService.ArrivalRequest request) {
        return ApiResponse.ok(completionService.recordArrival(id, request));
    }

    @PutMapping("/{id}/invoices/{invoiceId}/outcome")
    public ApiResponse<?> recordOutcome(@PathVariable Long id, @PathVariable Long invoiceId,
            @Valid @RequestBody com.nbh.erp.delivery.service.DeliveryCompletionService.OutcomeRequest request) {
        return ApiResponse.ok(completionService.recordOutcome(id, invoiceId, request));
    }

    @PostMapping("/{id}/invoices/{invoiceId}/collections")
    public ApiResponse<?> recordCollection(@PathVariable Long id, @PathVariable Long invoiceId,
            @RequestHeader("Idempotency-Key") String requestKey,
            @Valid @RequestBody com.nbh.erp.delivery.dto.InvoiceReconciliation.Collection request) {
        if (requestKey.isBlank()) throw new com.nbh.erp.common.exception.BusinessException("Payment entry key is required");
        return ApiResponse.ok(completionService.recordCollection(id, invoiceId, request));
    }

    @DeleteMapping("/{id}/collections/{collectionId}")
    public ResponseEntity<Void> removeCollection(@PathVariable Long id, @PathVariable Long collectionId) {
        completionService.removeCollection(id, collectionId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/invoices/{invoiceId}/returns")
    public ApiResponse<?> recordReturn(@PathVariable Long id, @PathVariable Long invoiceId,
            @RequestHeader("Idempotency-Key") String requestKey,
            @Valid @RequestBody com.nbh.erp.salesreturn.dto.DeliveryReturnDraftDto.Create request) {
        if (requestKey.isBlank()) throw new com.nbh.erp.common.exception.BusinessException("Return entry key is required");
        return ApiResponse.ok(completionService.recordReturn(id, invoiceId, request));
    }

    @PostMapping("/{id}/complete")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Confirm actual arrival, calculate trip duration, and mark invoices delivered")
    public ResponseEntity<ApiResponse<DeliveryDto>> completeDelivery(
            @PathVariable Long id,
            @jakarta.validation.Valid @RequestBody(required = false) UpdateDeliveryStatusRequest req) {
        DeliveryDto completed = completionService.complete(id, req);
        return ResponseEntity.ok(ApiResponse.ok("Delivery trip completed and invoices delivered", completed));
    }

    @PostMapping("/{id}/reschedule")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Reschedule delivery trip with reason and new scheduled date")
    public ResponseEntity<ApiResponse<DeliveryDto>> rescheduleDelivery(
            @PathVariable Long id,
            @Valid @RequestBody RescheduleDeliveryRequest req) {
        DeliveryDto rescheduled = deliveryService.rescheduleDelivery(id, req);
        return ResponseEntity.ok(ApiResponse.ok("Delivery trip rescheduled successfully", rescheduled));
    }

    @PostMapping("/{id}/cancel")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Cancel delivery trip and restore invoices to pending status")
    public ResponseEntity<ApiResponse<DeliveryDto>> cancelDelivery(
            @PathVariable Long id,
            @jakarta.validation.Valid @RequestBody(required = false) UpdateDeliveryStatusRequest req) {
        DeliveryDto cancelled = deliveryService.cancelDelivery(id, req);
        return ResponseEntity.ok(ApiResponse.ok("Delivery trip cancelled", cancelled));
    }
}
