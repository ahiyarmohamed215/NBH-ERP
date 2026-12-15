package com.nbh.erp.user.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.user.dto.CreateUserRequest;
import com.nbh.erp.user.dto.UpdateUserRequest;
import com.nbh.erp.user.dto.UserDto;
import com.nbh.erp.user.service.UserService;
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
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
@Tag(name = "User Management", description = "User administration APIs")
public class UserController {

    private final UserService userService;

    @GetMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('USER')")
    @Operation(summary = "Get paginated list of all users")
    public ResponseEntity<ApiResponse<PagedResponse<UserDto>>> getAllUsers(@PageableDefault(size = 20) Pageable pageable) {
        PagedResponse<UserDto> response = userService.getAllUsers(pageable);
        return ResponseEntity.ok(ApiResponse.ok(response));
    }

    @GetMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('USER')")
    @Operation(summary = "Get single user by ID")
    public ResponseEntity<ApiResponse<UserDto>> getUserById(@PathVariable Long id) {
        UserDto user = userService.getUserById(id);
        return ResponseEntity.ok(ApiResponse.ok(user));
    }

    @PostMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('USER')")
    @Operation(summary = "Create a new user")
    public ResponseEntity<ApiResponse<UserDto>> createUser(@Valid @RequestBody CreateUserRequest request) {
        UserDto created = userService.createUser(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("User created successfully", created));
    }

    @PostMapping("/drafts")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('USER')")
    public ResponseEntity<ApiResponse<UserDto>> createDraft(@RequestBody CreateUserRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(userService.saveDraft(null, request, false)));
    }

    @PutMapping("/{id}/draft")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('USER') or T(com.nbh.erp.security.SecurityUtils).canEdit('USER')")
    public ResponseEntity<ApiResponse<UserDto>> saveDraft(@PathVariable Long id, @RequestBody CreateUserRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(userService.saveDraft(id, request, false)));
    }

    @PostMapping("/{id}/complete")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canCreate('USER') or T(com.nbh.erp.security.SecurityUtils).canEdit('USER')")
    public ResponseEntity<ApiResponse<UserDto>> completeDraft(@PathVariable Long id, @Valid @RequestBody CreateUserRequest request) {
        return ResponseEntity.ok(ApiResponse.ok(userService.saveDraft(id, request, true)));
    }

    @GetMapping("/password-reset-requests")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('USER')")
    public ResponseEntity<ApiResponse<java.util.List<UserDto>>> passwordResetRequests() {
        return ResponseEntity.ok(ApiResponse.ok(userService.getPasswordResetRequests()));
    }

    public record ResetPasswordRequest(@jakarta.validation.constraints.NotBlank String password) {}

    @PostMapping("/{id}/reset-password")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('USER')")
    public ResponseEntity<ApiResponse<Void>> resetPassword(@PathVariable Long id, @Valid @RequestBody ResetPasswordRequest request) {
        userService.resetPassword(id, request.password());
        return ResponseEntity.ok(ApiResponse.ok("Temporary password updated. Share it manually; the employee must change it at next sign-in.", null));
    }

    public record RevealTemporaryPasswordRequest(Long historyId) {}
    public record RevealedTemporaryPassword(String password) {}

    @PostMapping("/{id}/password-reset-password/reveal")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('USER')")
    public ResponseEntity<ApiResponse<RevealedTemporaryPassword>> revealTemporaryPassword(@PathVariable Long id, @RequestBody(required=false) RevealTemporaryPasswordRequest request) {
        String password=userService.revealTemporaryPassword(id,request==null ? null : request.historyId());
        return ResponseEntity.ok().header("Cache-Control","no-store, private").header("Pragma","no-cache")
                .body(ApiResponse.ok(new RevealedTemporaryPassword(password)));
    }

    public record CancelPasswordResetRequest(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max = 180) String reason) {}

    @PostMapping("/{id}/cancel-password-reset")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('USER') or T(com.nbh.erp.security.SecurityUtils).canDelete('USER')")
    public ResponseEntity<ApiResponse<Void>> cancelPasswordReset(@PathVariable Long id, @Valid @RequestBody CancelPasswordResetRequest request) {
        userService.cancelPasswordReset(id, request.reason());
        return ResponseEntity.ok(ApiResponse.ok("Password reset request cancelled.", null));
    }

    @PutMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('USER')")
    @Operation(summary = "Update an existing user")
    public ResponseEntity<ApiResponse<UserDto>> updateUser(
            @PathVariable Long id,
            @Valid @RequestBody UpdateUserRequest request
    ) {
        UserDto updated = userService.updateUser(id, request);
        return ResponseEntity.ok(ApiResponse.ok("User updated successfully", updated));
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('USER') or T(com.nbh.erp.security.SecurityUtils).canDelete('USER')")
    @Operation(summary = "Change user active status with reason")
    public ResponseEntity<ApiResponse<UserDto>> changeStatus(
            @PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.user.dto.UserStatusRequest request
    ) {
        UserDto updated = userService.changeStatus(id, request.status(), request.reason());
        return ResponseEntity.ok(ApiResponse.ok("User status updated successfully", updated));
    }

    @PatchMapping("/{id}/toggle-active")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('USER') or T(com.nbh.erp.security.SecurityUtils).canDelete('USER')")
    @Operation(summary = "Toggle user active status")
    public ResponseEntity<ApiResponse<Void>> toggleUserActive(@PathVariable Long id) {
        userService.toggleUserActive(id);
        return ResponseEntity.ok(ApiResponse.ok("User status toggled successfully", null));
    }

    @GetMapping("/pending")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('USER')")
    @Operation(summary = "Get paginated list of pending user approval requests")
    public ResponseEntity<ApiResponse<PagedResponse<UserDto>>> getPendingUsers(@PageableDefault(size = 20) Pageable pageable) {
        PagedResponse<UserDto> response = userService.getPendingUsers(pageable);
        return ResponseEntity.ok(ApiResponse.ok(response));
    }

    @GetMapping("/pending/count")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('USER')")
    @Operation(summary = "Get count of pending user approval requests")
    public ResponseEntity<ApiResponse<Long>> getPendingUsersCount() {
        long count = userService.getPendingUsersCount();
        return ResponseEntity.ok(ApiResponse.ok(count));
    }

    @PostMapping("/{id}/approve")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canEdit('USER')")
    @Operation(summary = "Approve pending user registration and assign roles")
    public ResponseEntity<ApiResponse<UserDto>> approveUser(
            @PathVariable Long id,
            @RequestBody(required = false) com.nbh.erp.user.dto.ApproveUserRequest request
    ) {
        if (request == null) {
            request = new com.nbh.erp.user.dto.ApproveUserRequest();
        }
        UserDto approved = userService.approveUser(id, request);
        return ResponseEntity.ok(ApiResponse.ok("User registration approved successfully", approved));
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canDelete('USER') or T(com.nbh.erp.security.SecurityUtils).canEdit('USER')")
    @Operation(summary = "Reject pending user registration")
    public ResponseEntity<ApiResponse<UserDto>> rejectUser(@PathVariable Long id, @Valid @RequestBody com.nbh.erp.common.dto.StatusChangeRequest request) {
        UserDto rejected = userService.rejectUser(id, request.reason());
        return ResponseEntity.ok(ApiResponse.ok("User registration rejected", rejected));
    }

    @GetMapping("/sales-reps")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('STAFF')")
    @Operation(summary = "Get list of active users for sales rep / cashier assignment")
    public ResponseEntity<ApiResponse<java.util.List<com.nbh.erp.user.dto.StaffReferenceDto>>> getSalesReps() {
        return ResponseEntity.ok(ApiResponse.ok(userService.getActiveUsers().stream().map(com.nbh.erp.user.dto.StaffReferenceDto::from).toList()));
    }

    @GetMapping("/pos-staff")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('STAFF')")
    @Operation(summary = "Get list of active staff members with POS access")
    public ResponseEntity<ApiResponse<java.util.List<com.nbh.erp.user.dto.StaffReferenceDto>>> getPosStaff() {
        return ResponseEntity.ok(ApiResponse.ok(userService.getPosStaff().stream().map(com.nbh.erp.user.dto.StaffReferenceDto::from).toList()));
    }

    @GetMapping("/lookup")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('STAFF')")
    public ResponseEntity<ApiResponse<java.util.List<com.nbh.erp.user.dto.StaffReferenceDto>>> getStaffLookup() {
        return ResponseEntity.ok(ApiResponse.ok(userService.getActiveUsers().stream().map(com.nbh.erp.user.dto.StaffReferenceDto::from).toList()));
    }

    @GetMapping("/active")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('USER')")
    @Operation(summary = "Get list of all active approved users")
    public ResponseEntity<ApiResponse<java.util.List<UserDto>>> getActiveUsers() {
        return ResponseEntity.ok(ApiResponse.ok(userService.getActiveUsers()));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canDelete('USER')")
    @Operation(summary = "Delete an existing user")
    public ResponseEntity<Void> deleteUser(@PathVariable Long id) {
        userService.deleteUser(id);
        return ResponseEntity.noContent().build();
    }
}
