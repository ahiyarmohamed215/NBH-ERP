package com.nbh.erp;

import com.nbh.erp.customer.dto.CreateCustomerRequest;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.customer.service.CustomerService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.transaction.annotation.Transactional;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
@WithMockUser(roles="ADMIN")
class CustomerDraftIntegrationTest {
    @Autowired CustomerService customers;
    @Autowired CustomerRepository repository;
    @Autowired jakarta.persistence.EntityManager entityManager;

    private CreateCustomerRequest request(String name, boolean draft) {
        var request = new CreateCustomerRequest();
        request.setName(name); request.setDraft(draft);
        return request;
    }

    @Test void draftsPersistCanBeEditedAndActivateExplicitly() {
        var created = customers.createCustomer(request("Draft customer", true));
        assertEquals("DRAFT", created.getStatus());
        assertFalse(created.getIsActive());
        assertTrue(customers.getDirectoryCustomers().stream().anyMatch(c -> c.getId().equals(created.getId())));
        assertTrue(customers.getActiveCustomers().stream().noneMatch(c -> c.getId().equals(created.getId())));
        assertTrue(customers.searchCustomers("Draft customer").stream().noneMatch(c -> c.getId().equals(created.getId())));
        var edited = customers.updateCustomer(created.getId(), request("Edited draft", true));
        assertEquals("DRAFT", edited.getStatus());
        var active = customers.updateCustomer(created.getId(), request("Ready customer", false));
        assertEquals("ACTIVE", active.getStatus());
        assertTrue(customers.getActiveCustomers().stream().anyMatch(c -> c.getId().equals(created.getId())));
    }

    @Test void inactiveCustomersRemainInDirectoryAndCanBeReactivated() {
        var created = customers.createCustomer(request("Directory customer", false));
        customers.toggleActive(created.getId());
        assertTrue(customers.getAllCustomers().stream().noneMatch(c -> c.getId().equals(created.getId())));
        var inactive = customers.getDirectoryCustomers().stream().filter(c -> c.getId().equals(created.getId())).findFirst().orElseThrow();
        assertEquals("INACTIVE", inactive.getStatus());

        var editReq = request("Edited inactive customer", false);
        editReq.setAddress("123 Updated Lane");
        var updatedInactive = customers.updateCustomer(created.getId(), editReq);
        assertEquals("INACTIVE", updatedInactive.getStatus());
        assertEquals("Edited inactive customer", updatedInactive.getName());
        assertEquals("123 Updated Lane", updatedInactive.getAddress());

        customers.toggleActive(created.getId());
        assertEquals("ACTIVE", customers.getCustomerById(created.getId()).getStatus());
    }

    @Test void activeCustomersCannotBeMovedBackToDraft() {
        var created = customers.createCustomer(request("Live customer", false));
        assertThrows(com.nbh.erp.common.exception.BusinessException.class,
            () -> customers.updateCustomer(created.getId(), request("Live customer", true)));
    }
    @Test void statusChangeReasonPersistsAndIsReturnedInCustomerDetails() {
        var created = customers.createCustomer(request("Reason customer", false));
        var inactive = customers.changeStatus(created.getId(), "INACTIVE", "  Account temporarily closed  ");
        assertEquals("INACTIVE", inactive.getStatus());
        assertEquals("Account temporarily closed", inactive.getStatusReason());
        repository.flush();
        entityManager.clear();
        assertEquals("Account temporarily closed", customers.getDirectoryCustomers().stream().filter(c -> c.getId().equals(created.getId())).findFirst().orElseThrow().getStatusReason());
        var active = customers.changeStatus(created.getId(), "ACTIVE", "Account reopened");
        assertEquals("ACTIVE", active.getStatus());
        assertEquals("Account reopened", active.getStatusReason());
        assertEquals("Account reopened", customers.getDirectoryCustomers().stream().filter(c -> c.getId().equals(created.getId())).findFirst().orElseThrow().getStatusReason());
    }

    @Test void statusChangesRequireValidTargetAndReason() {
        var created = customers.createCustomer(request("Validated status customer", false));
        for (String reason : new String[]{"", "   ", "x".repeat(1001)}) {
            assertThrows(com.nbh.erp.common.exception.BusinessException.class, () -> customers.changeStatus(created.getId(), "INACTIVE", reason));
        }
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () -> customers.changeStatus(created.getId(), "DRAFT", "Invalid transition"));
        assertEquals("ACTIVE", customers.getCustomerById(created.getId()).getStatus());

        var draft = customers.createCustomer(request("Locked status draft", true));
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () -> customers.changeStatus(draft.getId(), "ACTIVE", "Attempt direct activate"));
        assertThrows(com.nbh.erp.common.exception.BusinessException.class, () -> customers.toggleActive(draft.getId()));
        assertEquals("DRAFT", customers.getDirectoryCustomers().stream().filter(c -> c.getId().equals(draft.getId())).findFirst().orElseThrow().getStatus());
    }

    @Test
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void customerPopupResolvesActiveAndInactiveDetailsWithoutAnOuterTransaction() {
        var created = customers.createCustomer(request("Popup details customer", false));
        try {
            assertEquals(created.getId(), customers.getCustomerByIdOrPublicId(created.getPublicId()).getId());
            customers.changeStatus(created.getId(), "INACTIVE", "Customer account on hold");
            var details = customers.getCustomerByIdOrPublicId(created.getPublicId());
            assertEquals("INACTIVE", details.getStatus());
            assertEquals("Customer account on hold", details.getStatusReason());
            assertEquals(created.getId(), customers.getCustomerByIdOrPublicId(created.getId().toString()).getId());
            var deleted = repository.findById(created.getId()).orElseThrow();
            deleted.setDeletedAt(java.time.LocalDateTime.now());
            repository.saveAndFlush(deleted);
            assertThrows(com.nbh.erp.common.exception.BusinessException.class,
                    () -> customers.getCustomerByIdOrPublicId(created.getPublicId()));
        } finally {
            repository.deleteById(created.getId());
        }
    }

    @Test void draftCustomerPersistsAssignedActiveGroupsAndActivatesCleanly(
            @Autowired com.nbh.erp.customergroup.repository.CustomerGroupRepository groupRepo) {
        var activeGroup = groupRepo.saveAndFlush(com.nbh.erp.customergroup.entity.CustomerGroup.builder()
                .groupCode("GRP-DR1").groupName("Draft Customer Group A").status("ACTIVE").isActive(true).build());
        var activeGroup2 = groupRepo.saveAndFlush(com.nbh.erp.customergroup.entity.CustomerGroup.builder()
                .groupCode("GRP-DR2").groupName("Draft Customer Group B").status("ACTIVE").isActive(true).build());
        var draftReq = request("Group draft customer", true);
        draftReq.setCustomerGroupIds(java.util.List.of(activeGroup.getId(), activeGroup2.getId()));
        var created = customers.createCustomer(draftReq);
        assertEquals("DRAFT", created.getStatus());
        assertEquals(java.util.Set.of(activeGroup.getId(), activeGroup2.getId()), java.util.Set.copyOf(created.getCustomerGroupIds()));

        var activateReq = request("Group active customer", false);
        activateReq.setCustomerGroupIds(java.util.List.of(activeGroup2.getId()));
        var activated = customers.updateCustomer(created.getId(), activateReq);
        assertEquals("ACTIVE", activated.getStatus());
        assertEquals(java.util.List.of(activeGroup2.getId()), activated.getCustomerGroupIds());
    }

}
