package com.nbh.erp;

import com.nbh.erp.auth.dto.SignupRequest;
import com.nbh.erp.auth.service.AuthService;
import com.nbh.erp.common.exception.SignupConflictException;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {"spring.datasource.url=jdbc:h2:mem:registration-identities;MODE=MySQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1",
        "spring.flyway.enabled=false", "app.security.initial-admin.enabled=false"})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Transactional
class RegistrationIdentityIntegrationTest {
    @Autowired UserRepository users;
    @Autowired AuthService auth;
    @Autowired com.nbh.erp.user.service.UserService userService;
    @Autowired org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;
    @Autowired com.nbh.erp.security.jwt.JwtTokenProvider tokenProvider;
    @Autowired org.springframework.web.context.WebApplicationContext webContext;

    private com.nbh.erp.auth.dto.ChangePasswordRequest passwordRequest(String current, String next, String confirm) {
        var request = new com.nbh.erp.auth.dto.ChangePasswordRequest();
        request.setCurrentPassword(current); request.setNewPassword(next); request.setConfirmPassword(confirm);
        return request;
    }

    @ParameterizedTest
    @ValueSource(strings = {"short", "lowercaseonly123!", "UPPERCASEONLY123!", "NoSymbols123", "NoNumbersHere!", "Password123!", "Current#2026"})
    void dedicatedPasswordChangeEnforcesRegistrationRules(String weak) {
        var current = passwordUser(); String oldHash = current.getPassword(); long version = current.getTokenVersion();
        try {
            assertThrows(com.nbh.erp.common.exception.BusinessException.class,
                    () -> auth.changePassword(passwordRequest("OldRiver#2026", weak, weak)));
            assertEquals(oldHash, current.getPassword()); assertEquals(version, current.getTokenVersion());
        } finally {org.springframework.security.core.context.SecurityContextHolder.clearContext();}
    }

    @Test
    void dedicatedPasswordChangeRejectsWrongCurrentAndConfirmationWithoutTouchingContactDetails() {
        var current = passwordUser(); String hash = current.getPassword();
        try {
            assertThrows(com.nbh.erp.common.exception.BusinessException.class,
                    () -> auth.changePassword(passwordRequest("incorrect-test-value", "River#Stone2026", "River#Stone2026")));
            assertThrows(com.nbh.erp.common.exception.BusinessException.class,
                    () -> auth.changePassword(passwordRequest("OldRiver#2026", "River#Stone2026", "Other#Value2026")));
            assertEquals(hash, current.getPassword());
            current.setPhone("legacy contact value"); users.saveAndFlush(current);
            auth.changePassword(passwordRequest("OldRiver#2026", "River#Stone2026", "River#Stone2026"));
            assertEquals("legacy contact value", current.getPhone());
            assertTrue(passwordEncoder.matches("River#Stone2026", current.getPassword()));
            assertEquals("current", current.getUsername());
        } finally {org.springframework.security.core.context.SecurityContextHolder.clearContext();}
    }

    @Test
    void passwordEndpointRequiresAuthenticationAndRejectsOldTokensAfterChange() throws Exception {
        var current = passwordUser();
        String token = tokenProvider.generateAccessToken(org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication());
        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.webAppContextSetup(webContext)
                .apply(org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity()).build();
        String body = "{\"currentPassword\":\"OldRiver#2026\",\"newPassword\":\"River#Stone2026\",\"confirmPassword\":\"River#Stone2026\"}";
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/change-password")
                .contentType("application/json").content(body)).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isUnauthorized());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/change-password")
                .header("Authorization", "Bearer " + token).contentType("application/json").content(body))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
        assertTrue(passwordEncoder.matches("River#Stone2026", current.getPassword()));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/auth/me")
                .header("Authorization", "Bearer " + token)).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isUnauthorized());
    }

    private User passwordUser() {
        var current = employee("current", "+94771234567");
        current.setPassword(passwordEncoder.encode("OldRiver#2026"));
        current.setApprovalStatus("APPROVED"); users.saveAndFlush(current);
        var principal = com.nbh.erp.security.UserPrincipal.create(current);
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
        return current;
    }

    @ParameterizedTest
    @ValueSource(strings = {"short", "lowercaseonly123!", "UPPERCASEONLY123!", "NoSymbols123", "NoNumbersHere!", "Password123!", "Current#2026", "River#Stone2026xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"})
    void passwordChangesEnforceRegistrationPolicyOnServer(String weakPassword) {
        var current = passwordUser(); long version = current.getTokenVersion(); String hash = current.getPassword();
        try {
            assertThrows(com.nbh.erp.common.exception.BusinessException.class, () -> auth.updateCurrentUserProfile(
                    new com.nbh.erp.auth.dto.UpdateProfileRequest(current.getFullName(), current.getEmail(), current.getPhone(), "OldRiver#2026", weakPassword)));
            assertEquals(version, current.getTokenVersion()); assertEquals(hash, current.getPassword());
            assertEquals("current", current.getUsername()); assertEquals("APPROVED", current.getApprovalStatus());
        } finally {org.springframework.security.core.context.SecurityContextHolder.clearContext();}
    }

    @Test
    void passwordChangeRequiresCurrentPasswordAndRevokesOldTokenVersion() {
        var current = passwordUser(); long version = current.getTokenVersion();
        var authentication = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        String oldToken = tokenProvider.generateAccessToken(authentication);
        try {
            var wrong = assertThrows(com.nbh.erp.common.exception.BusinessException.class, () -> auth.updateCurrentUserProfile(
                    new com.nbh.erp.auth.dto.UpdateProfileRequest(current.getFullName(), current.getEmail(), current.getPhone(), "wrong-test-value", "River#Stone2026")));
            assertTrue(wrong.getMessage().contains("Current password")); assertEquals(version, current.getTokenVersion());
            auth.updateCurrentUserProfile(new com.nbh.erp.auth.dto.UpdateProfileRequest(
                    current.getFullName(), current.getEmail(), current.getPhone(), "OldRiver#2026", "River#Stone2026"));
            assertTrue(passwordEncoder.matches("River#Stone2026", current.getPassword()));
            assertFalse(passwordEncoder.matches("OldRiver#2026", current.getPassword()));
            assertEquals(version + 1, current.getTokenVersion());
            assertFalse(tokenProvider.matchesVersion(oldToken, current.getTokenVersion()));
            assertEquals("current", current.getUsername()); assertEquals("APPROVED", current.getApprovalStatus());
        } finally {org.springframework.security.core.context.SecurityContextHolder.clearContext();}
    }

    private User employee(String name, String phone) {
        return users.saveAndFlush(User.builder().username(name).email(name + "@example.test")
                .fullName("Example Employee").password("test-only-placeholder").phone(phone).build());
    }

    @Test
    void profileEditsRejectAnotherEmployeesEquivalentPhone() {
        employee("existing", "+94771234567");
        var current = employee("current", "+94771234568");
        var principal = com.nbh.erp.security.UserPrincipal.create(current);
        var context = org.springframework.security.core.context.SecurityContextHolder.getContext();
        context.setAuthentication(new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
        try {
            assertThrows(com.nbh.erp.common.exception.BusinessException.class, () -> auth.updateCurrentUserProfile(
                    new com.nbh.erp.auth.dto.UpdateProfileRequest(current.getFullName(), current.getEmail(), "0771234567", null, null)));
            assertEquals("+94771234568", current.getPhone());
        } finally {org.springframework.security.core.context.SecurityContextHolder.clearContext();}
    }

    @Test
    void profileEditsPersistCanonicalPhone() {
        var current = employee("current", null);
        var principal = com.nbh.erp.security.UserPrincipal.create(current);
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
        try {
            var result = auth.updateCurrentUserProfile(new com.nbh.erp.auth.dto.UpdateProfileRequest(
                    current.getFullName(), current.getEmail(), "0771234567", null, null));
            assertEquals("+94771234567", result.getPhone());
        } finally {org.springframework.security.core.context.SecurityContextHolder.clearContext();}
    }

    @Test
    @org.springframework.security.test.context.support.WithMockUser(roles = "ADMIN")
    void approvalCannotAssignAnotherEmployeesPhone() {
        employee("existing", "+94771234567");
        var pending = employee("pending", "+94771234568");
        var request = new com.nbh.erp.user.dto.ApproveUserRequest();
        request.setPhone("0771234567");
        assertThrows(com.nbh.erp.common.exception.DuplicateResourceException.class,
                () -> userService.approveUser(pending.getId(), request));
        assertEquals("PENDING", pending.getApprovalStatus());
        assertEquals("+94771234568", pending.getPhone());
    }

    @ParameterizedTest
    @ValueSource(strings = {"0771234567", "077 123 4567", "+94 77 123 4567", "0094771234567", "+94 (77) 123.4567"})
    void detectsCaseInsensitiveEmailAndEquivalentLegacyPhonesTogether(String legacyPhone) {
        users.saveAndFlush(User.builder().username("existing").email("example@example.test")
                .fullName("Existing Employee").password("test-only-placeholder").phone(legacyPhone).build());
        long before = users.count();
        var conflict = assertThrows(SignupConflictException.class, () -> auth.signup(new SignupRequest(
                "employee", "River#Stone2026", "River#Stone2026", "EXAMPLE@example.test", "Example Employee", "+94771234567")));
        assertTrue(conflict.getErrors().stream().anyMatch(value -> value.startsWith("email:")));
        assertTrue(conflict.getErrors().stream().anyMatch(value -> value.startsWith("phone:")));
        assertEquals(before, users.count());
    }
}
