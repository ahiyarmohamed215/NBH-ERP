package com.nbh.erp.delivery.controller;
import org.springframework.security.access.prepost.PreAuthorize;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.delivery.dto.CreateVehicleRequest;
import com.nbh.erp.delivery.dto.VehicleDto;
import com.nbh.erp.delivery.service.VehicleService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/vehicles")
@RequiredArgsConstructor
@Tag(name = "Delivery Vehicles", description = "Fleet and delivery vehicle management APIs")
public class VehicleController {

    private final VehicleService vehicleService;

    @GetMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    @Operation(summary = "Get all delivery vehicles")
    public ResponseEntity<ApiResponse<List<VehicleDto>>> getAllVehicles() {
        return ResponseEntity.ok(ApiResponse.ok(vehicleService.getAllVehicles()));
    }

    @GetMapping("/available")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    @Operation(summary = "Get all available active delivery vehicles")
    public ResponseEntity<ApiResponse<List<VehicleDto>>> getAvailableVehicles() {
        return ResponseEntity.ok(ApiResponse.ok(vehicleService.getAvailableVehicles()));
    }

    @GetMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('DELIVERY')")
    @Operation(summary = "Get vehicle details by ID")
    public ResponseEntity<ApiResponse<VehicleDto>> getVehicleById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(vehicleService.getVehicleById(id)));
    }

    @PostMapping
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Add a new delivery vehicle")
    public ResponseEntity<ApiResponse<VehicleDto>> createVehicle(@Valid @RequestBody CreateVehicleRequest req) {
        VehicleDto created = vehicleService.createVehicle(req);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Vehicle registered successfully", created));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Update delivery vehicle details")
    public ResponseEntity<ApiResponse<VehicleDto>> updateVehicle(
            @PathVariable Long id,
            @Valid @RequestBody CreateVehicleRequest req) {
        VehicleDto updated = vehicleService.updateVehicle(id, req);
        return ResponseEntity.ok(ApiResponse.ok("Vehicle updated successfully", updated));
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Change delivery vehicle status with reason")
    public ResponseEntity<ApiResponse<VehicleDto>> changeStatus(
            @PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.delivery.dto.VehicleStatusRequest request) {
        VehicleDto updated = vehicleService.changeStatus(id, request.status(), request.reason(), request.serviceEndsAt());
        return ResponseEntity.ok(ApiResponse.ok("Vehicle status updated successfully", updated));
    }

    @PostMapping("/{id}/status")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Change delivery vehicle status with reason (POST alias)")
    public ResponseEntity<ApiResponse<VehicleDto>> changeStatusPost(
            @PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.delivery.dto.VehicleStatusRequest request) {
        VehicleDto updated = vehicleService.changeStatus(id, request.status(), request.reason(), request.serviceEndsAt());
        return ResponseEntity.ok(ApiResponse.ok("Vehicle status updated successfully", updated));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','DELIVERY_MANAGE')")
    @Operation(summary = "Deactivate a delivery vehicle")
    public ResponseEntity<ApiResponse<Void>> deleteVehicle(@PathVariable Long id) {
        vehicleService.deleteVehicle(id);
        return ResponseEntity.ok(ApiResponse.ok("Vehicle deactivated successfully", null));
    }
}
