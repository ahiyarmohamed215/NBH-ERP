package com.nbh.erp.customerrange.service;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.customerrange.dto.CreateCustomerRangeConfigRequest;
import com.nbh.erp.customerrange.dto.CustomerRangeConfigDto;
import com.nbh.erp.customerrange.dto.UpdateCustomerRangeConfigRequest;
import com.nbh.erp.customerrange.entity.CustomerRangeConfig;
import com.nbh.erp.customerrange.repository.CustomerMonthlySummaryRepository;
import com.nbh.erp.customerrange.repository.CustomerRangeAuditLogRepository;
import com.nbh.erp.customerrange.repository.CustomerRangeConfigRepository;
import com.nbh.erp.inventory.repository.StockBalanceRepository;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.recyclebin.RecycleBinService;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.salesreturn.repository.CreditNoteRepository;
import com.nbh.erp.salesreturn.repository.SalesReturnRepository;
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

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CustomerRangeRecycleBinTest {

    @Mock CustomerRangeConfigRepository rangeConfigRepository;
    @Mock CustomerMonthlySummaryRepository summaryRepository;
    @Mock CustomerRangeAuditLogRepository auditLogRepository;
    @Mock CustomerRepository customerRepository;
    @Mock InvoiceRepository invoiceRepository;
    @Mock SalesReturnRepository salesReturnRepository;
    @Mock CreditNoteRepository creditNoteRepository;
    @Mock UserRepository userRepository;
    @Mock EntityManager entityManager;
    @Mock com.nbh.erp.customer.service.CustomerAssignmentPolicy assignmentPolicy;
    @Mock SupplierService supplierService;
    @Mock AuditLogService auditLogService;
    @Mock StockService stockService;
    @Mock StockBalanceRepository stockBalanceRepository;

    private CustomerRangeService rangeService;
    private RecycleBinService recycleBinService;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(
                        "target-mgr",
                        "pw",
                        List.of(new SimpleGrantedAuthority("CUSTOMER_TARGET_MANAGE"))
                )
        );
        rangeService = new CustomerRangeService(
                rangeConfigRepository,
                summaryRepository,
                auditLogRepository,
                customerRepository,
                invoiceRepository,
                salesReturnRepository,
                creditNoteRepository,
                userRepository
        );
        recycleBinService = new RecycleBinService(
                entityManager,
                assignmentPolicy,
                customerRepository,
                supplierService,
                auditLogService,
                stockService,
                stockBalanceRepository
        );
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void recycleBinDeletesRestoresAndExcludesBaselineRange0() {
        CustomerRangeConfig baseline = CustomerRangeConfig.builder()
                .id(1L)
                .rangeCode("RANGE_0")
                .name("Range 0")
                .minSpend(BigDecimal.ZERO)
                .displayOrder(0)
                .isActive(true)
                .build();
        when(entityManager.find(CustomerRangeConfig.class, 1L, LockModeType.PESSIMISTIC_WRITE)).thenReturn(baseline);
        assertThrows(BusinessException.class, () -> recycleBinService.delete("CUSTOMER_RANGE", 1L, "Cannot remove base"));

        CustomerRangeConfig tier = CustomerRangeConfig.builder()
                .id(2L)
                .rangeCode("RANGE_1")
                .name("Bronze")
                .minSpend(BigDecimal.valueOf(50000))
                .displayOrder(1)
                .isActive(true)
                .build();
        when(entityManager.find(CustomerRangeConfig.class, 2L, LockModeType.PESSIMISTIC_WRITE)).thenReturn(tier);

        assertThrows(BusinessException.class, () -> recycleBinService.delete("CUSTOMER_RANGE", 2L, "   "));

        recycleBinService.delete("CUSTOMER_RANGE", 2L, "Replaced with new tiers");
        assertTrue(tier.isDeleted());
        assertEquals(Boolean.FALSE, tier.getIsActive());
        assertEquals("Replaced with new tiers", tier.getStatusReason());

        when(rangeConfigRepository.findAllByOrderByDisplayOrderAscMinSpendAsc()).thenReturn(List.of(baseline, tier));
        when(summaryRepository.countByYearMonthAndCurrentRangeId(anyString(), any())).thenReturn(0L);
        List<CustomerRangeConfigDto> visible = rangeService.getAllRanges();
        assertEquals(List.of(1L), visible.stream().map(CustomerRangeConfigDto::getId).toList());

        recycleBinService.restore("CUSTOMER_RANGE", 2L);
        assertFalse(tier.isDeleted());
        assertEquals(Boolean.TRUE, tier.getIsActive());
        assertNull(tier.getStatusReason());
    }

    @Test
    void draftRangeTierWorkflowAndRecycleBinPreserveDraftStatus() {
        CustomerRangeConfig baseline = CustomerRangeConfig.builder()
                .id(1L)
                .rangeCode("RANGE_0")
                .name("Range 0")
                .minSpend(BigDecimal.ZERO)
                .displayOrder(0)
                .isActive(true)
                .draft(false)
                .build();
        CustomerRangeConfig leakedDraft = CustomerRangeConfig.builder()
                .id(11L)
                .rangeCode("RANGE_DRAFT_LEAK")
                .name("Leaked")
                .minSpend(BigDecimal.valueOf(9000))
                .displayOrder(5)
                .isActive(true)
                .draft(true)
                .build();

        when(rangeConfigRepository.count()).thenReturn(1L);
        when(rangeConfigRepository.save(any(CustomerRangeConfig.class))).thenAnswer(invocation -> {
            CustomerRangeConfig entity = invocation.getArgument(0);
            if (entity.getId() == null) {
                entity.setId(10L);
            }
            return entity;
        });

        CustomerRangeConfigDto createdDraft = rangeService.createRange(
                CreateCustomerRangeConfigRequest.builder()
                        .name("Platinum Draft")
                        .description("Draft notes")
                        .draft(true)
                        .build()
        );
        assertEquals(Boolean.TRUE, createdDraft.getDraft());
        assertEquals("RANGE_DRAFT_1", createdDraft.getRangeCode());
        assertNull(createdDraft.getMinSpend());

        CustomerRangeConfig storedEntity = CustomerRangeConfig.builder()
                .id(10L)
                .rangeCode(createdDraft.getRangeCode())
                .name("Platinum Draft")
                .minSpend(null)
                .displayOrder(1)
                .isActive(false)
                .draft(true)
                .description("Draft notes")
                .build();

        when(rangeConfigRepository.findByIsActiveTrueOrderByMinSpendAsc()).thenReturn(List.of(baseline, leakedDraft));
        List<CustomerRangeConfig> activeRanges = rangeService.getActiveRanges();
        assertEquals(List.of(1L), activeRanges.stream().map(CustomerRangeConfig::getId).toList());

        when(rangeConfigRepository.findById(10L)).thenReturn(java.util.Optional.of(storedEntity));
        CustomerRangeConfigDto updatedDraft = rangeService.updateRange(
                10L,
                UpdateCustomerRangeConfigRequest.builder()
                        .rangeCode("RANGE_3")
                        .name("Platinum Draft Updated")
                        .draft(true)
                        .build()
        );
        assertEquals(Boolean.TRUE, updatedDraft.getDraft());
        assertEquals("RANGE_3", updatedDraft.getRangeCode());

        when(entityManager.find(CustomerRangeConfig.class, 10L, LockModeType.PESSIMISTIC_WRITE)).thenReturn(storedEntity);
        recycleBinService.delete("CUSTOMER_RANGE", 10L, "Holding draft");
        assertTrue(storedEntity.isDeleted());
        assertEquals(Boolean.TRUE, storedEntity.getDraft());
        assertEquals(Boolean.FALSE, storedEntity.getIsActive());

        recycleBinService.restore("CUSTOMER_RANGE", 10L);
        assertFalse(storedEntity.isDeleted());
        assertEquals(Boolean.TRUE, storedEntity.getDraft());
        assertEquals(Boolean.FALSE, storedEntity.getIsActive());

        CustomerRangeConfigDto activated = rangeService.updateRange(
                10L,
                UpdateCustomerRangeConfigRequest.builder()
                        .rangeCode("RANGE_3")
                        .name("Platinum")
                        .minSpend(BigDecimal.valueOf(500000))
                        .draft(false)
                        .build()
        );
        assertEquals(Boolean.FALSE, activated.getDraft());
        assertEquals(Boolean.TRUE, storedEntity.getIsActive());
        assertEquals(0, new BigDecimal("500000.00").compareTo(activated.getMinSpend()));
    }

    @Test
    void rangeCreationRequiresThresholdHigherThanPreviousRange() {
        CustomerRangeConfig range0 = CustomerRangeConfig.builder()
                .id(1L)
                .rangeCode("RANGE_0")
                .name("Range 0")
                .minSpend(BigDecimal.ZERO)
                .displayOrder(0)
                .isActive(true)
                .draft(false)
                .build();
        CustomerRangeConfig range1 = CustomerRangeConfig.builder()
                .id(2L)
                .rangeCode("RANGE_1")
                .name("Range 1")
                .minSpend(new BigDecimal("100000.00"))
                .displayOrder(1)
                .isActive(true)
                .draft(false)
                .build();
        when(rangeConfigRepository.findAllByOrderByDisplayOrderAscMinSpendAsc()).thenReturn(List.of(range0, range1));

        BusinessException equalErr = assertThrows(BusinessException.class, () -> rangeService.createRange(
                CreateCustomerRangeConfigRequest.builder()
                        .rangeCode("RANGE_2")
                        .name("Range 2")
                        .minSpend(new BigDecimal("100000"))
                        .build()
        ));
        assertTrue(equalErr.getMessage().contains("higher than Range 1"));

        BusinessException lowerErr = assertThrows(BusinessException.class, () -> rangeService.createRange(
                CreateCustomerRangeConfigRequest.builder()
                        .rangeCode("RANGE_2")
                        .name("Range 2")
                        .minSpend(new BigDecimal("99999"))
                        .build()
        ));
        assertTrue(lowerErr.getMessage().contains("higher than Range 1"));

        when(rangeConfigRepository.count()).thenReturn(2L);
        when(rangeConfigRepository.save(any(CustomerRangeConfig.class))).thenAnswer(inv -> inv.getArgument(0));
        CustomerRangeConfigDto created = rangeService.createRange(
                CreateCustomerRangeConfigRequest.builder()
                        .rangeCode("RANGE_2")
                        .name("Range 2")
                        .minSpend(new BigDecimal("100001"))
                        .build()
        );
        assertEquals(0, new BigDecimal("100001.00").compareTo(created.getMinSpend()));
    }
}
