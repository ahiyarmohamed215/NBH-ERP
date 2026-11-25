package com.nbh.erp;

import com.nbh.erp.auth.dto.ChangePasswordRequest;
import com.nbh.erp.auth.service.AuthService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.role.entity.Role;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.security.UserPrincipal;
import com.nbh.erp.security.jwt.JwtTokenProvider;
import com.nbh.erp.user.dto.CreateUserRequest;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.user.service.PasswordResetMailService;
import com.nbh.erp.user.service.UserService;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@Transactional
class EmployeeRecoveryIntegrationTest {
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired UserService service;
    @Autowired com.nbh.erp.role.service.RoleService roleService;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
    @Autowired AuthService auth;
    @Autowired PasswordEncoder encoder;
    @Autowired JwtTokenProvider tokens;
    @Autowired WebApplicationContext context;
    @MockitoBean PasswordResetMailService mail;
    MockMvc mvc;

    @BeforeEach void setup() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        asAdmin();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }
    void asAdmin() {
        Role role = roles.findByName("ROLE_ADMIN").orElseThrow();
        var principal = UserPrincipal.create(User.builder().id(999999L).username("test-admin").isActive(true).approvalStatus("APPROVED").roles(Set.of(role)).build());
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }
    String token(User user) {
        var principal = UserPrincipal.create(user);
        return tokens.generateAccessToken(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }
    User employee() {
        String key = "recover-" + UUID.randomUUID().toString().substring(0, 8);
        return users.saveAndFlush(User.builder().username(key).email(key + "@example.test").fullName("Recovery Employee")
                .password(encoder.encode("Original!83Z" )).isActive(true).approvalStatus("APPROVED")
                .passwordResetRequested(true).roles(new HashSet<>(Set.of(roles.findByName("ROLE_ADMIN").orElseThrow()))).build());
    }

    @Test void repeatedPasswordResetKeepsClosedRequestsAndTheirReasons() {
        var user = employee();
        var originalRequested = java.time.LocalDateTime.of(2026,11,1,9,30);
        user.setPasswordResetRequestedAt(originalRequested);
        user.setPasswordResetAdditionalNote("Original employee note");
        users.saveAndFlush(user);
        var request = new com.nbh.erp.auth.dto.ForgotPasswordRequest(user.getUsername(), "I cannot sign in on my new device");
        service.cancelPasswordReset(user.getId(), "Duplicate request");
        String cancelledNotes = users.findById(user.getId()).orElseThrow().getPasswordResetNotes();
        auth.requestPasswordReset(request);
        var first = service.getPasswordResetRequests().stream().filter(dto -> dto.getId().equals(user.getId())).toList();
        assertEquals(2, first.size());
        var archived = first.stream().filter(dto -> dto.getResetHistoryId()!=null).findFirst().orElseThrow();
        assertEquals("CANCELLED", archived.getResetStatus());
        assertEquals(cancelledNotes, archived.getPasswordResetNotes());
        assertEquals(originalRequested, archived.getPasswordResetRequestedAt());
        assertEquals("Original employee note", archived.getPasswordResetAdditionalNote());
        assertEquals("I cannot sign in on my new device", users.findById(user.getId()).orElseThrow().getPasswordResetAdditionalNote());
        var newRequested = users.findById(user.getId()).orElseThrow().getPasswordResetRequestedAt();
        assertNotNull(newRequested);
        assertNotEquals(originalRequested, newRequested);
        String pendingNotes = users.findById(user.getId()).orElseThrow().getPasswordResetNotes();
        var duplicate = assertThrows(BusinessException.class, () -> auth.requestPasswordReset(request));
        assertTrue(duplicate.getMessage().contains("already requested"));
        assertEquals(pendingNotes, users.findById(user.getId()).orElseThrow().getPasswordResetNotes());
        assertEquals(2, service.getPasswordResetRequests().stream().filter(dto -> dto.getId().equals(user.getId())).count());
        service.resetPassword(user.getId(), "SecondTemporary!92Z");
        auth.requestPasswordReset(request);
        var history = service.getPasswordResetRequests().stream().filter(dto -> dto.getId().equals(user.getId())).toList();
        assertEquals(3, history.size());
        var changedRequest = history.stream().filter(dto -> "CHANGED".equals(dto.getResetStatus())).findFirst().orElseThrow();
        assertTrue(changedRequest.isTemporaryPasswordAvailable());
        assertEquals("SecondTemporary!92Z",service.revealTemporaryPassword(user.getId(),changedRequest.getResetHistoryId()));
        assertThrows(BusinessException.class,()->service.revealTemporaryPassword(user.getId(),null));
        assertEquals(newRequested, history.stream().filter(dto -> "CHANGED".equals(dto.getResetStatus())).findFirst().orElseThrow().getPasswordResetRequestedAt());
        assertEquals("I cannot sign in on my new device", history.stream().filter(dto -> "CHANGED".equals(dto.getResetStatus())).findFirst().orElseThrow().getPasswordResetAdditionalNote());
        assertEquals(1, history.stream().filter(dto -> "PENDING".equals(dto.getResetStatus())).count());
        assertEquals(1, history.stream().filter(dto -> "CHANGED".equals(dto.getResetStatus())).count());
        assertEquals(1, history.stream().filter(dto -> "CANCELLED".equals(dto.getResetStatus())).count());
        assertEquals(2, history.stream().map(com.nbh.erp.user.dto.UserDto::getResetHistoryId).filter(java.util.Objects::nonNull).distinct().count());
    }

    @Test void partialDraftHasNoFakeIdentityAndCannotSignInOrBeActivated() {
        var request = new CreateUserRequest(); request.setFullName("J");
        var draft = service.saveDraft(null, request, false);
        User user = users.findById(draft.getId()).orElseThrow();
        assertEquals("DRAFT", draft.getStatus()); assertFalse(user.getIsActive());
        assertNull(user.getUsername()); assertNull(user.getEmail()); assertTrue(user.getRoles().isEmpty());
        assertFalse(UserPrincipal.create(user).isEnabled());
        assertThrows(BusinessException.class, () -> service.changeStatus(user.getId(), "ACTIVE", "Try activating draft"));
        assertThrows(BusinessException.class, () -> service.approveUser(user.getId(), null));
        asAdmin();
        request.setFullName("Completed Employee"); request.setUsername("draft-complete");
        request.setEmail("draft-complete@example.test"); request.setPassword("Strong!92X");
        request.setEmployeeType("Contract"); request.setRoles(Set.of("ROLE_ADMIN"));
        var completed = service.saveDraft(user.getId(), request, true);
        assertEquals("ACTIVE", completed.getStatus()); assertEquals("Contract", completed.getEmployeeType());
        assertTrue(UserPrincipal.create(user).isEnabled());
    }

    @Test void onlyDraftEndpointAcceptsIncompleteDetails() throws Exception {
        User admin = employee(); String bearer = token(admin); SecurityContextHolder.clearContext();
        mvc.perform(post("/api/v1/users/drafts").header("Authorization", "Bearer " + bearer).contentType("application/json").content("{\"email\":\"unfinished@\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.status").value("DRAFT"));
        mvc.perform(post("/api/v1/users").header("Authorization", "Bearer " + bearer).contentType("application/json").content("{\"fullName\":\"J\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test void temporaryPasswordRevokesOldTokensAndRequiresChangeForEveryModule() throws Exception {
        User user = employee(); String oldToken = token(user);
        service.resetPassword(user.getId(), "Temporary!93Z");
        assertTrue(user.isMustChangePassword()); assertFalse(user.getPasswordResetRequested());
        assertTrue(encoder.matches("Temporary!93Z", user.getPassword()));
        assertNotNull(user.getResetTemporaryPasswordCiphertext());
        assertFalse(user.getResetTemporaryPasswordCiphertext().contains("Temporary!93Z"));
        assertEquals("Temporary!93Z", service.revealTemporaryPassword(user.getId(),null));
        verifyNoInteractions(mail);
        assertFalse(tokens.matchesVersion(oldToken, user.getTokenVersion()));
        String bearer = token(user); SecurityContextHolder.clearContext();
        mvc.perform(get("/api/v1/users").header("Authorization", "Bearer " + bearer)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + bearer))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.mustChangePassword").value(true));
        mvc.perform(put("/api/v1/auth/profile").header("Authorization", "Bearer " + bearer).contentType("application/json").content("{}"))
                .andExpect(status().isForbidden());
        var principal = UserPrincipal.create(user);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
        var change = new ChangePasswordRequest(); change.setCurrentPassword("Temporary!93Z");
        change.setNewPassword("Permanent!84Y"); change.setConfirmPassword("Permanent!84Y");
        auth.changePassword(change);
        assertFalse(user.isMustChangePassword()); assertTrue(encoder.matches("Permanent!84Y", user.getPassword()));
        assertFalse(tokens.matchesVersion(bearer, user.getTokenVersion()));
    }

    @Test void temporaryPasswordRevealIsAdminOnlyAndNeverCached() throws Exception {
        User user=employee();
        service.resetPassword(user.getId(),"Temporary!93Z");
        String adminToken=token(employee());
        SecurityContextHolder.clearContext();
        mvc.perform(post("/api/v1/users/"+user.getId()+"/password-reset-password/reveal").header("Authorization","Bearer "+adminToken).contentType("application/json").content("{}"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store, private"))
                .andExpect(jsonPath("$.data.password").value("Temporary!93Z"));
        mvc.perform(post("/api/v1/users/"+user.getId()+"/password-reset-password/reveal").contentType("application/json").content("{}"))
                .andExpect(status().isUnauthorized());
    }

    @Test void resetRequiresPendingRequestAndDoesNotUseEmail() {
        User user = employee();
        doThrow(new BusinessException("Email delivery unavailable")).when(mail).send(any(), anyString());
        service.resetPassword(user.getId(), "Temporary!93Z");
        assertTrue(encoder.matches("Temporary!93Z", user.getPassword()));
        assertTrue(user.isMustChangePassword());
        assertFalse(user.getPasswordResetRequested());
        assertThrows(BusinessException.class, () -> service.resetPassword(user.getId(), "Different!94Z"));
        verifyNoInteractions(mail);
    }

    @Test
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void passwordChangeCommitsWithoutEmailDelivery() {
        User user = new org.springframework.transaction.support.TransactionTemplate(transactions).execute(status -> employee());
        try {
            doThrow(new BusinessException("Email delivery unavailable")).when(mail).send(any(), anyString());
            service.resetPassword(user.getId(), "Temporary!93Z");
            User changed = users.findById(user.getId()).orElseThrow();
            assertTrue(encoder.matches("Temporary!93Z", changed.getPassword()));
            assertFalse(changed.getPasswordResetRequested());
            assertTrue(changed.isMustChangePassword());
            assertEquals(user.getTokenVersion()+1, changed.getTokenVersion());
            verifyNoInteractions(mail);
        } finally { users.deleteById(user.getId()); }
    }

    @Test void roleDeletionAllowsUnassignedCustomRolesAndRejectsAssignedRoles() {
        Role role = roles.saveAndFlush(Role.builder().name("ROLE_DELETE_" + UUID.randomUUID().toString().substring(0, 8)).build());
        roleService.deleteRole(role.getId());
        assertFalse(roles.existsById(role.getId()));
        User user = employee();
        assertThrows(BusinessException.class, () -> roleService.deleteRole(user.getRoles().iterator().next().getId()));
    }
}
