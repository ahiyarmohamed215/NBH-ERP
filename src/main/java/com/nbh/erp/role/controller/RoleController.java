package com.nbh.erp.role.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.role.dto.CreateRoleRequest;
import com.nbh.erp.role.dto.PermissionDto;
import com.nbh.erp.role.dto.RoleDto;
import com.nbh.erp.role.dto.UpdateRoleRequest;
import com.nbh.erp.role.service.RoleService;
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
@RequestMapping("/api/v1/roles")
@RequiredArgsConstructor
@Tag(name = "Role Management", description = "Role and Permission management APIs")
public class RoleController {

    private final RoleService roleService;

    @GetMapping
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('ROLE')")
    @Operation(summary = "Get all available system roles and their permissions, optionally filtered by search query and status")
    public ResponseEntity<ApiResponse<List<RoleDto>>> getAllRoles(
            @RequestParam(value = "search", required = false) String search,
            @RequestParam(value = "status", required = false) String status
    ) {
        List<RoleDto> roles = roleService.getAllRoles(search, status);
        return ResponseEntity.ok(ApiResponse.ok(roles));
    }

    @GetMapping("/search")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('ROLE')")
    @Operation(summary = "Search roles by name or description, optionally filtered by status")
    public ResponseEntity<ApiResponse<List<RoleDto>>> searchRoles(
            @RequestParam("query") String query,
            @RequestParam(value = "status", required = false) String status
    ) {
        List<RoleDto> roles = roleService.getAllRoles(query, status);
        return ResponseEntity.ok(ApiResponse.ok(roles));
    }

    @GetMapping("/{id}")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('ROLE')")
    @Operation(summary = "Get role details by ID with assigned employee IDs")
    public ResponseEntity<ApiResponse<RoleDto>> getRoleById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(roleService.getRoleById(id)));
    }

    @GetMapping("/permissions")
    @PreAuthorize("T(com.nbh.erp.security.SecurityUtils).canRead('ROLE')")
    @Operation(summary = "Get all system permissions available for role assignment")
    public ResponseEntity<ApiResponse<List<PermissionDto>>> getAllPermissions() {
        List<PermissionDto> permissions = roleService.getAllPermissions();
        return ResponseEntity.ok(ApiResponse.ok(permissions));
    }

    @PostMapping
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','ROLE_MANAGE','USER_MANAGE')")
    @Operation(summary = "Create a custom user role with permissions and assigned employees")
    public ResponseEntity<ApiResponse<RoleDto>> createRole(@Valid @RequestBody CreateRoleRequest request) {
        RoleDto created = roleService.createRole(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Role created successfully", created));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','ROLE_MANAGE','USER_MANAGE')")
    @Operation(summary = "Update custom role permissions, description, and assigned employees")
    public ResponseEntity<ApiResponse<RoleDto>> updateRole(
            @PathVariable Long id,
            @Valid @RequestBody UpdateRoleRequest request
    ) {
        RoleDto updated = roleService.updateRole(id, request);
        return ResponseEntity.ok(ApiResponse.ok("Role updated successfully", updated));
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','ROLE_MANAGE','USER_MANAGE')")
    @Operation(summary = "Change role status with reason")
    public ResponseEntity<ApiResponse<RoleDto>> changeStatus(
            @PathVariable Long id,
            @Valid @RequestBody com.nbh.erp.role.dto.RoleStatusRequest request
    ) {
        RoleDto updated = roleService.changeStatus(id, request.status(), request.reason());
        return ResponseEntity.ok(ApiResponse.ok("Role status updated successfully", updated));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_SUPER_ADMIN','ROLE_MANAGE','USER_MANAGE')")
    @Operation(summary = "Delete a custom role")
    public ResponseEntity<Void> deleteRole(@PathVariable Long id) {
        roleService.deleteRole(id);
        return ResponseEntity.noContent().build();
    }
}
