package com.nbh.erp.auth.service;

import com.nbh.erp.auth.dto.*;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.security.UserPrincipal;
import com.nbh.erp.security.jwt.JwtTokenProvider;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    @org.springframework.beans.factory.annotation.Autowired private com.nbh.erp.user.service.PasswordResetHistoryService passwordResetHistoryService;

    private final AuthenticationManager authenticationManager;
    private final JwtTokenProvider tokenProvider;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final com.nbh.erp.auth.repository.RefreshSessionRepository refreshSessions;
    private final SessionActivityService sessionActivity;
    private static final String LOGIN_FAILURE = "Invalid username or password";
    private static final String DUMMY_HASH = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder()
            .encode(java.util.UUID.randomUUID().toString());
    private final com.nbh.erp.role.repository.PermissionRepository permissionRepository;
    private final LoginProtection loginProtection;

    @Transactional
    public void signup(SignupRequest request) {
        if (request == null) {
            throw new BusinessException("Registration details are required.");
        }

        String trimmedUsername = request.getUsername() != null ? request.getUsername().trim() : "";
        String trimmedFullName = request.getFullName() != null ? request.getFullName().trim() : "";
        String trimmedEmail = request.getEmail() != null ? request.getEmail().trim().toLowerCase(java.util.Locale.ROOT) : "";
        String rawPhone = request.getPhone() != null ? request.getPhone().trim() : "";
        String password = request.getPassword() != null ? request.getPassword() : "";
        String confirmPassword = request.getConfirmPassword();

        // 1. Username validation
        if (trimmedUsername.isEmpty()) {
            throw new BusinessException("Username is required.");
        }
        if (trimmedUsername.length() < 3 || trimmedUsername.length() > 50) {
            throw new BusinessException("Username must be between 3 and 50 characters.");
        }
        if (!trimmedUsername.matches("^[a-zA-Z0-9._-]+$")) {
            throw new BusinessException("Username can only contain letters, numbers, dots, hyphens, and underscores.");
        }

        // 2. Full Name validation
        if (trimmedFullName.isEmpty()) {
            throw new BusinessException("Full name is required.");
        }
        if (trimmedFullName.length() < 2 || trimmedFullName.length() > 100) {
            throw new BusinessException("Full name must be between 2 and 100 characters.");
        }
        if (!trimmedFullName.matches(com.nbh.erp.common.validation.SignupFieldValidator.FULL_NAME_PATTERN)) {
            throw new BusinessException("Full name can only contain letters, spaces, hyphens, apostrophes, and dots.");
        }

        // 3. Email validation
        if (trimmedEmail.isEmpty()) {
            throw new BusinessException("Email address is required.");
        }
        if (trimmedEmail.length() > 100 || !com.nbh.erp.common.validation.SignupFieldValidator.validEmail(trimmedEmail)) {
            throw new BusinessException("Enter a valid email address.");
        }

        // 4. Phone validation & normalization
        if (rawPhone.isEmpty()) {
            throw new BusinessException("Phone number is required.");
        }
        com.nbh.erp.common.validation.PhoneValidator phoneValidator = new com.nbh.erp.common.validation.PhoneValidator();
        if (!phoneValidator.isValid(rawPhone, null)) {
            throw new BusinessException("Enter a valid contact number (e.g. +94 77 123 4567).");
        }
        String normalizedPhone;
        try {
            normalizedPhone = com.nbh.erp.common.validation.PhoneValidator.normalize(rawPhone);
        } catch (Exception ex) {
            normalizedPhone = rawPhone;
        }

        // 5. Password & Confirm Password validation
        if (password.isEmpty()) {
            throw new BusinessException("Password is required.");
        }
        if (confirmPassword != null && !password.equals(confirmPassword)) {
            throw new BusinessException("Passwords do not match.");
        }
        com.nbh.erp.common.validation.PasswordValidator.validate(password, trimmedUsername, trimmedEmail);

        // 6. Uniqueness checks: Username, Email, Phone
        List<String> conflicts = new ArrayList<>();
        if (userRepository.existsByUsernameIgnoreCase(trimmedUsername)) {
            conflicts.add("username: Username '" + trimmedUsername + "' is already registered. Please choose another username.");
        }

        if (userRepository.findByEmailIgnoreCase(trimmedEmail).isPresent()) {
            conflicts.add("email: This email address is already registered. Please use another email or sign in.");
        }

        String cleanDigits = rawPhone.replaceAll("[^0-9]", "");
        List<User> phoneMatches = userRepository.findMatchingPhone(rawPhone, normalizedPhone, cleanDigits);
        if (!phoneMatches.isEmpty()) {
            conflicts.add("phone: This phone number is already registered. Please use a different phone number and try again.");
        }
        if (!conflicts.isEmpty()) throw new com.nbh.erp.common.exception.SignupConflictException(conflicts);

        // 7. Persist new user pending approval
        User user = User.builder()
                .username(trimmedUsername)
                .password(passwordEncoder.encode(password))
                .email(trimmedEmail)
                .fullName(trimmedFullName)
                .phone(normalizedPhone != null ? normalizedPhone : rawPhone)
                .isActive(false) // Inactive until approved by administrator
                .approvalStatus("PENDING")
                .roles(new HashSet<>())
                .build();
        user.setCreatedBy(trimmedUsername);
        user.setUpdatedBy(trimmedUsername);

        userRepository.save(user);
        user.setEmployeeCode(user.getEmployeeCode());
        userRepository.save(user);
        log.info("New user registered and pending approval: '{}' (email: {}, phone: {})", user.getUsername(), user.getEmail(), user.getPhone());
    }

    @Transactional
    public LoginResponse login(LoginRequest request) {
        String usernameOrEmail = request.getUsername() != null ? request.getUsername().trim() : "";

        User candidateUser = userRepository.findByUsernameOrEmailWithRolesAndPermissions(usernameOrEmail).orElse(null);
        // The immutable ID unifies email, username and MySQL's case-insensitive aliases.
        String accountKey = candidateUser != null ? "user:" + candidateUser.getId() : null;
        // Unknown names still receive the same dummy hash/failure, but cannot fill the account cache.
        boolean allowed = candidateUser != null && loginProtection.beginAccount(accountKey);
        if (!allowed || candidateUser == null || !UserPrincipal.create(candidateUser).isEnabled()) {
            passwordEncoder.matches(request.getPassword(), DUMMY_HASH);
            log.info("login outcome=denied");
            throw new org.springframework.security.authentication.BadCredentialsException(LOGIN_FAILURE);
        }

        Authentication authentication;
        try {
            authentication = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(candidateUser.getUsername(), request.getPassword()));
        } catch (org.springframework.security.authentication.BadCredentialsException |
                 org.springframework.security.authentication.AccountStatusException ex) {
            log.info("login outcome=denied");
            throw new org.springframework.security.authentication.BadCredentialsException(LOGIN_FAILURE);
        }
        loginProtection.success(accountKey);
        log.info("login outcome=success accountId={}", candidateUser.getId());

        SecurityContextHolder.getContext().setAuthentication(authentication);
        UserPrincipal userPrincipal = (UserPrincipal) authentication.getPrincipal();

        String refreshToken = newRefreshSession(userPrincipal);
        String accessToken = tokenProvider.generateAccessToken(authentication, tokenProvider.claims(refreshToken).get("sid", String.class));

        List<String> roles = userPrincipal.getRoles();
        List<String> permissions = userPrincipal.getPermissions();

        return LoginResponse.builder()
                .accessToken(accessToken)
                .refreshToken(refreshToken)
                .id(userPrincipal.getId())
                .username(userPrincipal.getUsername())
                .email(userPrincipal.getEmail())
                .fullName(userPrincipal.getFullName())
                .phone(userPrincipal.getPhone())
                .mustChangePassword(userPrincipal.isMustChangePassword())
                .employeeCode(userPrincipal.getEmployeeCode())
                .roles(roles)
                .permissions(permissions)
                .build();
    }

    @Transactional
    public LoginResponse refreshToken(RefreshTokenRequest request) {
        return refreshToken(request != null ? request.getRefreshToken() : null);
    }

    @Transactional
    public LoginResponse refreshToken(String refreshToken) {
        if (refreshToken == null || !tokenProvider.validateToken(refreshToken, "REFRESH")) {
            throw new org.springframework.security.authentication.BadCredentialsException("Invalid or expired refresh token");
        }

        String username = tokenProvider.getUsernameFromToken(refreshToken);
        User user = userRepository.findByUsernameOrEmailWithRolesAndPermissions(username)
                .orElseThrow(() -> new ResourceNotFoundException("User", "username", username));

        UserPrincipal principal = UserPrincipal.create(user);
        if (!principal.isEnabled() || !tokenProvider.matchesVersion(refreshToken, user.getTokenVersion()))
            throw new org.springframework.security.authentication.BadCredentialsException("Session expired");
        var claims = tokenProvider.claims(refreshToken);
        var session = refreshSessions.lockById(claims.get("sid", String.class))
            .orElseThrow(() -> new org.springframework.security.authentication.BadCredentialsException("Session expired"));
        if (!session.getUsername().equals(username) || !session.getTokenId().equals(claims.getId()) || session.getExpiresAt().isBefore(java.time.Instant.now()))
            throw new org.springframework.security.authentication.BadCredentialsException("Refresh token already used or expired");
        sessionActivity.requireActive(session);
        session.setTokenId(java.util.UUID.randomUUID().toString());
        session.setExpiresAt(java.time.Instant.now().plusMillis(tokenProvider.getRefreshMs()));
        refreshSessions.save(session);
        String rotated = tokenProvider.generateRefreshToken(username, user.getTokenVersion(), session.getId(), session.getTokenId());
        Authentication authentication = new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());

        String newAccessToken = tokenProvider.generateAccessToken(authentication, session.getId());

        return LoginResponse.builder()
                .accessToken(newAccessToken)
                .refreshToken(rotated)
                .id(principal.getId())
                .username(principal.getUsername())
                .email(principal.getEmail())
                .fullName(principal.getFullName())
                .phone(principal.getPhone())
                .mustChangePassword(principal.isMustChangePassword())
                .employeeCode(principal.getEmployeeCode())
                .roles(principal.getRoles())
                .permissions(principal.getPermissions())
                .build();
    }

    @Transactional(readOnly = true)
    public UserProfileDto getCurrentUserProfile() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof UserPrincipal)) {
            throw new BusinessException("User is not authenticated");
        }

        UserPrincipal principal = (UserPrincipal) auth.getPrincipal();

        return UserProfileDto.builder()
                .id(principal.getId())
                .username(principal.getUsername())
                .email(principal.getEmail())
                .fullName(principal.getFullName())
                .phone(principal.getPhone())
                .mustChangePassword(principal.isMustChangePassword())
                .employeeCode(principal.getEmployeeCode())
                .isActive(principal.isEnabled())
                .roles(principal.getRoles())
                .permissions(principal.getPermissions())
                .build();
    }

    @Transactional
    public UserProfileDto updateCurrentUserProfile(UpdateProfileRequest request) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof UserPrincipal)) {
            throw new BusinessException("User is not authenticated");
        }

        String currentAuthUsername = auth.getName();
        User user = userRepository.findByUsername(currentAuthUsername)
                .or(() -> userRepository.findByEmail(currentAuthUsername))
                .orElseThrow(() -> new ResourceNotFoundException("User", "username", currentAuthUsername));

        if (request == null) throw new BusinessException("Profile details are required.");
        String fullName = request.getFullName() == null ? "" : request.getFullName().trim();
        String email = request.getEmail() == null ? "" : request.getEmail().trim().toLowerCase(java.util.Locale.ROOT);
        String newUsername = request.getUsername() == null ? "" : request.getUsername().trim();

        if (fullName.length() < 2 || fullName.length() > 100
                || !fullName.matches(com.nbh.erp.common.validation.SignupFieldValidator.FULL_NAME_PATTERN)) {
            throw new BusinessException("Full name must be 2–100 characters and contain only letters, spaces, hyphens, apostrophes, and dots.");
        }
        if (email.length() > 100 || !com.nbh.erp.common.validation.SignupFieldValidator.validEmail(email)) {
            throw new BusinessException("Enter a valid email address.");
        }
        if (org.springframework.util.StringUtils.hasText(newUsername) && !newUsername.equalsIgnoreCase(user.getUsername())) {
            throw new BusinessException("Username cannot be changed once registered to maintain historical print records and audit integrity.");
        }

        List<String> conflicts = new ArrayList<>();

        // Check if email already used by someone else
        if (!email.equalsIgnoreCase(user.getEmail())) {
            userRepository.findByEmailIgnoreCase(email)
                    .ifPresent(existing -> {
                        if (!existing.getId().equals(user.getId())) {
                            conflicts.add("email: Email '" + request.getEmail() + "' is already in use by another account.");
                        }
                    });
        }

        String profilePhone = com.nbh.erp.common.validation.PhoneValidator.normalize(request.getPhone());
        if (profilePhone != null) {
            String cleanDigits = request.getPhone().replaceAll("[^0-9]", "");
            List<User> phoneMatches = userRepository.findMatchingPhone(request.getPhone().trim(), profilePhone, cleanDigits);
            if (phoneMatches.stream().anyMatch(existing -> !existing.getId().equals(user.getId()))) {
                conflicts.add("phone: This phone number is already registered. Please use a different phone number and try again.");
            }
        }

        if (!conflicts.isEmpty()) {
            throw new com.nbh.erp.common.exception.SignupConflictException(conflicts);
        }

        user.setFullName(fullName);
        user.setEmail(email);
        user.setPhone(profilePhone);
        // Note: Username cannot be changed to maintain print records and historical audit integrity.

        // Password change if supplied
        if (org.springframework.util.StringUtils.hasText(request.getNewPassword())) {
            if (!org.springframework.util.StringUtils.hasText(request.getCurrentPassword())) {
                throw new BusinessException("Current password is required to set a new password.");
            }
            if (!passwordEncoder.matches(request.getCurrentPassword(), user.getPassword())) {
                throw new BusinessException("Current password does not match.");
            }
            com.nbh.erp.common.validation.PasswordValidator.validate(request.getNewPassword(), user.getUsername(), email);
            if (passwordEncoder.matches(request.getNewPassword(), user.getPassword())) {
                throw new BusinessException("Choose a password different from your current password.");
            }
            user.setMustChangePassword(false);
            user.setPassword(passwordEncoder.encode(request.getNewPassword()));
            user.setTokenVersion(user.getTokenVersion() + 1);
        }

        User saved = userRepository.save(user);
        log.info("User '{}' updated profile successfully", user.getUsername());

        String freshToken = null;

        List<com.nbh.erp.role.entity.Role> activeRoles = saved.getRoles() != null
                ? saved.getRoles().stream()
                        .filter(r -> r != null && (r.getStatus() == null || !"INACTIVE".equalsIgnoreCase(r.getStatus())))
                        .collect(Collectors.toList())
                : java.util.Collections.emptyList();

        List<String> roles = activeRoles.stream()
                .map(com.nbh.erp.role.entity.Role::getName)
                .collect(Collectors.toList());

        List<String> permissions = activeRoles.stream()
                .filter(r -> r.getPermissions() != null)
                .flatMap(r -> r.getPermissions().stream())
                .map(p -> p.getName())
                .distinct()
                .collect(Collectors.toList());

        return UserProfileDto.builder()
                .id(saved.getId())
                .username(saved.getUsername())
                .email(saved.getEmail())
                .fullName(saved.getFullName())
                .phone(saved.getPhone())
                .mustChangePassword(saved.isMustChangePassword())
                .employeeCode(saved.getEmployeeCode())
                .isActive(saved.getIsActive())
                .roles(roles)
                .permissions(permissions)
                .accessToken(freshToken)
                .build();
    }
    @Transactional
    public void changePassword(ChangePasswordRequest request) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof UserPrincipal principal)) {
            throw new BusinessException("User is not authenticated");
        }
        User user = userRepository.findByIdForUpdate(principal.getId())
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", principal.getId()));
        if (request == null || !org.springframework.util.StringUtils.hasText(request.getCurrentPassword())) {
            throw new BusinessException("Current password is required to set a new password.");
        }
        if (!passwordEncoder.matches(request.getCurrentPassword(), user.getPassword())) {
            throw new BusinessException("Current password does not match.");
        }
        com.nbh.erp.common.validation.PasswordValidator.validate(request.getNewPassword(), user.getUsername(), user.getEmail());
        if (!java.util.Objects.equals(request.getNewPassword(), request.getConfirmPassword())) {
            throw new BusinessException("Passwords do not match.");
        }
        if (passwordEncoder.matches(request.getNewPassword(), user.getPassword())) {
            throw new BusinessException("Choose a password different from your current password.");
        }
        user.setMustChangePassword(false);
        user.setPassword(passwordEncoder.encode(request.getNewPassword()));
        user.setTokenVersion(user.getTokenVersion() + 1);
        userRepository.save(user);
        log.info("Password changed for account id={}", user.getId());
    }

    private String newRefreshSession(UserPrincipal principal) {
        var session = new com.nbh.erp.auth.entity.RefreshSession();
        session.setId(java.util.UUID.randomUUID().toString());
        session.setTokenId(java.util.UUID.randomUUID().toString());
        session.setUsername(principal.getUsername());
        session.setTokenVersion(principal.getTokenVersion());
        session.setExpiresAt(java.time.Instant.now().plusMillis(tokenProvider.getRefreshMs()));
        refreshSessions.save(session);
        return tokenProvider.generateRefreshToken(principal.getUsername(), principal.getTokenVersion(), session.getId(), session.getTokenId());
    }
    @Transactional
    public void logout(String refreshToken) {
        if (refreshToken != null && tokenProvider.validateToken(refreshToken, "REFRESH")) {
            try {
                var claims = tokenProvider.claims(refreshToken);
                String sessionId = claims.get("sid", String.class);
                if (sessionId != null) {
                    refreshSessions.deleteById(sessionId);
                    log.info("Revoked refresh session '{}' on logout", sessionId);
                }
                String username = claims.getSubject();
                if (username != null) {
                    userRepository.findByUsername(username).ifPresent(u -> {
                        u.setTokenVersion(u.getTokenVersion() + 1);
                        userRepository.save(u);
                        log.info("Incremented token version for user '{}' on cookie-based logout", username);
                    });
                }
            } catch (Exception e) {
                log.warn("Could not revoke refresh session during logout: {}", e.getMessage());
            }
        }

        try {
            var currentUsername = com.nbh.erp.security.SecurityUtils.getCurrentUsername();
            if (currentUsername.isPresent()) {
                userRepository.findByUsername(currentUsername.get()).ifPresent(user -> {
                    user.setTokenVersion(user.getTokenVersion() + 1);
                    userRepository.save(user);
                    log.info("Incremented token version for principal '{}' on logout", user.getUsername());
                });
            }
        } catch (Exception e) {
            log.debug("No active security context during logout: {}", e.getMessage());
        }
    }

    @Transactional
    public void logout() {
        logout(null);
    }
    @Transactional
    public String requestPasswordReset(com.nbh.erp.auth.dto.ForgotPasswordRequest request) {
        if (request == null || !org.springframework.util.StringUtils.hasText(request.getUsernameOrEmail())) {
            throw new BusinessException("Username or registered email is required.");
        }
        String additionalNote = request.getReason() == null ? null : request.getReason().trim();
        if (additionalNote != null && additionalNote.length() > 200) throw new BusinessException("Additional note must be 200 characters or fewer.");
        if (additionalNote != null && additionalNote.isBlank()) additionalNote = null;
        String input = request.getUsernameOrEmail().trim();
        User user = userRepository.findByUsernameOrEmailWithRolesAndPermissions(input)
                .orElseThrow(() -> new BusinessException("No registered account found matching '" + input + "'."));

        // Serialize repeat requests with password changes/cancellations before archiving.
        user = userRepository.findByIdForUpdate(user.getId())
                .orElseThrow(() -> new BusinessException("Registered account not found."));

        if (!Boolean.TRUE.equals(user.getIsActive()) || (user.getApprovalStatus() != null && !"APPROVED".equalsIgnoreCase(user.getApprovalStatus()))) {
            throw new BusinessException("Contact the administrator because you are not active.");
        }

        if (Boolean.TRUE.equals(user.getPasswordResetRequested())) {
            throw new BusinessException("Password reset already requested. Please wait for an administrator to change your password and send it to you.");
        }
        passwordResetHistoryService.archiveCompletedRequest(user);
        user.setResetTemporaryPasswordCiphertext(null);
        user.setPasswordResetRequested(true);
        user.setPasswordResetRequestedAt(java.time.LocalDateTime.now());
        user.setPasswordResetNotes("Reset requested by user on " + user.getPasswordResetRequestedAt());
        user.setPasswordResetAdditionalNote(additionalNote);
        userRepository.save(user);

        // Mask email for privacy (e.g. j***n@domain.com)
        String email = user.getEmail() != null ? user.getEmail() : "";
        String masked = email;
        int atIdx = email.indexOf('@');
        if (atIdx > 2) {
            masked = email.charAt(0) + "***" + email.charAt(atIdx - 1) + email.substring(atIdx);
        } else if (atIdx > 0) {
            masked = email.charAt(0) + "***" + email.substring(atIdx);
        }
        log.info("Password reset request logged for user '{}' (email: {})", user.getUsername(), user.getEmail());
        return masked;
    }

}
