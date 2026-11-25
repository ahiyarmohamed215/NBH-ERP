package com.nbh.erp.role.service;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.DuplicateResourceException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.role.dto.CreateRoleRequest;
import com.nbh.erp.role.dto.PermissionDto;
import com.nbh.erp.role.dto.RoleDto;
import com.nbh.erp.role.dto.UpdateRoleRequest;
import com.nbh.erp.role.entity.Permission;
import com.nbh.erp.role.entity.Role;
import com.nbh.erp.role.repository.PermissionRepository;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class RoleService {

    private final RoleRepository roleRepository;
    private final PermissionRepository permissionRepository;
    private final UserRepository userRepository;
    private final com.nbh.erp.realtime.RealtimeChanges realtimeChanges;
    private final com.nbh.erp.audit.service.AuditLogService auditLogService;

    @Transactional(readOnly = true)
    public List<RoleDto> getAllRoles() {
        return getAllRoles(null, null);
    }

    @Transactional(readOnly = true)
    public List<RoleDto> getAllRoles(String search) {
        return getAllRoles(search, null);
    }

    @Transactional(readOnly = true)
    public List<RoleDto> getAllRoles(String search, String status) {
        List<Role> roles;
        if (search != null && !search.trim().isEmpty()) {
            String q = search.trim();
            roles = roleRepository.findByNameContainingIgnoreCaseOrDescriptionContainingIgnoreCase(q, q);
        } else {
            roles = roleRepository.findAll();
        }
        if (status != null && !status.trim().isEmpty()) {
            String s = status.trim();
            roles = roles.stream()
                    .filter(r -> s.equalsIgnoreCase(r.getStatus()))
                    .collect(Collectors.toList());
        }
        return roles.stream()
                .map(r -> RoleDto.from(r, roleRepository.findAssignedUserIds(r.getId())))
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public RoleDto getRoleById(Long id) {
        Role role = roleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Role", "id", id));
        List<Long> employeeIds = roleRepository.findAssignedUserIds(id);
        return RoleDto.from(role, employeeIds);
    }

    @Transactional(readOnly = true)
    public List<PermissionDto> getAllPermissions() {
        return permissionRepository.findAll().stream()
                .map(PermissionDto::from)
                .collect(Collectors.toList());
    }

    @Transactional
    public RoleDto createRole(CreateRoleRequest request) {
        com.nbh.erp.security.SecurityUtils.checkPermissionGrant(request.getPermissions());
        String roleName = request.getName().trim().toUpperCase().replace(" ", "_");
        if (!roleName.startsWith("ROLE_")) {
            roleName = "ROLE_" + roleName;
        }

        if (roleRepository.findByName(roleName).isPresent()) {
            throw new BusinessException("Role '" + roleName + "' already exists.");
        }

        String roleCode = request.getRoleCode();
        if (!StringUtils.hasText(roleCode)) {
            roleCode = "ROL-" + String.format("%03d", roleRepository.count() + 1);
        } else {
            roleCode = roleCode.trim().toUpperCase();
        }

        if (roleRepository.existsByRoleCode(roleCode)) {
            throw new DuplicateResourceException("Role", "roleCode", roleCode);
        }

        Set<Permission> permissions = new HashSet<>();
        if (request.getPermissions() != null) {
            for (String permName : request.getPermissions()) {
                permissionRepository.findByName(permName)
                        .map(permissions::add)
                        .orElseThrow(() -> new ResourceNotFoundException("Permission", "name", permName));
            }
        }

        String status = request.getStatus() != null && !request.getStatus().isBlank() ? request.getStatus().trim().toUpperCase() : "ACTIVE";
        Role role = Role.builder()
                .name(roleName)
                .roleCode(roleCode)
                .description(request.getDescription())
                .status(status)
                .permissions(permissions)
                .build();

        com.nbh.erp.security.SecurityUtils.checkRoleGrant(role);
        Role saved = roleRepository.save(role);
        List<Long> assignedEmployeeIds = new java.util.ArrayList<>();
        if (request.getEmployeeIds() != null) {
            for (Long employeeId : new HashSet<>(request.getEmployeeIds())) {
                var employee = userRepository.findById(employeeId)
                        .orElseThrow(() -> new ResourceNotFoundException("Employee", "id", employeeId));
                if (!Boolean.TRUE.equals(employee.getIsActive()) || !"APPROVED".equalsIgnoreCase(employee.getApprovalStatus())) {
                    throw new BusinessException("Only active, approved employees can be assigned to a role.");
                }
                employee.getRoles().add(saved);
                userRepository.save(employee);
                assignedEmployeeIds.add(employeeId);
            }
        }

        realtimeChanges.changed("roles", null);
        if (!assignedEmployeeIds.isEmpty()) realtimeChanges.changed("users", null);
        auditLogService.log("CREATE", "ROLES", "Role", saved.getName(), "Created custom role " + saved.getName());
        log.info("Created new custom role: {}", saved.getName());
        return RoleDto.from(saved, assignedEmployeeIds);
    }

    @Transactional
    public RoleDto updateRole(Long id, UpdateRoleRequest request) {
        Role role = roleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Role", "id", id));

        if ("ROLE_SUPER_ADMIN".equalsIgnoreCase(role.getName()) || "SUPER_ADMIN".equalsIgnoreCase(role.getName())) {
            throw new BusinessException("The Super Administrator system role is protected and cannot be modified. It must retain unrestricted access to all system modules.");
        }

        com.nbh.erp.security.SecurityUtils.enforceCanEdit("ROLE", "Role: " + role.getName());

        com.nbh.erp.security.SecurityUtils.checkRoleGrant(role);
        com.nbh.erp.security.SecurityUtils.checkPermissionGrant(request.getPermissions());

        if (StringUtils.hasText(request.getName())) {
            String newName = request.getName().trim().toUpperCase().replace(" ", "_");
            if (!newName.startsWith("ROLE_")) {
                newName = "ROLE_" + newName;
            }
            if (!newName.equalsIgnoreCase(role.getName()) && roleRepository.findByName(newName).isPresent()) {
                throw new DuplicateResourceException("Role", "name", newName);
            }
            role.setName(newName);
        }

        if (StringUtils.hasText(request.getRoleCode())) {
            String newCode = request.getRoleCode().trim().toUpperCase();
            if (!newCode.equalsIgnoreCase(role.getRoleCode()) && roleRepository.existsByRoleCode(newCode)) {
                throw new DuplicateResourceException("Role", "roleCode", newCode);
            }
            role.setRoleCode(newCode);
        }

        role.setDescription(request.getDescription());
        if (request.getStatus() != null && !request.getStatus().isBlank()) {
            role.setStatus(request.getStatus().trim().toUpperCase());
        }

        if (request.getPermissions() != null) {
            Set<Permission> permissions = new HashSet<>();
            for (String permName : request.getPermissions()) {
                permissionRepository.findByName(permName)
                        .map(permissions::add)
                        .orElseThrow(() -> new ResourceNotFoundException("Permission", "name", permName));
            }
            role.setPermissions(permissions);
        }

        Role updated = roleRepository.save(role);

        if (request.getEmployeeIds() != null) {
            List<Long> currentAssigned = roleRepository.findAssignedUserIds(updated.getId());
            Set<Long> targetIds = new HashSet<>(request.getEmployeeIds());
            List<Long> additions = targetIds.stream().filter(uid -> !currentAssigned.contains(uid)).toList();
            List<Long> removals = currentAssigned.stream().filter(uid -> !targetIds.contains(uid)).toList();

            for (Long uid : additions) {
                userRepository.findById(uid).ifPresent(u -> {
                    u.getRoles().add(updated);
                    userRepository.save(u);
                });
            }
            for (Long uid : removals) {
                userRepository.findById(uid).ifPresent(u -> {
                    u.getRoles().removeIf(r -> r.getId().equals(updated.getId()));
                    userRepository.save(u);
                });
            }
        }

        realtimeChanges.changed("roles", null);
        realtimeChanges.changed("users", null);
        auditLogService.log("UPDATE", "ROLES", "Role", updated.getName(), "Updated role " + updated.getName());
        log.info("Updated role: {}", updated.getName());
        return RoleDto.from(updated, roleRepository.findAssignedUserIds(updated.getId()));
    }

    @Transactional
    public RoleDto changeStatus(Long id, String target, String reason) {
        reason = com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
        if (!"ACTIVE".equalsIgnoreCase(target) && !"INACTIVE".equalsIgnoreCase(target)) {
            throw new BusinessException("Invalid role status: " + target);
        }
        Role role = roleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Role", "id", id));

        if ("ROLE_SUPER_ADMIN".equalsIgnoreCase(role.getName()) || "SUPER_ADMIN".equalsIgnoreCase(role.getName())) {
            throw new BusinessException("The Super Administrator system role cannot be deactivated.");
        }

        String previousStatus = role.getStatus() != null ? role.getStatus().toUpperCase() : "ACTIVE";
        role.setStatus(target.trim().toUpperCase());
        role.setStatusReason(reason);
        Role updated = roleRepository.save(role);

        realtimeChanges.changed("roles", null);
        realtimeChanges.changed("users", null);

        auditLogService.log("ROLE_STATUS", "ROLES", "Role", role.getName(),
                String.format("Status changed from %s to %s. Reason: %s", previousStatus, target.toUpperCase(), reason));

        log.info("Role '{}' status updated to {}: reason={}", updated.getName(), target, reason);
        return RoleDto.from(updated, roleRepository.findAssignedUserIds(updated.getId()));
    }

    @Transactional
    public void deleteRole(Long id) {
        Role role = roleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Role", "id", id));
        if ("ROLE_SUPER_ADMIN".equalsIgnoreCase(role.getName()) || "SUPER_ADMIN".equalsIgnoreCase(role.getName())) {
            throw new BusinessException("The Super Administrator system role cannot be deleted.");
        }
        com.nbh.erp.security.SecurityUtils.enforceCanEdit("ROLE", "Delete role");
        com.nbh.erp.security.SecurityUtils.checkRoleGrant(role);
        if ("ROLE_ADMIN".equals(role.getName())) throw new BusinessException("The Administrator system role cannot be deleted.");
        if (roleRepository.countAssignments(id) > 0) throw new BusinessException("This role is assigned to employees. Reassign them before deleting it.");
        roleRepository.delete(role);
        auditLogService.log("DELETE", "ROLES", "Role", role.getName(), "Deleted unassigned role");
        realtimeChanges.changed("roles", null);
        realtimeChanges.changed("users", null);
    }
}
