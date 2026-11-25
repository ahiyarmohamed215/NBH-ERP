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

}
