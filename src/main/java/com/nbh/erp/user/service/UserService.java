package com.nbh.erp.user.service;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.dto.PagedResponse;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.DuplicateResourceException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.role.entity.Role;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.user.dto.CreateUserRequest;
import com.nbh.erp.user.dto.UpdateUserRequest;
import com.nbh.erp.user.dto.UserDto;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.HashSet;
import java.util.Set;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserService {
    @org.springframework.beans.factory.annotation.Autowired private com.nbh.erp.recyclebin.RecycleBinService recycleBin;

    @org.springframework.beans.factory.annotation.Autowired private PasswordResetHistoryService passwordResetHistoryService;

    @org.springframework.beans.factory.annotation.Autowired private TemporaryPasswordCipher temporaryPasswordCipher;
    @org.springframework.beans.factory.annotation.Autowired private com.nbh.erp.user.repository.PasswordResetHistoryRepository passwordResetHistoryRepository;

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditLogService auditLogService;

    @Transactional(readOnly = true)
    public PagedResponse<UserDto> getAllUsers(Pageable pageable) {
        Page<UserDto> page = userRepository.findAll(pageable).map(UserDto::from);
        return PagedResponse.from(page);
    }

    @Transactional(readOnly = true)
    public UserDto getUserById(Long id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", id));
        return UserDto.from(user);
    }

    @Transactional
    public UserDto saveDraft(Long id, CreateUserRequest request, boolean complete) {
        User user = id == null ? User.builder().isActive(false).approvalStatus("DRAFT").build()
                : userRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("User", "id", id));
        if (!"DRAFT".equals(user.getApprovalStatus())) throw new BusinessException("Only employee drafts can be edited here.");
        if (id != null) { SecurityUtils.enforceCanEdit("USER", "Employee draft"); SecurityUtils.protectUser(user); }
        String username = org.springframework.util.StringUtils.hasText(request.getUsername()) ? request.getUsername().trim() : null;
        String email = org.springframework.util.StringUtils.hasText(request.getEmail()) ? request.getEmail().trim().toLowerCase(java.util.Locale.ROOT) : null;
        if (!complete && !java.util.stream.Stream.of(username, email, request.getFullName(), request.getPhone(), request.getPassword(), request.getEmployeeType()).anyMatch(StringUtils::hasText)
                && (request.getRoles() == null || request.getRoles().isEmpty())) throw new BusinessException("Enter at least one field to save a draft.");
        if (username != null && username.length() > 50 || email != null && email.length() > 100
                || request.getFullName() != null && request.getFullName().length() > 100
                || request.getPhone() != null && request.getPhone().length() > 30) throw new BusinessException("Employee details exceed the allowed length.");
        if (username != null) userRepository.findByUsernameIgnoreCase(username).ifPresent(other -> {
            if (!other.getId().equals(id)) throw new DuplicateResourceException("User", "username", username);
        });
        if (email != null) userRepository.findByEmailIgnoreCase(email).ifPresent(other -> {
            if (!other.getId().equals(id)) throw new DuplicateResourceException("User", "email", email);
        });
        if (StringUtils.hasText(request.getPhone()) && userRepository.findMatchingPhone(request.getPhone(), request.getPhone(), request.getPhone().replaceAll("[^0-9]", ""))
                .stream().anyMatch(other -> !other.getId().equals(id))) throw new DuplicateResourceException("User", "phone", request.getPhone());
        Set<Role> assigned = new HashSet<>();
        for (String name : request.getRoles() == null ? Set.<String>of() : request.getRoles()) {
            Role role = roleRepository.findByName(name).orElseThrow(() -> new ResourceNotFoundException("Role", "name", name));
            SecurityUtils.checkRoleGrant(role);
            if (role.getStatus() != null && !"ACTIVE".equalsIgnoreCase(role.getStatus())) throw new BusinessException("Select an active role.");
            assigned.add(role);
        }
        user.setUsername(username); user.setEmail(email); user.setFullName(request.getFullName());
        user.setPhone(StringUtils.hasText(request.getPhone()) ? request.getPhone().trim() : null);
        user.setEmployeeType(request.getEmployeeType()); user.setRoles(assigned);
        if (StringUtils.hasText(request.getPassword())) user.setPassword(passwordEncoder.encode(request.getPassword()));
        else if (user.getPassword() == null) user.setPassword(passwordEncoder.encode(java.util.UUID.randomUUID().toString()));
        if (complete) { user.setApprovalStatus("APPROVED"); user.setIsActive(true); }
        User saved = userRepository.save(user);
        saved.setEmployeeCode(saved.getEmployeeCode());
        return UserDto.from(userRepository.save(saved));
    }

    @Transactional(readOnly = true)
    public java.util.List<UserDto> getPasswordResetRequests() {
        java.util.List<UserDto> requests = new java.util.ArrayList<UserDto>();
        for (User user : userRepository.findPasswordResetRequestsAndHistory()) requests.add(UserDto.from(user));
        requests.addAll(passwordResetHistoryService.listHistory());
        requests.sort((left, right) -> {
            if (left.getUpdatedAt() == null) return right.getUpdatedAt() == null ? 0 : 1;
            if (right.getUpdatedAt() == null) return -1;
            return right.getUpdatedAt().compareTo(left.getUpdatedAt());
        });
        return requests;
    }

    @Transactional
    public void resetPassword(Long id, String password) {
        User user = userRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("User", "id", id));
        SecurityUtils.enforceCanEdit("USER", "Employee password reset");
        SecurityUtils.protectUser(user);
        if (!Boolean.TRUE.equals(user.getPasswordResetRequested())) throw new BusinessException("There is no pending password reset request for this employee.");
        if (!Boolean.TRUE.equals(user.getIsActive()) || !"APPROVED".equals(user.getApprovalStatus())) throw new BusinessException("Only active approved accounts can receive temporary passwords.");
        com.nbh.erp.common.validation.PasswordValidator.validate(password, user.getUsername(), user.getEmail());
        if (passwordEncoder.matches(password, user.getPassword())) throw new BusinessException("Choose a different temporary password.");
        user.setPassword(passwordEncoder.encode(password)); user.setMustChangePassword(true);
        user.setResetTemporaryPasswordCiphertext(temporaryPasswordCipher.encrypt(user.getId(), password));
        user.setPasswordResetRequestedAt(user.getPasswordResetRequestedAt());
        user.setPasswordResetRequested(false);
        user.setPasswordResetNotes("Password changed by administrator on " + java.time.LocalDateTime.now());
        user.setTokenVersion(user.getTokenVersion() + 1);
        userRepository.saveAndFlush(user);
        auditLogService.log("PASSWORD_RESET", "EMPLOYEES", "User", user.getUsername(), "Temporary password updated for manual sharing; password change required at next sign-in.");
    }

    @Transactional
    public String revealTemporaryPassword(Long id, Long historyId) {
        SecurityUtils.enforceCanEdit("USER", "Reveal employee temporary password");
        User user=userRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("User","id",id));
        if (user.getDeletedAt()!=null) throw new ResourceNotFoundException("User","id",id);
        SecurityUtils.protectUser(user);
        String encrypted;
        if (historyId != null) {
            var history=passwordResetHistoryRepository.findById(historyId).orElseThrow(() -> new ResourceNotFoundException("Password reset request","id",historyId));
            if (!history.getUser().getId().equals(id) || !"CHANGED".equals(history.getResetStatus())) throw new BusinessException("Temporary password is not available for this request.");
            encrypted=history.getTemporaryPasswordCiphertext();
        } else {
            if (Boolean.TRUE.equals(user.getPasswordResetRequested()) || !"CHANGED".equals(UserDto.from(user).getResetStatus())) throw new BusinessException("Temporary password is not available for this request.");
            encrypted=user.getResetTemporaryPasswordCiphertext();
        }
        if (!StringUtils.hasText(encrypted)) throw new BusinessException("This older request has no saved temporary password. Existing password hashes cannot be reversed.");
        String password=temporaryPasswordCipher.decrypt(id,encrypted);
        auditLogService.log("TEMPORARY_PASSWORD_REVEALED","EMPLOYEES","User",user.getUsername(),"Administrator viewed an issued temporary password.");
        return password;
    }

    @Transactional
    public void cancelPasswordReset(Long id, String reason) {
        if (!StringUtils.hasText(reason) || reason.trim().length() > 180) throw new BusinessException("Enter a cancellation reason of up to 180 characters.");
        User user = userRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("User", "id", id));
        SecurityUtils.enforceCanEdit("USER", "Cancel employee password reset");
        SecurityUtils.protectUser(user);
        if (!Boolean.TRUE.equals(user.getPasswordResetRequested())) throw new BusinessException("There is no pending password reset request for this employee.");
        user.setPasswordResetRequestedAt(user.getPasswordResetRequestedAt());
        user.setPasswordResetRequested(false);
        user.setPasswordResetNotes("Reset request cancelled on " + java.time.LocalDateTime.now() + "\nReason: " + reason.trim());
        userRepository.saveAndFlush(user);
        auditLogService.log("PASSWORD_RESET_CANCELLED", "EMPLOYEES", "User", user.getUsername(), "Password reset request cancelled. Reason: " + reason.trim());
    }

    @Transactional
    public UserDto createUser(CreateUserRequest request) {
        if (userRepository.existsByUsername(request.getUsername())) {
            throw new DuplicateResourceException("User", "username", request.getUsername());
        }
        if (userRepository.existsByEmail(request.getEmail())) {
            throw new DuplicateResourceException("User", "email", request.getEmail());
        }

        String normalizedPhone = null;
        if (StringUtils.hasText(request.getPhone())) {
            String rawPhone = request.getPhone().trim();
            try {
                normalizedPhone = com.nbh.erp.common.validation.PhoneValidator.normalize(rawPhone);
            } catch (Exception ignored) {
                normalizedPhone = rawPhone;
            }
            String cleanDigits = rawPhone.replaceAll("[^0-9]", "");
            java.util.List<User> matching = userRepository.findMatchingPhone(rawPhone, normalizedPhone, cleanDigits);
            if (!matching.isEmpty()) {
                throw new DuplicateResourceException("User", "phone", request.getPhone());
            }
        }

        Set<Role> roles = new HashSet<>();
        if (request.getRoles() != null) {
            for (String roleName : request.getRoles()) {
                Role role = roleRepository.findByName(roleName)
                        .orElseThrow(() -> new ResourceNotFoundException("Role", "name", roleName));
                SecurityUtils.checkRoleGrant(role);
                if (role.getStatus() != null && "INACTIVE".equalsIgnoreCase(role.getStatus())) {
                    throw new BusinessException("Cannot assign inactive role: " + role.getName());
                }
                roles.add(role);
            }
        }

        User user = User.builder()
                .username(request.getUsername())
                .password(passwordEncoder.encode(request.getPassword()))
                .email(request.getEmail())
                .fullName(request.getFullName())
                .phone(normalizedPhone != null ? normalizedPhone : request.getPhone())
                .employeeType(request.getEmployeeType())
                .isActive(true)
                .approvalStatus("APPROVED")
                .roles(roles)
                .build();

        User savedUser = userRepository.save(user);
        savedUser.setEmployeeCode(savedUser.getEmployeeCode());
        userRepository.save(savedUser);
        return UserDto.from(savedUser);
    }

    @Transactional
    public UserDto updateUser(Long id, UpdateUserRequest request) {
        User user = userRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", id));

        SecurityUtils.enforceCanEdit("USER", "Employee: " + user.getUsername());
        SecurityUtils.protectUser(user);

        // Roles are reloaded on every authenticated request; profile/role edits
        // should not log the employee out. Credential changes still revoke sessions.
        if (StringUtils.hasText(request.getPassword()) ||
                (Boolean.FALSE.equals(request.getIsActive()) && Boolean.TRUE.equals(user.getIsActive()))) {
            user.setTokenVersion(user.getTokenVersion() + 1);
        }

        if (StringUtils.hasText(request.getUsername())) {
            String cleanUsername = request.getUsername().trim();
            userRepository.findByUsernameIgnoreCase(cleanUsername)
                    .ifPresent(existing -> {
                        if (!existing.getId().equals(id)) {
                            throw new DuplicateResourceException("User", "username", cleanUsername);
                        }
                    });
            user.setUsername(cleanUsername);
        }

        userRepository.findByEmail(request.getEmail())
                .ifPresent(existing -> {
                    if (!existing.getId().equals(id)) {
                        throw new DuplicateResourceException("User", "email", request.getEmail());
                    }
                });

        if (StringUtils.hasText(request.getPhone())) {
            String rawPhone = request.getPhone().trim();
            String normalizedPhone;
            try {
                normalizedPhone = com.nbh.erp.common.validation.PhoneValidator.normalize(rawPhone);
            } catch (Exception ignored) {
                normalizedPhone = rawPhone;
            }
            String cleanDigits = rawPhone.replaceAll("[^0-9]", "");
            java.util.List<User> matching = userRepository.findMatchingPhone(rawPhone, normalizedPhone, cleanDigits);
            if (matching.stream().anyMatch(u -> !u.getId().equals(id))) {
                throw new DuplicateResourceException("User", "phone", request.getPhone());
            }
            user.setPhone(normalizedPhone != null ? normalizedPhone : rawPhone);
        } else {
            user.setPhone(null);
        }

        user.setEmail(request.getEmail());
        user.setFullName(request.getFullName());
        user.setEmployeeType(request.getEmployeeType());
        user.setEmployeeCode(user.getEmployeeCode());

        if ("DRAFT".equals(user.getApprovalStatus())) throw new BusinessException("Save or complete this draft using the draft editor.");
        boolean isSuperAdmin = SecurityUtils.isSuperAdmin(user);

        if (isSuperAdmin && Boolean.FALSE.equals(request.getIsActive())) {
            throw new BusinessException("Super Administrator cannot be deactivated. Full system access must remain active.");
        }
        // Editing a profile is not approval or account recovery. Preserve stored
        // status unless the authorized request explicitly changes activation.
        if (request.getIsActive() != null) {
            user.setIsActive(request.getIsActive());
        }

        if (StringUtils.hasText(request.getPassword())) {
            user.setPassword(passwordEncoder.encode(request.getPassword()));
            user.setMustChangePassword(true);
        }

        if (request.getRoles() != null && (!isSuperAdmin || !request.getRoles().isEmpty())) {
            if (isSuperAdmin) {
                boolean hasSuperAdminRole = request.getRoles().stream().anyMatch(r ->
                        "ROLE_SUPER_ADMIN".equalsIgnoreCase(r != null ? r.trim() : "") || "SUPER_ADMIN".equalsIgnoreCase(r != null ? r.trim() : ""));
                if (!hasSuperAdminRole) {
                    throw new BusinessException("Super Administrator role cannot be modified or removed. Full system access is permanent.");
                }
            }
            Set<Role> roles = new HashSet<>();
            for (String roleName : request.getRoles()) {
                String cleanName = roleName != null ? roleName.trim() : "";
                if (!cleanName.isEmpty()) {
                    Role role = roleRepository.findByName(cleanName)
                            .or(() -> roleRepository.findByName("ROLE_" + cleanName))
                            .orElseThrow(() -> new ResourceNotFoundException("Role", "name", roleName));
                    SecurityUtils.checkRoleGrant(role);
                    if (role.getStatus() != null && "INACTIVE".equalsIgnoreCase(role.getStatus())) {
                        throw new BusinessException("Cannot assign inactive role: " + role.getName());
                    }
                    roles.add(role);
                }
            }
            user.setRoles(roles);
        } else if (isSuperAdmin) {
            // Keep existing super admin roles intact if empty roles passed
            log.info("Preserving Super Admin roles for user: {}", user.getUsername());
        }

        User updatedUser = userRepository.save(user);

        auditLogService.log("USER_UPDATE", "EMPLOYEES", "User", updatedUser.getUsername(),
                String.format("Updated employee profile for '%s' (%s)", updatedUser.getFullName(), updatedUser.getUsername()));

        return UserDto.from(updatedUser);
    }


    @Transactional
    public UserDto changeStatus(Long id, String target, String reason) {
        reason = com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
        if (!"ACTIVE".equalsIgnoreCase(target) && !"INACTIVE".equalsIgnoreCase(target)) {
            throw new BusinessException("Invalid user status: " + target);
        }
        User user = userRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", id));

        SecurityUtils.enforceCanEdit("USER", "Employee: " + user.getUsername());
        SecurityUtils.protectUser(user);
        if (!"APPROVED".equals(user.getApprovalStatus())) throw new BusinessException("Complete drafts or approve registrations before changing account status.");
        if (SecurityUtils.isSuperAdmin(user)) {
            throw new BusinessException("Super Administrator cannot be deactivated. Full access to all system modules must remain active at all times.");
        }

        String previousStatus = Boolean.TRUE.equals(user.getIsActive()) ? "ACTIVE" : "INACTIVE";
        boolean newActive = "ACTIVE".equalsIgnoreCase(target);

        user.setIsActive(newActive);
        user.setStatusReason(reason);

        if (!newActive) {
            user.setTokenVersion(user.getTokenVersion() + 1);
        }

        User saved = userRepository.save(user);

        auditLogService.log("USER_STATUS", "EMPLOYEES", "User", user.getUsername(),
                String.format("Status changed from %s to %s. Reason: %s", previousStatus, target.toUpperCase(), reason));

        return UserDto.from(saved);
    }

    @Transactional
    public void toggleUserActive(Long id) {
        User user = userRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", id));

        SecurityUtils.enforceCanEdit("USER", "Employee: " + user.getUsername());
        SecurityUtils.protectUser(user);
        if (!"APPROVED".equals(user.getApprovalStatus())) throw new BusinessException("Complete drafts or approve registrations before changing account status.");
        if (SecurityUtils.isSuperAdmin(user)) {
            throw new BusinessException("Super Administrator cannot be deactivated. Full access to all system modules must remain active at all times.");
        }

        user.setIsActive(!user.getIsActive());
        if (!Boolean.TRUE.equals(user.getIsActive())) user.setTokenVersion(user.getTokenVersion() + 1);
        userRepository.save(user);

        auditLogService.log("USER_STATUS", "EMPLOYEES", "User", user.getUsername(),
                String.format("Set user '%s' active status to %s", user.getUsername(), user.getIsActive()));
    }

    @Transactional(readOnly = true)
    public PagedResponse<UserDto> getPendingUsers(Pageable pageable) {
        Page<UserDto> page = userRepository.findByApprovalStatusAndDeletedAtIsNull("PENDING", pageable).map(UserDto::from);
        return PagedResponse.from(page);
    }

    @Transactional(readOnly = true)
    public long getPendingUsersCount() {
        return userRepository.countByApprovalStatusAndDeletedAtIsNull("PENDING");
    }

    @Transactional
    public UserDto approveUser(Long id, com.nbh.erp.user.dto.ApproveUserRequest request) {
        if (request == null) {
            request = new com.nbh.erp.user.dto.ApproveUserRequest();
        }
        User user = userRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", id));

        SecurityUtils.enforceCanEdit("USER", "Employee: " + user.getUsername());
        SecurityUtils.protectUser(user);
        if ("DRAFT".equals(user.getApprovalStatus())) throw new BusinessException("Complete the employee draft before activation.");
        user.setTokenVersion(user.getTokenVersion() + 1);

        if (StringUtils.hasText(request.getFullName())) {
            user.setFullName(request.getFullName().trim());
        }
        if (StringUtils.hasText(request.getPhone())) {
            String rawPhone = request.getPhone().trim();
            String normalizedPhone = com.nbh.erp.common.validation.PhoneValidator.normalize(rawPhone);
            if (userRepository.findMatchingPhone(rawPhone, normalizedPhone, rawPhone.replaceAll("[^0-9]", ""))
                    .stream().anyMatch(existing -> !existing.getId().equals(id))) {
                throw new DuplicateResourceException("User", "phone", "submitted number");
            }
            user.setPhone(normalizedPhone);
        }
        if (StringUtils.hasText(request.getEmail())) {
            String newEmail = request.getEmail().trim();
            userRepository.findByEmail(newEmail)
                    .ifPresent(existing -> {
                        if (!existing.getId().equals(id)) {
                            throw new DuplicateResourceException("User", "email", newEmail);
                        }
                    });
            user.setEmail(newEmail);
        }
        if (StringUtils.hasText(request.getEmployeeCode())) {
            user.setEmployeeCode(request.getEmployeeCode().trim());
        }
        if (StringUtils.hasText(request.getEmployeeType())) {
            user.setEmployeeType(request.getEmployeeType());
        }

        if (request.getRoles() != null) {
            Set<Role> roles = new HashSet<>();
            for (String roleName : request.getRoles()) {
                String cleanName = roleName != null ? roleName.trim() : "";
                if (!cleanName.isEmpty()) {
                    Role role = roleRepository.findByName(cleanName)
                            .or(() -> roleRepository.findByName("ROLE_" + cleanName))
                            .orElseThrow(() -> new ResourceNotFoundException("Role", "name", roleName));
                    SecurityUtils.checkRoleGrant(role);
                    if (role.getStatus() != null && "INACTIVE".equalsIgnoreCase(role.getStatus())) {
                        throw new BusinessException("Cannot assign inactive role: " + role.getName());
                    }
                    roles.add(role);
                }
            }
            user.setRoles(roles);
        }

        user.setApprovalStatus("APPROVED");
        user.setIsActive(true);

        user.setEmployeeCode(user.getEmployeeCode());
        User approvedUser = userRepository.save(user);

        auditLogService.log(
                "USER_APPROVE",
                "EMPLOYEES",
                "User",
                user.getUsername(),
                String.format("User '%s' approved with roles: %s", user.getUsername(), request.getRoles() != null ? request.getRoles() : "None")
        );

        return UserDto.from(approvedUser);
    }

    @Transactional
    public UserDto rejectUser(Long id, String reason) {
        reason = com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
        User user = userRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", id));

        SecurityUtils.enforceCanEdit("USER", "Employee: " + user.getUsername());
        SecurityUtils.protectUser(user);
        if (SecurityUtils.isSuperAdmin(user)) {
            throw new BusinessException("Super Administrator cannot be rejected.");
        }

        if (!"PENDING".equals(user.getApprovalStatus())) throw new BusinessException("Only pending registrations can be rejected");
        user.setRejectionReason(reason);
        user.setApprovalStatus("REJECTED");
        user.setIsActive(false);

        User rejectedUser = userRepository.save(user);

        auditLogService.log(
                "USER_REJECT",
                "EMPLOYEES",
                "User",
                user.getUsername(),
                String.format("User '%s' registration rejected: %s", user.getUsername(), reason)
        );

        return UserDto.from(rejectedUser);
    }

    @Transactional
    public void deleteUser(Long id) {
        User user = userRepository.findById(id).orElse(null);
        if (user != null) {
            String approval = user.getApprovalStatus();
            if ("PENDING".equalsIgnoreCase(approval) || "REJECTED".equalsIgnoreCase(approval)) {
                throw new BusinessException("Employee registration requests cannot be deleted. Approvals must be approved or rejected.");
            }
        }
        recycleBin.delete("USER", id);
    }

    @Transactional(readOnly = true)
    public java.util.List<UserDto> getActiveUsers() {
        return userRepository.findAll().stream()
                .filter(u -> Boolean.TRUE.equals(u.getIsActive()) && "APPROVED".equalsIgnoreCase(u.getApprovalStatus()))
                .map(UserDto::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public java.util.List<UserDto> getPosStaff() {
        return userRepository.findAll().stream()
                .filter(com.nbh.erp.customer.service.PosCustomerAccess::canUsePos)
                .map(UserDto::from)
                .toList();
    }
}
