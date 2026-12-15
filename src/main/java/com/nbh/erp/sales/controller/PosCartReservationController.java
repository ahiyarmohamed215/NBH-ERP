package com.nbh.erp.sales.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.sales.service.PosCartReservationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/invoices/pos/cart-reservations")
@RequiredArgsConstructor
public class PosCartReservationController {

    private final PosCartReservationService reservations;

    public record SyncRequest(@NotNull @Valid List<PosCartReservationService.CartLine> items) {}

    @PutMapping("/{sessionId}")
    @PreAuthorize("hasAnyAuthority('ROLE_SUPER_ADMIN','ROLE_ADMIN','SALES_CREATE')")
    public ApiResponse<PosCartReservationService.SyncResponse> sync(
            @PathVariable String sessionId,
            @Valid @RequestBody SyncRequest request
    ) {
        return ApiResponse.ok(reservations.sync(sessionId, request.items()));
    }

    @PostMapping("/{sessionId}/heartbeat")
    @PreAuthorize("hasAnyAuthority('ROLE_SUPER_ADMIN','ROLE_ADMIN','SALES_CREATE')")
    public ApiResponse<PosCartReservationService.HeartbeatResponse> heartbeat(@PathVariable String sessionId) {
        return ApiResponse.ok(reservations.heartbeat(sessionId));
    }

    @DeleteMapping("/{sessionId}")
    @PreAuthorize("hasAnyAuthority('ROLE_SUPER_ADMIN','ROLE_ADMIN','SALES_CREATE')")
    public ApiResponse<PosCartReservationService.SyncResponse> release(@PathVariable String sessionId) {
        return ApiResponse.ok(reservations.release(sessionId));
    }
}
