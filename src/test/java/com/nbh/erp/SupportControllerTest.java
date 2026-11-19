package com.nbh.erp;

import com.nbh.erp.common.dto.ApiResponse;
import com.nbh.erp.role.entity.Role;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.support.controller.SupportController;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.ResponseEntity;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:support-controller-test;MODE=MySQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1")
class SupportControllerTest {

    @Autowired
    private SupportController supportController;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RoleRepository roleRepository;

    @Test
    void getSupportInfoReturnsConfiguredContacts() {
        ResponseEntity<ApiResponse<Map<String, String>>> response = supportController.getSupportInfo();
        assertNotNull(response);
        assertEquals(200, response.getStatusCode().value());
        Map<String, String> data = response.getBody().getData();
        assertNotNull(data);
        assertEquals("+94 786055054", data.get("hotline"));
        assertEquals("Mon - Fri, 9:00 AM - 5:00 PM", data.get("operatingHours"));
        assertEquals("levosys215@gmail.com", data.get("email"));
        assertEquals("www.levosys.si", data.get("website"));
        assertNotNull(data.get("technicalSupportEmail"));
        assertNotNull(data.get("userAdminEmail"));
    }

    @Test
    void getSupportInfoReflectsSuperAdminUsernameEmail() {
        String superadminDeskEmail = "superdesk." + System.currentTimeMillis() + "@levosys.si";

        User user = userRepository.findByUsername("superadmin").orElseGet(() ->
                User.builder()
                        .username("superadmin")
                        .password("hashed_password_123")
                        .fullName("Super Administrator Desk")
                        .approvalStatus("APPROVED")
                        .isActive(true)
                        .roles(Set.of())
                        .build()
        );

        user.setEmail(superadminDeskEmail);
        user.setUpdatedAt(LocalDateTime.now().plusSeconds(10));
        userRepository.save(user);

        ResponseEntity<ApiResponse<Map<String, String>>> response = supportController.getSupportInfo();
        assertNotNull(response);
        Map<String, String> data = response.getBody().getData();
        assertNotNull(data);

        assertEquals(superadminDeskEmail, data.get("technicalSupportEmail"),
                "Technical support email must reflect username 'superadmin' email");
    }

    @Test
    void getSupportInfoReflectsSuperAdminRoleEmail() {
        // Delete or deactivate "superadmin" user if present so role resolution is tested
        userRepository.findByUsername("superadmin").ifPresent(u -> {
            u.setIsActive(false);
            userRepository.save(u);
        });

        Role superAdminRole = roleRepository.findByName("ROLE_SUPER_ADMIN").orElseGet(() ->
                roleRepository.save(Role.builder()
                        .name("ROLE_SUPER_ADMIN")
                        .description("Super Administrator")
                        .status("ACTIVE")
                        .build())
        );

        String dynamicEmail = "newsuperadmin." + System.currentTimeMillis() + "@levosys.si";

        User superAdmin = userRepository.findByUsername("custom_superadmin").orElseGet(() ->
                User.builder()
                        .username("custom_superadmin")
                        .password("hashed_password_123")
                        .fullName("Primary Super Administrator")
                        .approvalStatus("APPROVED")
                        .isActive(true)
                        .roles(Set.of(superAdminRole))
                        .build()
        );

        superAdmin.setEmail(dynamicEmail);
        superAdmin.setIsActive(true);
        superAdmin.setUpdatedAt(LocalDateTime.now().plusSeconds(15));
        userRepository.save(superAdmin);

        ResponseEntity<ApiResponse<Map<String, String>>> response = supportController.getSupportInfo();
        assertNotNull(response);
        Map<String, String> data = response.getBody().getData();
        assertNotNull(data);

        assertEquals(dynamicEmail, data.get("technicalSupportEmail"),
                "Technical support email must dynamically reflect active user with ROLE_SUPER_ADMIN");
    }
}
