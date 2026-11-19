package com.nbh.erp.support.controller;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/v1/system/support")
@RequiredArgsConstructor
@Tag(name = "System Support", description = "Public system support and contact information")
public class SupportController {

    private final UserRepository userRepository;

    @Value("${app.support.hotline:+94 786055054}")
    private String hotline;

    @Value("${app.support.operating-hours:Mon - Fri, 9:00 AM - 5:00 PM}")
    private String operatingHours;

    @Value("${app.support.email:levosys215@gmail.com}")
    private String email;

    @Value("${app.support.website:www.levosys.si}")
    private String website;

    @Value("${app.support.technical-support-email:${app.security.initial-admin.email:admin@nbh.com}}")
    private String technicalSupportEmail;

    @Value("${app.support.useradmin-email:useradmin@nbh.com}")
    private String userAdminEmail;

    @GetMapping
    @Operation(summary = "Get system support contact details")
    public ResponseEntity<ApiResponse<Map<String, String>>> getSupportInfo() {
        String resolvedAdminEmail = resolveTechnicalAdminEmail();
        String resolvedUserAdminEmail = resolveUserAdminEmail(resolvedAdminEmail);

        Map<String, String> data = new LinkedHashMap<>();
        data.put("hotline", hotline);
        data.put("operatingHours", operatingHours);
        data.put("email", email);
        data.put("website", website);
        data.put("technicalSupportEmail", resolvedAdminEmail);
        data.put("userAdminEmail", resolvedUserAdminEmail);

        return ResponseEntity.ok()
                .cacheControl(CacheControl.noCache().mustRevalidate())
                .body(ApiResponse.ok(data));
    }

    private String resolveTechnicalAdminEmail() {
        // 1. Check active user with username "superadmin"
        Optional<User> superadmin = userRepository.findByUsernameIgnoreCase("superadmin")
                .filter(u -> u.getDeletedAt() == null && Boolean.TRUE.equals(u.getIsActive()));
        if (superadmin.isPresent() && superadmin.get().getEmail() != null && !superadmin.get().getEmail().isBlank()) {
            return superadmin.get().getEmail().trim();
        }

        // 2. Look for active Super Administrator by role (most recently updated first)
        List<User> superAdmins = userRepository.findActiveUsersByRoleName("SUPER_ADMIN");
        for (User u : superAdmins) {
            if (u.getEmail() != null && !u.getEmail().isBlank()) {
                return u.getEmail().trim();
            }
        }

        // 3. Check username "admin"
        Optional<User> admin = userRepository.findByUsernameIgnoreCase("admin")
                .filter(u -> u.getDeletedAt() == null && Boolean.TRUE.equals(u.getIsActive()));
        if (admin.isPresent() && admin.get().getEmail() != null && !admin.get().getEmail().isBlank()) {
            return admin.get().getEmail().trim();
        }

        // 4. Look for active Administrator by role
        List<User> admins = userRepository.findActiveUsersByRoleName("ADMIN");
        for (User u : admins) {
            if (u.getEmail() != null && !u.getEmail().isBlank()) {
                return u.getEmail().trim();
            }
        }

        // 5. Fallback to configured technicalSupportEmail
        return technicalSupportEmail;
    }

    private String resolveUserAdminEmail(String resolvedTechnicalEmail) {
        // 1. Check dedicated "useradmin" username
        Optional<User> useradmin = userRepository.findByUsernameIgnoreCase("useradmin")
                .filter(u -> u.getDeletedAt() == null && Boolean.TRUE.equals(u.getIsActive()));
        if (useradmin.isPresent() && useradmin.get().getEmail() != null && !useradmin.get().getEmail().isBlank()) {
            return useradmin.get().getEmail().trim();
        }

        // 2. Check "admin1" username
        Optional<User> admin1 = userRepository.findByUsernameIgnoreCase("admin1")
                .filter(u -> u.getDeletedAt() == null && Boolean.TRUE.equals(u.getIsActive()));
        if (admin1.isPresent() && admin1.get().getEmail() != null && !admin1.get().getEmail().isBlank()) {
            return admin1.get().getEmail().trim();
        }

        // 3. Look for active Administrator by role whose email differs from technical admin
        List<User> admins = userRepository.findActiveUsersByRoleName("ADMIN");
        for (User u : admins) {
            if (u.getEmail() != null && !u.getEmail().isBlank()
                    && !u.getEmail().trim().equalsIgnoreCase(resolvedTechnicalEmail)) {
                return u.getEmail().trim();
            }
        }

        // 4. If configured userAdminEmail is set (and not empty)
        if (userAdminEmail != null && !userAdminEmail.isBlank()) {
            return userAdminEmail;
        }

        // 5. Fallback to any active administrator
        for (User u : admins) {
            if (u.getEmail() != null && !u.getEmail().isBlank()) {
                return u.getEmail().trim();
            }
        }

        return resolvedTechnicalEmail;
    }
}
