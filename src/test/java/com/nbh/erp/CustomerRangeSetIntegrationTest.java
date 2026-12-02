package com.nbh.erp;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.customerrange.dto.CustomerRangeSetDto;
import com.nbh.erp.customerrange.dto.SaveCustomerRangeSetRequest;
import com.nbh.erp.customerrange.entity.CustomerRangeConfig;
import com.nbh.erp.customerrange.service.CustomerRangeService;
import com.nbh.erp.recyclebin.RecycleBinService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class CustomerRangeSetIntegrationTest {

    @Autowired
    private CustomerRangeService rangeService;

    @Autowired
    private RecycleBinService recycleBinService;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(
                        "range-admin",
                        "pw",
                        List.of(new SimpleGrantedAuthority("CUSTOMER_TARGET_MANAGE"))
                )
        );
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createdRangeSetsAutoCodeAndStartInactiveAndOnlyOneCanBeActiveAtATime() {
        CustomerRangeSetDto first = rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("Starter Monthly Scheme")
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("50000"))
                                        .description("Starter milestone")
                                        .build(),
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("150000"))
                                        .description("Growth milestone")
                                        .build()
                        ))
                        .build()
        );

        assertFalse(Boolean.TRUE.equals(first.getIsActive()), "New range set must default to inactive");
        assertEquals("INACTIVE", first.getStatus());
        assertEquals("Starter Monthly Scheme", first.getName());
        assertEquals(2, first.getTierCount());
        assertEquals("RANGE_1", first.getTiers().get(0).getRangeCode());
        assertEquals("Range 1", first.getTiers().get(0).getName());
        assertEquals("RANGE_2", first.getTiers().get(1).getRangeCode());
        assertEquals("Range 2", first.getTiers().get(1).getName());

        // Second range set can reuse identical thresholds without DB unique collision
        CustomerRangeSetDto second = rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("Growth Monthly Scheme")
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("50000"))
                                        .description("Alternate Range 1")
                                        .build(),
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("250000"))
                                        .description("Alternate Range 2")
                                        .build(),
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("500000"))
                                        .description("Alternate Range 3")
                                        .build()
                        ))
                        .build()
        );
        assertFalse(Boolean.TRUE.equals(second.getIsActive()));
        assertNotEquals(first.getSetCode(), second.getSetCode());

        // Activating requires a reason; activating first set makes only first set active and records reason
        assertThrows(BusinessException.class,
                () -> rangeService.activateRangeSet(first.getId(), "   "));
        CustomerRangeSetDto activatedFirst = rangeService.activateRangeSet(first.getId(), "Launch starter range scheme");
        assertTrue(Boolean.TRUE.equals(activatedFirst.getIsActive()));
        assertEquals("Launch starter range scheme", activatedFirst.getStatusReason());

        List<CustomerRangeConfig> activeAfterFirst = rangeService.getActiveRanges();
        assertEquals(List.of("RANGE_0", "RANGE_1", "RANGE_2"),
                activeAfterFirst.stream().map(CustomerRangeConfig::getRangeCode).toList());
        assertEquals(0, new BigDecimal("150000.00").compareTo(activeAfterFirst.get(2).getMinSpend()));

        // Activating second set automatically deactivates first set and switches active tiers
        CustomerRangeSetDto activatedSecond = rangeService.activateRangeSet(second.getId(), "Upgrade to growth scheme");
        assertTrue(Boolean.TRUE.equals(activatedSecond.getIsActive()));
        assertEquals("Upgrade to growth scheme", activatedSecond.getStatusReason());
        assertFalse(Boolean.TRUE.equals(rangeService.getRangeSet(first.getId()).getIsActive()));

        List<CustomerRangeConfig> activeAfterSecond = rangeService.getActiveRanges();
        assertEquals(List.of("RANGE_0", "RANGE_1", "RANGE_2", "RANGE_3"),
                activeAfterSecond.stream().map(CustomerRangeConfig::getRangeCode).toList());
        assertEquals(0, new BigDecimal("250000.00").compareTo(activeAfterSecond.get(2).getMinSpend()));
        assertEquals(0, new BigDecimal("500000.00").compareTo(activeAfterSecond.get(3).getMinSpend()));

        // Implicit Range 0 handles spends below Range 1
        assertEquals("RANGE_0",
                rangeService.determineRangeForAmount(activeAfterSecond, new BigDecimal("49999.99")).getRangeCode());
        assertEquals("RANGE_1",
                rangeService.determineRangeForAmount(activeAfterSecond, new BigDecimal("50000.00")).getRangeCode());
    }

    @Test
    void validatesStrictlyIncreasingPositiveThresholdsUpdatesSafelyAndProtectsActiveDelete() {
        assertThrows(BusinessException.class, () -> rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder().name("Empty Tiers").tiers(List.of()).build()
        ));

        assertThrows(BusinessException.class, () -> rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("   ")
                        .tiers(List.of(SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                .minSpend(new BigDecimal("50000")).build()))
                        .build()
        ));

        assertThrows(BusinessException.class, () -> rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("Zero Threshold")
                        .tiers(List.of(SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                .minSpend(BigDecimal.ZERO).description("Invalid zero").build()))
                        .build()
        ));

        assertThrows(BusinessException.class, () -> rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("Duplicate Threshold")
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("100000")).build(),
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("100000")).build()
                        ))
                        .build()
        ));

        CustomerRangeSetDto inactiveSet = rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("Inactive Retail Scheme")
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("50000")).description("One").build(),
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("150000")).description("Two").build()
                        ))
                        .build()
        );
        CustomerRangeSetDto activeSet = rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("Active Wholesale Scheme")
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("75000")).description("Active one").build()
                        ))
                        .build()
        );
        rangeService.activateRangeSet(activeSet.getId(), "Activate wholesale targets");

        // Shifted update (moving old 150000 into tier 1 and adding higher tier 2) succeeds cleanly
        CustomerRangeSetDto updated = rangeService.updateRangeSet(
                inactiveSet.getId(),
                SaveCustomerRangeSetRequest.builder()
                        .name("Updated Inactive Scheme")
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("150000")).description("Moved up").build(),
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("300000")).description("New two").build()
                        ))
                        .build()
        );
        assertEquals(0, new BigDecimal("150000.00").compareTo(updated.getTiers().get(0).getMinSpend()));
        assertEquals("RANGE_1", updated.getTiers().get(0).getRangeCode());

        // Deactivating requires a reason and records it on the range set
        assertThrows(BusinessException.class,
                () -> rangeService.deactivateRangeSet(activeSet.getId(), "   "));
        CustomerRangeSetDto deactivated = rangeService.deactivateRangeSet(activeSet.getId(), "Switching to new seasonal thresholds");
        assertFalse(Boolean.TRUE.equals(deactivated.getIsActive()));
        assertEquals("Switching to new seasonal thresholds", deactivated.getStatusReason());

        // Deleting requires a reason; both active and inactive sets move to recycle bin cleanly
        assertThrows(BusinessException.class,
                () -> recycleBinService.delete("CUSTOMER_RANGE_SET", inactiveSet.getId(), "   "));
        rangeService.activateRangeSet(activeSet.getId(), "Activate wholesale targets");
        recycleBinService.delete("CUSTOMER_RANGE_SET", activeSet.getId(), "Retired active scheme");
        assertTrue(rangeService.getAllRangeSets().stream().noneMatch(s -> s.getId().equals(activeSet.getId())));

        recycleBinService.restore("CUSTOMER_RANGE_SET", activeSet.getId());
        assertTrue(Boolean.TRUE.equals(rangeService.getRangeSet(activeSet.getId()).getIsActive()));

        recycleBinService.delete("CUSTOMER_RANGE_SET", inactiveSet.getId(), "Replaced");
        assertTrue(rangeService.getAllRangeSets().stream().noneMatch(s -> s.getId().equals(inactiveSet.getId())));

        recycleBinService.restore("CUSTOMER_RANGE_SET", inactiveSet.getId());
        CustomerRangeSetDto restored = rangeService.getRangeSet(inactiveSet.getId());
        assertFalse(Boolean.TRUE.equals(restored.getIsActive()));
        assertTrue(Boolean.TRUE.equals(rangeService.getRangeSet(activeSet.getId()).getIsActive()));

        // Draft lifecycle: create partial draft -> cannot activate directly -> finalize to INACTIVE -> cannot revert active/inactive back to draft
        CustomerRangeSetDto nameOnlyDraft = rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("Name Only Draft")
                        .draft(true)
                        .build()
        );
        assertEquals("DRAFT", nameOnlyDraft.getStatus());
        assertEquals("Name Only Draft", nameOnlyDraft.getName());
        assertThrows(BusinessException.class, () -> rangeService.activateRangeSet(nameOnlyDraft.getId(), "Cannot activate draft"));

        CustomerRangeSetDto draftSet = rangeService.createRangeSet(
                SaveCustomerRangeSetRequest.builder()
                        .name("Draft Range Scheme")
                        .draft(true)
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("60000"))
                                        .description("Draft level 1")
                                        .build(),
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(null)
                                        .description("Draft level 2 pending threshold")
                                        .build()
                        ))
                        .build()
        );
        assertTrue(Boolean.TRUE.equals(draftSet.getDraft()));
        assertFalse(Boolean.TRUE.equals(draftSet.getIsActive()));
        assertEquals("DRAFT", draftSet.getStatus());

        assertThrows(BusinessException.class, () -> rangeService.activateRangeSet(draftSet.getId(), "Cannot activate draft"));
        assertThrows(BusinessException.class, () -> rangeService.deactivateRangeSet(draftSet.getId(), "Cannot deactivate draft"));

        // Soft-delete and restore Draft preserves DRAFT status
        recycleBinService.delete("CUSTOMER_RANGE_SET", draftSet.getId(), "Draft set aside");
        recycleBinService.restore("CUSTOMER_RANGE_SET", draftSet.getId());
        CustomerRangeSetDto restoredDraft = rangeService.getRangeSet(draftSet.getId());
        assertTrue(Boolean.TRUE.equals(restoredDraft.getDraft()));
        assertFalse(Boolean.TRUE.equals(restoredDraft.getIsActive()));
        assertEquals("DRAFT", restoredDraft.getStatus());

        // Finalize Draft with complete thresholds -> transitions to INACTIVE (activeSet stays untouched)
        CustomerRangeSetDto finalizedDraft = rangeService.updateRangeSet(
                draftSet.getId(),
                SaveCustomerRangeSetRequest.builder()
                        .name("Finalized Seasonal Tiers")
                        .draft(false)
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("60000"))
                                        .description("Completed level 1")
                                        .build(),
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("180000"))
                                        .description("Completed level 2")
                                        .build()
                        ))
                        .build()
        );
        assertFalse(Boolean.TRUE.equals(finalizedDraft.getDraft()));
        assertFalse(Boolean.TRUE.equals(finalizedDraft.getIsActive()));
        assertEquals("INACTIVE", finalizedDraft.getStatus());
        assertEquals("Finalized Seasonal Tiers", finalizedDraft.getName());

        assertThrows(BusinessException.class, () -> rangeService.updateRangeSet(
                finalizedDraft.getId(),
                SaveCustomerRangeSetRequest.builder()
                        .name("Finalized Seasonal Tiers")
                        .draft(true)
                        .tiers(List.of(
                                SaveCustomerRangeSetRequest.RangeTierInput.builder()
                                        .minSpend(new BigDecimal("60000"))
                                        .build()
                        ))
                        .build()
        ));

        CustomerRangeSetDto activatedFromDraft = rangeService.activateRangeSet(finalizedDraft.getId(), "Promote finalized scheme");
        assertEquals("ACTIVE", activatedFromDraft.getStatus());
        assertEquals("Promote finalized scheme", activatedFromDraft.getStatusReason());
        assertFalse(Boolean.TRUE.equals(rangeService.getRangeSet(activeSet.getId()).getIsActive()));
    }
}
