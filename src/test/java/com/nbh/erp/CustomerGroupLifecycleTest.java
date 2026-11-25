package com.nbh.erp;

import com.nbh.erp.customergroup.dto.CreateCustomerGroupRequest;
import com.nbh.erp.customergroup.entity.CustomerGroup;
import com.nbh.erp.customergroup.repository.CustomerGroupRepository;
import com.nbh.erp.customergroup.service.CustomerGroupService;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.recyclebin.RecycleBinService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.role.entity.Role;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest @Transactional @WithMockUser(roles="ADMIN")
class CustomerGroupLifecycleTest {
    @Autowired CustomerGroupService service;
    @Autowired CustomerGroupRepository groups;
    @Autowired CustomerRepository customers;
    @Autowired RecycleBinService bin;
    @Autowired EntityManager em;
    @Autowired com.nbh.erp.audit.repository.AuditLogRepository audit;
    @Autowired com.nbh.erp.user.repository.UserRepository users;
    @Autowired com.nbh.erp.role.repository.RoleRepository roles;
    @Autowired com.nbh.erp.role.repository.PermissionRepository permissions;
    String key(){return UUID.randomUUID().toString().substring(0,8);}
    Customer customer(){return customers.save(Customer.builder().customerCode("GC-"+key()).name("Group customer").isActive(true).build());}
    CreateCustomerGroupRequest request(List<Long> ids,Long staff){return CreateCustomerGroupRequest.builder().groupCode("GRP-"+key()).groupName("Lifecycle group").assignedStaffId(staff).isActive(true).customerIds(ids).build();}
    User staff(){
        String key=key();
        var role=roles.save(Role.builder().name("ROLE_GROUP_"+key).permissions(new HashSet<>(List.of(permissions.findByName("SALES_CREATE").orElseThrow()))).build());
        return users.save(User.builder().username("group-staff-"+key).fullName("Group staff").email(key+"@example.test").password("test").isActive(true).approvalStatus("APPROVED").roles(new HashSet<>(List.of(role))).build());
    }
    @Test void statusReasonsPersistWithoutChangingMembership(){
        var customer=customer();var created=service.createGroup(request(List.of(customer.getId()),null));
        assertThrows(BusinessException.class,()->service.changeStatus(created.getId(),"INACTIVE"," "));
        assertThrows(BusinessException.class,()->service.changeStatus(created.getId(),"DRAFT","Wrong transition"));
        var inactive=service.changeStatus(created.getId(),"INACTIVE","  Paused for review  ");
        assertFalse(inactive.getIsActive());assertEquals("Paused for review",inactive.getStatusReason());
        em.flush();em.clear();
        assertEquals("Paused for review",service.getGroupById(created.getId()).getStatusReason());
        assertEquals(List.of(customer.getId()),service.getGroupById(created.getId()).getCustomerIds());
        assertEquals("Reviewed and reopened",service.changeStatus(created.getId(),"ACTIVE","Reviewed and reopened").getStatusReason());
    }
    @Test void deleteRequiresReasonAndSupportsRecycleBinRestoreWithoutLosingCustomerLinks(){
        var customer=customer();var created=service.createGroup(request(List.of(customer.getId()),null));
        assertThrows(BusinessException.class,()->bin.delete("CUSTOMER_GROUP",created.getId()," "));
        service.deleteGroup(created.getId(),"Duplicate group");em.flush();em.clear();
        assertTrue(service.getAllGroups(true).stream().noneMatch(group->group.getId().equals(created.getId())));
        assertTrue(bin.list().stream().anyMatch(entry->entry.type().equals("CUSTOMER_GROUP") && entry.id().equals(created.getId()) && entry.code().equals(created.getGroupCode())));
        assertTrue(audit.findAll().stream().anyMatch(entry->"RECORD_DELETE".equals(entry.getAction()) && entry.getDetails().contains("Duplicate group")));
        assertTrue(customers.findById(customer.getId()).orElseThrow().getCustomerGroups().stream().anyMatch(group->group.getId().equals(created.getId())));
        assertThrows(BusinessException.class,()->service.getGroupById(created.getId()));
        bin.restore("CUSTOMER_GROUP",created.getId());em.flush();
        assertTrue(service.getGroupById(created.getId()).getIsActive());
        assertEquals(List.of(customer.getId()),service.getGroupById(created.getId()).getCustomerIds());
        bin.delete("CUSTOMER_GROUP",created.getId(),"No longer required");em.flush();bin.purge("CUSTOMER_GROUP",created.getId());em.flush();
        assertTrue(groups.findById(created.getId()).isPresent(),"Historical group references remain valid");
        assertTrue(bin.list().stream().noneMatch(entry->entry.type().equals("CUSTOMER_GROUP") && entry.id().equals(created.getId())));
    }
    @Test void restoreRejectsConflictingCustomerOwnership(){
        var customer=customer();var firstStaff=staff();var nextStaff=staff();
        var first=service.createGroup(request(List.of(customer.getId()),firstStaff.getId()));
        bin.delete("CUSTOMER_GROUP",first.getId(),"Staff handover");em.flush();
        var next=service.createGroup(request(List.of(customer.getId()),nextStaff.getId()));
        assertTrue(next.getCustomerIds().contains(customer.getId()),"Deleted groups do not block reassignment");
        assertThrows(BusinessException.class,()->bin.restore("CUSTOMER_GROUP",first.getId()));
        assertTrue(groups.findById(first.getId()).orElseThrow().isDeleted());
    }
    @Test @WithMockUser(authorities="CUSTOMER_VIEW") void viewersCannotDeleteOrChangeGroupStatus(){
        var group=groups.save(CustomerGroup.builder().groupCode("GRP-"+key()).groupName("Read only group").isActive(true).build());
        assertThrows(org.springframework.security.access.AccessDeniedException.class,()->service.changeStatus(group.getId(),"INACTIVE","Denied"));
        assertThrows(org.springframework.security.access.AccessDeniedException.class,()->bin.delete("CUSTOMER_GROUP",group.getId(),"Denied"));
    }
    @Test void draftCustomerGroupsPersistAsDraftNotInactiveAndCanActivate(){
        var draftRequest=CreateCustomerGroupRequest.builder().groupCode("GRP-"+key()).groupName("Draft tier").description("Work in progress").isDraft(true).status("DRAFT").isActive(false).build();
        var created=service.createGroup(draftRequest);
        assertEquals("DRAFT",created.getStatus());
        assertEquals(Boolean.TRUE,created.getIsDraft());
        assertEquals(Boolean.FALSE,created.getIsActive());
        em.flush();em.clear();

        var fetched=service.getGroupById(created.getId());
        assertEquals("DRAFT",fetched.getStatus());
        assertEquals(Boolean.TRUE,fetched.getIsDraft());
        assertEquals(Boolean.FALSE,fetched.getIsActive());
        assertTrue(service.getActiveGroups().stream().noneMatch(g->g.getId().equals(created.getId())));

        var updated=service.updateGroup(created.getId(),CreateCustomerGroupRequest.builder().groupCode(fetched.getGroupCode()).groupName("Draft tier").description("Ready").isDraft(false).status("ACTIVE").isActive(true).build());
        assertEquals("ACTIVE",updated.getStatus());
        assertEquals(Boolean.FALSE,updated.getIsDraft());
        assertEquals(Boolean.TRUE,updated.getIsActive());
    }
}
