package com.nbh.erp;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.customer.service.CustomerAssignmentPolicy;
import com.nbh.erp.customergroup.dto.CreateCustomerGroupRequest;
import com.nbh.erp.customergroup.dto.CustomerGroupDto;
import com.nbh.erp.customergroup.entity.CustomerGroup;
import com.nbh.erp.customergroup.repository.CustomerGroupRepository;
import com.nbh.erp.customergroup.service.CustomerGroupService;
import com.nbh.erp.inventory.repository.StockBalanceRepository;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.recyclebin.RecycleBinService;
import com.nbh.erp.supplier.service.SupplierService;
import com.nbh.erp.user.repository.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CustomerGroupDraftUnitTest {

    @Mock CustomerGroupRepository customerGroupRepository;
    @Mock UserRepository userRepository;
    @Mock CustomerRepository customerRepository;
    @Mock AuditLogService auditLogService;
    @Mock CustomerAssignmentPolicy assignmentPolicy;
    @Mock EntityManager entityManager;
    @Mock SupplierService supplierService;
    @Mock StockService stockService;
    @Mock StockBalanceRepository stockBalanceRepository;

    private CustomerGroupService service;
    private RecycleBinService recycleBinService;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("admin", "pw", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")))
        );
        service = new CustomerGroupService(customerGroupRepository, userRepository, customerRepository, auditLogService, assignmentPolicy);
        recycleBinService = new RecycleBinService(entityManager, assignmentPolicy, customerRepository, supplierService, auditLogService, stockService, stockBalanceRepository);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void jsonSerializationPreservesDraftFlagsAndStatus() throws Exception {
        JsonMapper mapper = JsonMapper.builder().build();
        CreateCustomerGroupRequest byIsDraft = mapper.readValue("{\"groupName\":\"Draft A\",\"isDraft\":true,\"isActive\":false}", CreateCustomerGroupRequest.class);
        assertTrue(byIsDraft.isDraftRequested());

        CreateCustomerGroupRequest byDraft = mapper.readValue("{\"groupName\":\"Draft B\",\"draft\":true}", CreateCustomerGroupRequest.class);
        assertTrue(byDraft.isDraftRequested());

        CreateCustomerGroupRequest byStatus = mapper.readValue("{\"groupName\":\"Draft C\",\"status\":\"DRAFT\",\"isActive\":false}", CreateCustomerGroupRequest.class);
        assertTrue(byStatus.isDraftRequested());

        CustomerGroup entity = CustomerGroup.builder().id(9L).groupCode("GRP-009").groupName("Draft A").status("DRAFT").isActive(false).build();
        String json = mapper.writeValueAsString(CustomerGroupDto.from(entity, List.of()));
        assertTrue(json.contains("\"status\":\"DRAFT\""), json);
        assertTrue(json.contains("\"isDraft\":true"), json);
        assertTrue(json.contains("\"isActive\":false"), json);
    }

    @Test
    void draftLifecyclePersistsDraftNotInactiveAndSupportsReactivation() {
        when(customerGroupRepository.existsByGroupCode("GRP-DRAFT1")).thenReturn(false);
        when(assignmentPolicy.lockCustomers(List.of())).thenReturn(List.of());
        when(customerGroupRepository.save(any(CustomerGroup.class))).thenAnswer(inv -> {
            CustomerGroup g = inv.getArgument(0);
            if (g.getId() == null) g.setId(42L);
            return g;
        });
        when(customerRepository.findByCustomerGroupId(42L)).thenReturn(List.of());

        CreateCustomerGroupRequest createDraft = CreateCustomerGroupRequest.builder()
                .groupCode("GRP-DRAFT1")
                .groupName("Draft group")
                .isDraft(true)
                .status("DRAFT")
                .isActive(false)
                .build();
        CustomerGroupDto created = service.createGroup(createDraft);
        assertEquals("DRAFT", created.getStatus());
        assertEquals(Boolean.TRUE, created.getIsDraft());
        assertEquals(Boolean.FALSE, created.getIsActive());

        CustomerGroup storedDraft = CustomerGroup.builder()
                .id(42L)
                .groupCode("GRP-DRAFT1")
                .groupName("Draft group")
                .status("DRAFT")
                .isActive(false)
                .build();
        when(customerGroupRepository.findByIdForUpdate(42L)).thenReturn(Optional.of(storedDraft));

        assertThrows(BusinessException.class, () -> service.toggleActive(42L));
        assertThrows(BusinessException.class, () -> service.changeStatus(42L, "ACTIVE", "Cannot activate via toggle"));

        CustomerGroupDto resaved = service.updateGroup(42L, CreateCustomerGroupRequest.builder()
                .groupName("Draft group v2")
                .isDraft(true)
                .status("DRAFT")
                .isActive(false)
                .build());
        assertEquals("DRAFT", resaved.getStatus());
        assertEquals(Boolean.TRUE, resaved.getIsDraft());
        assertEquals(Boolean.FALSE, resaved.getIsActive());

        CustomerGroupDto activated = service.updateGroup(42L, CreateCustomerGroupRequest.builder()
                .groupName("Draft group v2")
                .isDraft(false)
                .status("ACTIVE")
                .isActive(true)
                .build());
        assertEquals("ACTIVE", activated.getStatus());
        assertEquals(Boolean.FALSE, activated.getIsDraft());
        assertEquals(Boolean.TRUE, activated.getIsActive());
    }

    @Test
    void activeQueriesExcludeDraftsWhileIncludeInactiveIncludesThem() {
        CustomerGroup active = CustomerGroup.builder().id(1L).groupCode("G-1").groupName("Active").status("ACTIVE").isActive(true).build();
        CustomerGroup draft = CustomerGroup.builder().id(2L).groupCode("G-2").groupName("Draft").status("DRAFT").isActive(false).build();
        CustomerGroup deleted = CustomerGroup.builder().id(3L).groupCode("G-3").groupName("Deleted").status("INACTIVE").isActive(false).build();
        deleted.setDeletedAt(java.time.LocalDateTime.now());

        when(customerGroupRepository.findAll()).thenReturn(List.of(active, draft, deleted));
        when(customerGroupRepository.findByIsActiveTrue()).thenReturn(List.of(active, draft));
        when(customerRepository.findByCustomerGroupId(any())).thenReturn(List.of());

        List<CustomerGroupDto> all = service.getAllGroups(true);
        assertEquals(List.of(1L, 2L), all.stream().map(CustomerGroupDto::getId).sorted().toList());
        assertEquals("DRAFT", all.stream().filter(g -> g.getId().equals(2L)).findFirst().orElseThrow().getStatus());

        List<CustomerGroupDto> onlyActive = service.getActiveGroups();
        assertEquals(List.of(1L), onlyActive.stream().map(CustomerGroupDto::getId).toList());
        assertEquals(List.of(1L), service.getAllGroups(false).stream().map(CustomerGroupDto::getId).toList());
    }

    @Test
    void recycleBinPreservesDraftStatusAcrossDeleteAndRestore() {
        CustomerGroup draft = CustomerGroup.builder().id(10L).groupCode("G-10").groupName("Draft bin").status("DRAFT").isActive(false).build();
        when(entityManager.find(CustomerGroup.class, 10L, LockModeType.PESSIMISTIC_WRITE)).thenReturn(draft);

        recycleBinService.delete("CUSTOMER_GROUP", 10L, "Duplicate draft");
        assertEquals("DRAFT", draft.getStatusBeforeDelete());
        assertEquals("INACTIVE", draft.getStatus());
        assertEquals(Boolean.FALSE, draft.getIsActive());
        assertTrue(draft.isDeleted());

        recycleBinService.restore("CUSTOMER_GROUP", 10L);
        assertFalse(draft.isDeleted());
        assertEquals("DRAFT", draft.getStatus());
        assertEquals(Boolean.FALSE, draft.getIsActive());
    }
}
