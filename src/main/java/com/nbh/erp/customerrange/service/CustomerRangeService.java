package com.nbh.erp.customerrange.service;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.customer.entity.Customer;
import com.nbh.erp.customer.repository.CustomerRepository;
import com.nbh.erp.customerrange.dto.*;
import com.nbh.erp.customerrange.entity.CustomerMonthlySummary;
import com.nbh.erp.customerrange.entity.CustomerRangeAuditLog;
import com.nbh.erp.customerrange.entity.CustomerRangeConfig;
import com.nbh.erp.customerrange.entity.CustomerRangeSet;
import com.nbh.erp.customerrange.repository.CustomerMonthlySummaryRepository;
import com.nbh.erp.customerrange.repository.CustomerRangeAuditLogRepository;
import com.nbh.erp.customerrange.repository.CustomerRangeConfigRepository;
import com.nbh.erp.customerrange.repository.CustomerRangeSetRepository;
import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.salesreturn.entity.SalesReturn;
import com.nbh.erp.salesreturn.repository.SalesReturnRepository;
import com.nbh.erp.salesreturn.repository.CreditNoteRepository;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.sequence.service.DocumentSequenceService;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Slf4j
public class CustomerRangeService {

    public static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Colombo");

    private final CustomerRangeConfigRepository rangeConfigRepository;
    private final CustomerRangeSetRepository rangeSetRepository;
    private final CustomerMonthlySummaryRepository summaryRepository;
    private final CustomerRangeAuditLogRepository auditLogRepository;
    private final CustomerRepository customerRepository;
    private final InvoiceRepository invoiceRepository;
    private final SalesReturnRepository salesReturnRepository;
    private final CreditNoteRepository creditNoteRepository;
    private final UserRepository userRepository;
    private final DocumentSequenceService documentSequenceService;

    @Autowired
    public CustomerRangeService(
            CustomerRangeConfigRepository rangeConfigRepository,
            CustomerRangeSetRepository rangeSetRepository,
            CustomerMonthlySummaryRepository summaryRepository,
            CustomerRangeAuditLogRepository auditLogRepository,
            CustomerRepository customerRepository,
            InvoiceRepository invoiceRepository,
            SalesReturnRepository salesReturnRepository,
            CreditNoteRepository creditNoteRepository,
            UserRepository userRepository,
            DocumentSequenceService documentSequenceService) {
        this.rangeConfigRepository = rangeConfigRepository;
        this.rangeSetRepository = rangeSetRepository;
        this.summaryRepository = summaryRepository;
        this.auditLogRepository = auditLogRepository;
        this.customerRepository = customerRepository;
        this.invoiceRepository = invoiceRepository;
        this.salesReturnRepository = salesReturnRepository;
        this.creditNoteRepository = creditNoteRepository;
        this.userRepository = userRepository;
        this.documentSequenceService = documentSequenceService;
    }

    public CustomerRangeService(
            CustomerRangeConfigRepository rangeConfigRepository,
            CustomerMonthlySummaryRepository summaryRepository,
            CustomerRangeAuditLogRepository auditLogRepository,
            CustomerRepository customerRepository,
            InvoiceRepository invoiceRepository,
            SalesReturnRepository salesReturnRepository,
            CreditNoteRepository creditNoteRepository,
            UserRepository userRepository) {
        this(rangeConfigRepository, null, summaryRepository, auditLogRepository, customerRepository,
                invoiceRepository, salesReturnRepository, creditNoteRepository, userRepository, null);
    }

    // =========================================================================
    // 1. Range Configuration CRUD & Audit Log
    // =========================================================================

    @Transactional(readOnly = true)
    public List<CustomerRangeConfigDto> getAllRanges() {
        String currentMonth = getCurrentYearMonth();
        List<CustomerRangeConfig> configs = rangeConfigRepository.findAllByOrderByDisplayOrderAscMinSpendAsc()
                .stream()
                .filter(c -> !c.isDeleted() && !Boolean.TRUE.equals(c.getDraft()) && Boolean.TRUE.equals(c.getIsActive()))
                .toList();

        return configs.stream().map(c -> {
            long count = summaryRepository.countByYearMonthAndCurrentRangeId(currentMonth, c.getId());
            return CustomerRangeConfigDto.from(c, count);
        }).toList();
    }

    @Transactional(readOnly = true)
    public List<CustomerRangeSetDto> getAllRangeSets() {
        if (rangeSetRepository == null) return List.of();
        String currentMonth = getCurrentYearMonth();
        return rangeSetRepository.findAllByDeletedAtIsNullOrderByIsActiveDescCreatedAtDesc()
                .stream()
                .map(set -> mapRangeSetDto(set, currentMonth))
                .toList();
    }

    @Transactional(readOnly = true)
    public CustomerRangeSetDto getRangeSet(Long id) {
        CustomerRangeSet set = findRangeSetOrThrow(id);
        set.requireNotDeleted();
        return mapRangeSetDto(set, getCurrentYearMonth());
    }

    @Transactional
    public CustomerRangeSetDto createRangeSet(SaveCustomerRangeSetRequest request) {
        boolean draft = request != null && request.isDraftRequested();
        String setName = validateRangeSetName(request, draft);
        List<ValidatedTierInput> tiers = validateRangeSetTiers(request, draft);
        ensureBaselineRange0();

        String setCode = generateSetCode();
        CustomerRangeSet set = rangeSetRepository.save(CustomerRangeSet.builder()
                .setCode(setCode)
                .name(setName)
                .isActive(false)
                .draft(draft)
                .build());

        List<CustomerRangeConfig> savedTiers = new ArrayList<>();
        for (int i = 0; i < tiers.size(); i++) {
            int tierNumber = i + 1;
            ValidatedTierInput tier = tiers.get(i);
            savedTiers.add(rangeConfigRepository.save(CustomerRangeConfig.builder()
                    .rangeSet(set)
                    .rangeCode("RANGE_" + tierNumber)
                    .name("Range " + tierNumber)
                    .minSpend(tier.minSpend())
                    .displayOrder(tierNumber)
                    .isActive(false)
                    .draft(draft)
                    .description(tier.description())
                    .build()));
        }

        recordAuditLog(draft ? "CREATE_RANGE_SET_DRAFT" : "CREATE_RANGE_SET", set.getId(),
                String.format("%s range set '%s' with %d tiers (%s)",
                        draft ? "Saved draft" : "Created",
                        setCode,
                        savedTiers.size(),
                        draft ? "Draft" : "Inactive"));
        log.info("{} customer range set {} with {} tiers (draft={})",
                draft ? "Saved draft" : "Created", setCode, savedTiers.size(), draft);
        return mapRangeSetDto(set, savedTiers, getCurrentYearMonth());
    }

    @Transactional
    public CustomerRangeSetDto updateRangeSet(Long id, SaveCustomerRangeSetRequest request) {
        CustomerRangeSet set = findRangeSetOrThrow(id);
        set.requireNotDeleted();
        boolean currentlyDraft = Boolean.TRUE.equals(set.getDraft());
        boolean draftRequested = request != null && request.isDraftRequested();
        if (!currentlyDraft && draftRequested) {
            throw new BusinessException("An existing range cannot be changed to a draft");
        }
        boolean nextDraft = currentlyDraft && draftRequested;
        String nextName = validateRangeSetName(request, nextDraft);
        List<ValidatedTierInput> nextTiers = validateRangeSetTiers(request, nextDraft);
        ensureBaselineRange0();

        List<CustomerRangeConfig> existingTiers = rangeConfigRepository
                .findByRangeSetIdAndDeletedAtIsNullOrderByDisplayOrderAscMinSpendAsc(id);

        if (nextTiers.size() < existingTiers.size()) {
            for (int i = nextTiers.size(); i < existingTiers.size(); i++) {
                CustomerRangeConfig removed = existingTiers.get(i);
                if (summaryRepository.countSummaryReferencesForRange(removed.getId()) > 0) {
                    throw new BusinessException(String.format(
                            "Cannot remove %s (%s) because customer monthly history references it. Create a new Range instead.",
                            removed.getName() != null ? removed.getName() : removed.getRangeCode(),
                            removed.getRangeCode()));
                }
            }
        }

        // Clear unique composite keys temporarily before rewriting thresholds and auto-codes in order
        for (CustomerRangeConfig existing : existingTiers) {
            existing.setRangeCode("TMP_" + existing.getId());
            existing.setMinSpend(null);
            rangeConfigRepository.save(existing);
        }
        rangeConfigRepository.flush();

        boolean activeFlag = !nextDraft && Boolean.TRUE.equals(set.getIsActive());
        set.setName(nextName);
        set.setDraft(nextDraft);
        set.setIsActive(activeFlag);
        rangeSetRepository.save(set);

        List<CustomerRangeConfig> updatedTiers = new ArrayList<>();
        for (int i = 0; i < nextTiers.size(); i++) {
            int tierNumber = i + 1;
            ValidatedTierInput input = nextTiers.get(i);
            CustomerRangeConfig entity = i < existingTiers.size()
                    ? existingTiers.get(i)
                    : CustomerRangeConfig.builder().rangeSet(set).build();
            entity.setRangeSet(set);
            entity.setRangeCode("RANGE_" + tierNumber);
            entity.setName("Range " + tierNumber);
            entity.setMinSpend(input.minSpend());
            entity.setDisplayOrder(tierNumber);
            entity.setIsActive(activeFlag);
            entity.setDraft(nextDraft);
            entity.setDescription(input.description());
            updatedTiers.add(rangeConfigRepository.save(entity));
        }

        if (nextTiers.size() < existingTiers.size()) {
            List<CustomerRangeConfig> toDelete = existingTiers.subList(nextTiers.size(), existingTiers.size());
            rangeConfigRepository.deleteAll(toDelete);
        }
        rangeConfigRepository.flush();
        rangeSetRepository.flush();

        if (activeFlag) {
            synchronizeMonth(getCurrentYearMonth());
        }

        recordAuditLog(nextDraft ? "UPDATE_RANGE_SET_DRAFT" : "UPDATE_RANGE_SET", set.getId(),
                String.format("Updated %s range set '%s' (%d tiers)",
                        nextDraft ? "draft" : (currentlyDraft ? "finalized" : "existing"),
                        set.getSetCode(),
                        updatedTiers.size()));
        return mapRangeSetDto(set, updatedTiers, getCurrentYearMonth());
    }

    @Transactional
    public CustomerRangeSetDto activateRangeSet(Long id, String reason) {
        String requiredReason = com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
        CustomerRangeSet target = findRangeSetOrThrow(id);
        target.requireNotDeleted();
        if (Boolean.TRUE.equals(target.getDraft())) {
            throw new BusinessException("Continue and save the draft range in Edit before activating");
        }

        List<CustomerRangeConfig> targetTiers = rangeConfigRepository
                .findByRangeSetIdAndDeletedAtIsNullOrderByDisplayOrderAscMinSpendAsc(id);
        if (targetTiers.isEmpty()) {
            throw new BusinessException("Add at least one range tier before activating");
        }

        ensureBaselineRange0();

        List<CustomerRangeSet> allSets = rangeSetRepository.findAllActiveOrInactiveForUpdate();
        for (CustomerRangeSet s : allSets) {
            boolean willBeActive = Objects.equals(s.getId(), id);
            if (!willBeActive && Boolean.TRUE.equals(s.getIsActive())) {
                s.setStatusReason("Replaced when " + target.getSetCode() + " was activated");
            }
            s.setIsActive(willBeActive);
            rangeSetRepository.save(s);
        }

        List<CustomerRangeConfig> allConfigs = rangeConfigRepository.findAllByOrderByDisplayOrderAscMinSpendAsc();
        for (CustomerRangeConfig config : allConfigs) {
            if (config.isDeleted()) continue;
            if ("RANGE_0".equalsIgnoreCase(config.getRangeCode())) {
                config.setIsActive(true);
                config.setDraft(false);
            } else if (config.getRangeSet() != null && Objects.equals(config.getRangeSet().getId(), id)) {
                config.setIsActive(true);
                config.setDraft(false);
            } else {
                config.setIsActive(false);
            }
            rangeConfigRepository.save(config);
        }

        target.setDraft(false);
        target.setStatusReason(requiredReason);
        rangeSetRepository.save(target);
        rangeConfigRepository.flush();
        rangeSetRepository.flush();

        String currentMonth = getCurrentYearMonth();
        synchronizeMonth(currentMonth);

        recordAuditLog("ACTIVATE_RANGE_SET", target.getId(),
                String.format("Activated range set '%s'; all other range sets marked inactive. Reason: %s", target.getSetCode(), requiredReason));
        return mapRangeSetDto(target, targetTiers, currentMonth);
    }

    @Transactional
    public CustomerRangeSetDto deactivateRangeSet(Long id, String reason) {
        String requiredReason = com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
        CustomerRangeSet target = findRangeSetOrThrow(id);
        target.requireNotDeleted();
        if (Boolean.TRUE.equals(target.getDraft())) {
            throw new BusinessException("Continue and save the draft range in Edit before changing status");
        }
        ensureBaselineRange0();

        target.setIsActive(false);
        target.setStatusReason(requiredReason);
        rangeSetRepository.save(target);

        List<CustomerRangeConfig> targetTiers = rangeConfigRepository
                .findByRangeSetIdAndDeletedAtIsNullOrderByDisplayOrderAscMinSpendAsc(id);
        for (CustomerRangeConfig tier : targetTiers) {
            tier.setIsActive(false);
            rangeConfigRepository.save(tier);
        }
        rangeConfigRepository.flush();
        rangeSetRepository.flush();

        String currentMonth = getCurrentYearMonth();
        synchronizeMonth(currentMonth);

        recordAuditLog("DEACTIVATE_RANGE_SET", target.getId(),
                String.format("Deactivated range set '%s'. Reason: %s", target.getSetCode(), requiredReason));
        return mapRangeSetDto(target, targetTiers, currentMonth);
    }

    private CustomerRangeSet findRangeSetOrThrow(Long id) {
        if (rangeSetRepository == null) {
            throw new ResourceNotFoundException("CustomerRangeSet", "id", id);
        }
        return rangeSetRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("CustomerRangeSet", "id", id));
    }

    private CustomerRangeSetDto mapRangeSetDto(CustomerRangeSet set, String yearMonth) {
        List<CustomerRangeConfig> tiers = rangeConfigRepository
                .findByRangeSetIdAndDeletedAtIsNullOrderByDisplayOrderAscMinSpendAsc(set.getId());
        return mapRangeSetDto(set, tiers, yearMonth);
    }

    private CustomerRangeSetDto mapRangeSetDto(CustomerRangeSet set, List<CustomerRangeConfig> tiers, String yearMonth) {
        boolean isActive = !Boolean.TRUE.equals(set.getDraft()) && Boolean.TRUE.equals(set.getIsActive());
        long totalCustomers = 0L;
        List<CustomerRangeConfigDto> tierDtos = new ArrayList<>();
        for (CustomerRangeConfig tier : tiers) {
            long count = isActive
                    ? summaryRepository.countByYearMonthAndCurrentRangeId(yearMonth, tier.getId())
                    : 0L;
            totalCustomers += count;
            tierDtos.add(CustomerRangeConfigDto.from(tier, count));
        }
        return CustomerRangeSetDto.from(set, tierDtos, totalCustomers);
    }

    private record ValidatedTierInput(BigDecimal minSpend, String description) {}

    private String validateRangeSetName(SaveCustomerRangeSetRequest request, boolean draft) {
        String trimmedName = request != null && request.getName() != null ? request.getName().trim() : "";
        if (trimmedName.length() > 120) {
            throw new BusinessException("Range name must be 120 characters or fewer");
        }
        boolean hasTiers = request != null && request.getTiers() != null && !request.getTiers().isEmpty();
        if (draft) {
            if (trimmedName.isEmpty() && !hasTiers) {
                throw new BusinessException("Enter a range name or add at least one range level before saving a draft");
            }
            return trimmedName.isEmpty() ? null : trimmedName;
        }
        if (trimmedName.length() < 2) {
            throw new BusinessException("Range name must be at least 2 characters");
        }
        return trimmedName;
    }

    private List<ValidatedTierInput> validateRangeSetTiers(SaveCustomerRangeSetRequest request, boolean draft) {
        if (request == null || request.getTiers() == null || request.getTiers().isEmpty()) {
            if (draft) {
                return List.of();
            }
            throw new BusinessException("Add at least one range tier before saving");
        }
        List<ValidatedTierInput> result = new ArrayList<>();
        BigDecimal previousThreshold = BigDecimal.ZERO;
        int previousThresholdTierNumber = 0;
        for (int i = 0; i < request.getTiers().size(); i++) {
            int tierNumber = i + 1;
            SaveCustomerRangeSetRequest.RangeTierInput row = request.getTiers().get(i);
            BigDecimal rawSpend = row != null ? row.getMinSpend() : null;
            BigDecimal scaled = null;
            if (rawSpend == null) {
                if (!draft) {
                    throw new BusinessException("Range " + tierNumber + " threshold must be greater than LKR 0.00");
                }
            } else {
                if (rawSpend.compareTo(BigDecimal.ZERO) <= 0) {
                    throw new BusinessException("Range " + tierNumber + " threshold must be greater than LKR 0.00");
                }
                scaled = rawSpend.setScale(2, RoundingMode.HALF_UP);
                if (previousThresholdTierNumber > 0 && scaled.compareTo(previousThreshold) <= 0) {
                    throw new BusinessException(String.format(
                            "Range %d threshold must be higher than Range %d (Rs. %s)",
                            tierNumber,
                            previousThresholdTierNumber,
                            previousThreshold.setScale(2, RoundingMode.HALF_UP)));
                }
                previousThreshold = scaled;
                previousThresholdTierNumber = tierNumber;
            }
            String desc = row != null && row.getDescription() != null && !row.getDescription().isBlank()
                    ? row.getDescription().trim()
                    : null;
            if (desc != null && desc.length() > 255) {
                throw new BusinessException("Range " + tierNumber + " description must be 255 characters or fewer");
            }
            result.add(new ValidatedTierInput(scaled, desc));
        }
        return result;
    }

    private String generateSetCode() {
        if (documentSequenceService != null) {
            String candidate = documentSequenceService.generateRangeSetNumber();
            while (rangeSetRepository.existsBySetCode(candidate)) {
                candidate = documentSequenceService.generateRangeSetNumber();
            }
            return candidate;
        }
        int seq = 1;
        String candidate;
        do {
            candidate = String.format("RNG-%d-%06d", LocalDate.now(BUSINESS_ZONE).getYear(), seq++);
        } while (rangeSetRepository.existsBySetCode(candidate));
        return candidate;
    }

    private CustomerRangeConfig ensureBaselineRange0() {
        Optional<CustomerRangeConfig> existing = rangeConfigRepository.findFirstByRangeCodeAndRangeSetIsNullOrderByIdAsc("RANGE_0");
        if (existing.isEmpty()) {
            existing = rangeConfigRepository.findByRangeCode("RANGE_0");
        }
        if (existing.isPresent()) {
            CustomerRangeConfig base = existing.get();
            boolean changed = false;
            if (base.isDeleted()) {
                base.setDeletedAt(null);
                changed = true;
            }
            if (!Boolean.TRUE.equals(base.getIsActive())) {
                base.setIsActive(true);
                changed = true;
            }
            if (Boolean.TRUE.equals(base.getDraft())) {
                base.setDraft(false);
                changed = true;
            }
            return changed ? rangeConfigRepository.save(base) : base;
        }
        return rangeConfigRepository.save(CustomerRangeConfig.builder()
                .rangeCode("RANGE_0")
                .name("Range 0")
                .minSpend(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .displayOrder(0)
                .isActive(true)
                .draft(false)
                .description("Default starting tier")
                .build());
    }

    @Transactional(readOnly = true)
    public List<CustomerRangeConfig> getActiveRanges() {
        List<CustomerRangeConfig> list = rangeConfigRepository.findByIsActiveTrueOrderByMinSpendAsc()
                .stream().filter(c -> !c.isDeleted() && !Boolean.TRUE.equals(c.getDraft())).toList();
        if (list.isEmpty()) {
            ensureDefaultRanges();
            return rangeConfigRepository.findByIsActiveTrueOrderByMinSpendAsc()
                    .stream().filter(c -> !c.isDeleted() && !Boolean.TRUE.equals(c.getDraft())).toList();
        }
        return list;
    }

    @Transactional
    public CustomerRangeConfigDto createRange(CreateCustomerRangeConfigRequest request) {
        boolean draft = request.isDraftRequested();
        String trimmedName = request.getName() != null ? request.getName().trim() : "";
        String trimmedCode = request.getRangeCode() != null ? request.getRangeCode().trim().toUpperCase() : "";
        String trimmedDescription = request.getDescription() != null ? request.getDescription().trim() : "";

        if (draft && trimmedName.isEmpty() && trimmedCode.isEmpty() && request.getMinSpend() == null && trimmedDescription.isEmpty()) {
            throw new BusinessException("Enter at least one range tier detail to save a draft");
        }
        if (!draft && trimmedName.isEmpty()) {
            throw new BusinessException("Range name is required");
        }
        if (request.getMinSpend() == null) {
            if (!draft) {
                throw new BusinessException("Monthly purchase threshold is required");
            }
        } else {
            if (request.getMinSpend().compareTo(BigDecimal.ZERO) < 0) {
                throw new BusinessException("Monthly purchase threshold must be non-negative");
            }
            if (rangeConfigRepository.existsByMinSpend(request.getMinSpend())) {
                throw new BusinessException("A range with monthly threshold Rs. " + request.getMinSpend() + " already exists");
            }
            if (!draft) {
                validateThresholdOrder(null, request.getDisplayOrder(), request.getMinSpend());
            }
        }

        String rangeCode = trimmedCode;
        if (rangeCode.isEmpty()) {
            long seq = rangeConfigRepository.count();
            String prefix = draft ? "RANGE_DRAFT_" : "RANGE_";
            do {
                rangeCode = prefix + seq;
                seq++;
            } while (rangeConfigRepository.existsByRangeCode(rangeCode));
        } else if (rangeConfigRepository.existsByRangeCode(rangeCode)) {
            throw new BusinessException("Range code '" + rangeCode + "' already exists");
        }

        int displayOrder = request.getDisplayOrder() != null ? request.getDisplayOrder() : (int) rangeConfigRepository.count();

        CustomerRangeConfig entity = CustomerRangeConfig.builder()
                .rangeCode(rangeCode)
                .name(trimmedName.isEmpty() ? null : trimmedName)
                .minSpend(request.getMinSpend() != null ? request.getMinSpend().setScale(2, RoundingMode.HALF_UP) : null)
                .displayOrder(displayOrder)
                .isActive(!draft)
                .draft(draft)
                .description(request.getDescription())
                .build();

        CustomerRangeConfig saved = rangeConfigRepository.save(entity);

        recordAuditLog(draft ? "CREATE_RANGE_DRAFT" : "CREATE_RANGE", saved.getId(),
                String.format("%s range '%s' (%s) with monthly threshold %s",
                        draft ? "Saved draft" : "Created",
                        saved.getName() != null ? saved.getName() : "—",
                        saved.getRangeCode(),
                        saved.getMinSpend() != null ? "Rs. " + saved.getMinSpend() : "—"));

        log.info("Customer range created: {} ({}) threshold {} draft={}", saved.getName(), saved.getRangeCode(), saved.getMinSpend(), draft);
        return CustomerRangeConfigDto.from(saved, 0);
    }

    @Transactional
    public CustomerRangeConfigDto updateRange(Long id, UpdateCustomerRangeConfigRequest request) {
        CustomerRangeConfig config = rangeConfigRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("CustomerRangeConfig", "id", id));
        config.requireNotDeleted();

        boolean currentlyDraft = Boolean.TRUE.equals(config.getDraft());
        boolean draftRequested = request.isDraftRequested();
        if (!currentlyDraft && draftRequested) {
            throw new BusinessException("An existing range tier cannot be changed to a draft");
        }
        boolean keepDraft = currentlyDraft && draftRequested;

        String trimmedName = request.getName() != null ? request.getName().trim() : "";
        String trimmedCode = request.getRangeCode() != null ? request.getRangeCode().trim().toUpperCase() : "";
        String trimmedDescription = request.getDescription() != null ? request.getDescription().trim() : "";

        if (keepDraft && trimmedName.isEmpty() && trimmedCode.isEmpty() && request.getMinSpend() == null && trimmedDescription.isEmpty()) {
            throw new BusinessException("Enter at least one range tier detail to save a draft");
        }
        if (!keepDraft && trimmedName.isEmpty()) {
            throw new BusinessException("Range name is required");
        }

        if ("RANGE_0".equalsIgnoreCase(config.getRangeCode()) || Integer.valueOf(0).equals(config.getDisplayOrder())) {
            if (request.getMinSpend() == null || request.getMinSpend().compareTo(BigDecimal.ZERO) != 0) {
                throw new BusinessException("Baseline Range 0 must always start at Rs. 0.00");
            }
        }

        if (request.getMinSpend() == null) {
            if (!keepDraft) {
                throw new BusinessException("Monthly purchase threshold is required");
            }
        } else {
            if (request.getMinSpend().compareTo(BigDecimal.ZERO) < 0) {
                throw new BusinessException("Monthly purchase threshold must be non-negative");
            }
            if (rangeConfigRepository.existsByMinSpendAndIdNot(request.getMinSpend(), id)) {
                throw new BusinessException("Another range with monthly threshold Rs. " + request.getMinSpend() + " already exists");
            }
            if (!keepDraft) {
                validateThresholdOrder(
                        id,
                        request.getDisplayOrder() != null ? request.getDisplayOrder() : config.getDisplayOrder(),
                        request.getMinSpend()
                );
            }
        }

        if (currentlyDraft && !trimmedCode.isEmpty() && !trimmedCode.equals(config.getRangeCode())) {
            if (rangeConfigRepository.existsByRangeCodeAndIdNot(trimmedCode, id)) {
                throw new BusinessException("Range code '" + trimmedCode + "' already exists");
            }
            config.setRangeCode(trimmedCode);
        }

        String oldDetails = String.format("Name: %s, Threshold: %s, Draft: %s",
                config.getName(), config.getMinSpend(), config.getDraft());

        config.setName(trimmedName.isEmpty() ? null : trimmedName);
        config.setMinSpend(request.getMinSpend() != null ? request.getMinSpend().setScale(2, RoundingMode.HALF_UP) : null);
        if (request.getDisplayOrder() != null) config.setDisplayOrder(request.getDisplayOrder());
        if (keepDraft) {
            config.setDraft(true);
            config.setIsActive(false);
        } else {
            config.setDraft(false);
            config.setIsActive(true);
        }
        if (request.getDescription() != null) config.setDescription(request.getDescription());

        CustomerRangeConfig saved = rangeConfigRepository.save(config);

        recordAuditLog("UPDATE_RANGE", saved.getId(),
                String.format("Updated range '%s'. Was [%s], now [Name: %s, Threshold: %s, Draft: %s]",
                        saved.getName(), oldDetails, saved.getName(), saved.getMinSpend(), saved.getDraft()));

        long customerCount = summaryRepository.countByYearMonthAndCurrentRangeId(getCurrentYearMonth(), saved.getId());
        return CustomerRangeConfigDto.from(saved, customerCount);
    }

    private void validateThresholdOrder(Long editingId, Integer displayOrder, BigDecimal minSpend) {
        List<CustomerRangeConfig> existing = rangeConfigRepository.findAllByOrderByDisplayOrderAscMinSpendAsc()
                .stream()
                .filter(r -> !r.isDeleted() && !Boolean.TRUE.equals(r.getDraft()) && r.getMinSpend() != null)
                .toList();

        if (editingId == null) {
            existing.stream()
                    .max(Comparator.comparing(CustomerRangeConfig::getMinSpend))
                    .ifPresent(prev -> {
                        if (minSpend.compareTo(prev.getMinSpend()) <= 0) {
                            String prevName = prev.getName() != null && !prev.getName().isBlank() ? prev.getName() : prev.getRangeCode();
                            throw new BusinessException(String.format(
                                    "Monthly threshold must be higher than %s (Rs. %s)",
                                    prevName,
                                    prev.getMinSpend().setScale(2, RoundingMode.HALF_UP)
                            ));
                        }
                    });
            return;
        }

        int currentIdx = -1;
        for (int i = 0; i < existing.size(); i++) {
            if (Objects.equals(existing.get(i).getId(), editingId)) {
                currentIdx = i;
                break;
            }
        }

        CustomerRangeConfig prev = null;
        CustomerRangeConfig next = null;
        if (currentIdx >= 0) {
            if (currentIdx > 0) prev = existing.get(currentIdx - 1);
            if (currentIdx < existing.size() - 1) next = existing.get(currentIdx + 1);
        } else {
            int order = displayOrder != null ? displayOrder : Integer.MAX_VALUE;
            prev = existing.stream()
                    .filter(r -> !Objects.equals(r.getId(), editingId) && (r.getDisplayOrder() != null ? r.getDisplayOrder() : 0) < order)
                    .max(Comparator.comparing(CustomerRangeConfig::getMinSpend))
                    .orElse(null);
            next = existing.stream()
                    .filter(r -> !Objects.equals(r.getId(), editingId) && (r.getDisplayOrder() != null ? r.getDisplayOrder() : 0) > order)
                    .min(Comparator.comparing(CustomerRangeConfig::getMinSpend))
                    .orElse(null);
        }

        if (prev != null && minSpend.compareTo(prev.getMinSpend()) <= 0) {
            String prevName = prev.getName() != null && !prev.getName().isBlank() ? prev.getName() : prev.getRangeCode();
            throw new BusinessException(String.format(
                    "Monthly threshold must be higher than %s (Rs. %s)",
                    prevName,
                    prev.getMinSpend().setScale(2, RoundingMode.HALF_UP)
            ));
        }
        if (next != null && minSpend.compareTo(next.getMinSpend()) >= 0) {
            String nextName = next.getName() != null && !next.getName().isBlank() ? next.getName() : next.getRangeCode();
            throw new BusinessException(String.format(
                    "Monthly threshold must be lower than %s (Rs. %s)",
                    nextName,
                    next.getMinSpend().setScale(2, RoundingMode.HALF_UP)
            ));
        }
    }

    @Transactional(readOnly = true)
    public List<RangeAuditLogDto> getAuditLogs() {
        return auditLogRepository.findTop50ByOrderByPerformedAtDesc()
                .stream().map(RangeAuditLogDto::from).toList();
    }

    // =========================================================================
    // 2. Customer Monthly Calculations & Progress Inquiries
    // =========================================================================

    @Transactional
    public CustomerMonthlyProgressDto getCustomerProgress(Long customerId, BigDecimal hypotheticalCartTotal) {
        return getCustomerProgress(customerId,hypotheticalCartTotal,getCurrentYearMonth());
    }

    @Transactional
    public CustomerMonthlyProgressDto getCustomerProgress(Long customerId, BigDecimal hypotheticalCartTotal, String requestedMonth) {
        Customer customer = customerRepository.findByIdAndIsActiveTrue(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", "id", customerId));

        String currentMonth = YearMonth.parse(requestedMonth).toString();
        CustomerMonthlySummary summary = getOrRecalculateSummary(customer, currentMonth);

        List<CustomerRangeConfig> activeRanges = getActiveRanges();
        CustomerRangeConfig currentRange = summary.getCurrentRange();

        // Identify next target range
        CustomerRangeConfig nextRange = findNextRange(activeRanges, currentRange);

        BigDecimal qualifying = summary.getQualifyingPurchases();
        BigDecimal remaining = BigDecimal.ZERO;
        BigDecimal progressPct = BigDecimal.valueOf(100);
        boolean isHighest = (nextRange == null);

        if (nextRange != null) {
            remaining = nextRange.getMinSpend().subtract(qualifying).max(BigDecimal.ZERO);
            if (nextRange.getMinSpend().compareTo(BigDecimal.ZERO) > 0) {
                progressPct = qualifying.divide(nextRange.getMinSpend(), 4, RoundingMode.HALF_UP)
                        .multiply(BigDecimal.valueOf(100)).setScale(2, RoundingMode.HALF_UP);
                if (progressPct.compareTo(BigDecimal.valueOf(100)) > 0) {
                    progressPct = BigDecimal.valueOf(100);
                }
            }
        }

        User staff = customer.getEffectiveAssignedStaff();

        CustomerMonthlyProgressDto.CustomerMonthlyProgressDtoBuilder builder = CustomerMonthlyProgressDto.builder()
                .customerId(customer.getId())
                .customerCode(customer.getCustomerCode())
                .customerName(customer.getName())
                .customerPhone(customer.getPhone())
                .assignedStaffId(staff != null ? staff.getId() : null)
                .assignedStaffName(staff != null ? (staff.getFullName() != null ? staff.getFullName() : staff.getUsername()) : "Unassigned")
                .assignedStaffUsername(staff != null ? staff.getUsername() : null)
                .yearMonth(currentMonth)
                .monthLabel(formatMonthLabel(currentMonth))
                .monthlyPurchases(qualifying)
                .invoiceCount(summary.getInvoiceCount())
                .lastPurchaseDate(summary.getLastPurchaseDate())
                .currentRangeId(currentRange.getId())
                .currentRangeCode(currentRange.getRangeCode())
                .currentRangeName(currentRange.getName())
                .currentRangeThreshold(currentRange.getMinSpend())
                .nextRangeId(nextRange != null ? nextRange.getId() : null)
                .nextRangeCode(nextRange != null ? nextRange.getRangeCode() : null)
                .nextRangeName(nextRange != null ? nextRange.getName() : "Highest Tier Achieved")
                .nextRangeThreshold(nextRange != null ? nextRange.getMinSpend() : currentRange.getMinSpend())
                .remainingAmount(remaining)
                .progressPercentage(progressPct)
                .isHighestRange(isHighest);

        var calculation = monthlyCalculation(customer.getId(), YearMonth.parse(currentMonth));
        builder.reviewedBillTotal(calculation.reviewedTotal()).salesReturns(calculation.returns())
                .amountAfterReturns(calculation.qualifying()).cashDiscountRate(new BigDecimal("5.00"))
                .cashDiscountAmount(calculation.cashDiscount()).provisionalCashDiscount(calculation.provisionalDiscount())
                .invoiceOverallDiscount(calculation.overallDiscount()).invoiceCashDiscount(calculation.actualCashDiscount())
                .invoiceBillTotal(calculation.invoiceBillTotal()).invoiceNetTotal(calculation.invoiceNetTotal())
                .warehouseReviewBillTotal(calculation.reviewBillTotal()).warehouseReviewNetTotal(calculation.reviewNetTotal())
                .taxAdjustment(calculation.taxAdjustment()).amountBeforeReturns(calculation.beforeReturns())
                .reviewedBills(calculation.contributions().stream().map(c -> new CustomerMonthlyProgressDto.ReviewedBill(
                        c.bill().getId(), c.bill().getHeldNumber()!=null?c.bill().getHeldNumber():c.bill().getInvoiceNumber(),
                        RangeContributions.reviewedAt(c.bill()).toLocalDate(),c.reviewedAmount(),c.stage(),c.invoiceNumber(),
                        c.overallDiscount(),c.cashDiscount(),c.taxAdjustment(),c.amount())).toList());

        var selectedMonth=YearMonth.parse(currentMonth);
        builder.salesReturnDocuments(returnDocuments(salesReturnRepository.findCustomerCompletedBetween(
                customerId,selectedMonth.atDay(1),selectedMonth.atEndOfMonth())));

        // Calculate hypothetical cart projection if bill amount is provided
        if (hypotheticalCartTotal != null && hypotheticalCartTotal.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal cartAmt = hypotheticalCartTotal.setScale(2, RoundingMode.HALF_UP);
            BigDecimal projectedPurchases = calculation.beforeReturns().add(RangeContributions.provisional(cartAmt)).subtract(calculation.returns()).max(BigDecimal.ZERO);
            CustomerRangeConfig projectedRange = determineRangeForAmount(activeRanges, projectedPurchases);
            CustomerRangeConfig projectedNext = findNextRange(activeRanges, projectedRange);

            BigDecimal projRemaining = BigDecimal.ZERO;
            BigDecimal projProgressPct = BigDecimal.valueOf(100);
            boolean projIsHighest = (projectedNext == null);

            if (projectedNext != null) {
                projRemaining = projectedNext.getMinSpend().subtract(projectedPurchases).max(BigDecimal.ZERO);
                if (projectedNext.getMinSpend().compareTo(BigDecimal.ZERO) > 0) {
                    projProgressPct = projectedPurchases.divide(projectedNext.getMinSpend(), 4, RoundingMode.HALF_UP)
                            .multiply(BigDecimal.valueOf(100)).setScale(2, RoundingMode.HALF_UP);
                    if (projProgressPct.compareTo(BigDecimal.valueOf(100)) > 0) {
                        projProgressPct = BigDecimal.valueOf(100);
                    }
                }
            }

            boolean achievedNew = projectedRange.getMinSpend().compareTo(currentRange.getMinSpend()) > 0;
            String msg = null;
            if (achievedNew) {
                if (projIsHighest) {
                    msg = String.format("🎉 Congratulations! %s will achieve the highest customer tier (%s) with this bill!",
                            customer.getName(), projectedRange.getName());
                } else {
                    msg = String.format("🎉 Congratulations! %s will reach %s with this bill!",
                            customer.getName(), projectedRange.getName());
                }
            }

            builder.currentBillAmount(cartAmt)
                    .projectedMonthlyPurchases(projectedPurchases)
                    .projectedRangeId(projectedRange.getId())
                    .projectedRangeCode(projectedRange.getRangeCode())
                    .projectedRangeName(projectedRange.getName())
                    .projectedNextRangeId(projectedNext != null ? projectedNext.getId() : null)
                    .projectedNextRangeName(projectedNext != null ? projectedNext.getName() : "Highest Tier Achieved")
                    .projectedNextTarget(projectedNext != null ? projectedNext.getMinSpend() : projectedRange.getMinSpend())
                    .projectedRemainingAmount(projRemaining)
                    .projectedProgressPercentage(projProgressPct)
                    .willAchieveNewRange(achievedNew)
                    .isProjectedHighestRange(projIsHighest)
                    .achievementNotificationMessage(msg);
        }

        return builder.build();
    }

    // =========================================================================
    // 3. Automated Lifecycle Synchronization (Invoices & Returns)
    // =========================================================================

    @Transactional
    public void onInvoiceFinalized(Invoice invoice) {
        if (invoice == null || invoice.getCustomer() == null) return;
        synchronizeInvoiceReviewMonths(invoice);
    }

    @Transactional
    public void onInvoiceVoided(Invoice invoice) {
        if (invoice == null || invoice.getCustomer() == null) return;
        synchronizeInvoiceReviewMonths(invoice);
    }

    private void synchronizeInvoiceReviewMonths(Invoice invoice) {
        Set<YearMonth> months = new HashSet<>();
        if (RangeContributions.reviewedAt(invoice)!=null) months.add(YearMonth.from(RangeContributions.reviewedAt(invoice)));
        for (Invoice source : invoiceRepository.findByMergedInvoiceId(invoice.getId())) {
            if (RangeContributions.reviewedAt(source)!=null) months.add(YearMonth.from(RangeContributions.reviewedAt(source)));
        }
        for (YearMonth month : months) recalculateSummary(invoice.getCustomer(),month.toString(),null);
    }

    @Transactional
    public void onSalesReturnCompleted(SalesReturn salesReturn) {
        if (salesReturn == null || salesReturn.getCustomer() == null) return;
        LocalDate retDate = salesReturn.getReturnDate() != null ? salesReturn.getReturnDate() : LocalDate.now(BUSINESS_ZONE);
        String yearMonth = YearMonth.from(retDate).toString();

        recalculateSummary(salesReturn.getCustomer(), yearMonth, null);
    }

    // =========================================================================
    // 4. Staff Dashboard: "My Customer Targets"
    // =========================================================================

    @Transactional
    public Page<StaffCustomerTargetDto> getMyCustomerTargets(String search, Long rangeId, String sort, Pageable pageable) {
        Long currentUserId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new BusinessException("User must be authenticated"));

        String currentMonth = getCurrentYearMonth();
        ensureSummariesForMonth(currentMonth);
        List<CustomerRangeConfig> activeRanges = getActiveRanges();

        // Find summaries for staff member
        Page<CustomerMonthlySummary> page = summaryRepository.findByStaffAndMonth(
                currentUserId, currentMonth, rangeId, search, pageable);

        return page.map(summary -> mapToStaffCustomerTargetDto(summary, activeRanges));
    }

    @Transactional(readOnly = true)
    public List<StaffCustomerTargetDto> getMyCustomersNearTarget() {
        Long currentUserId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new BusinessException("User must be authenticated"));

        String currentMonth = getCurrentYearMonth();
        List<CustomerRangeConfig> activeRanges = getActiveRanges();

        Page<CustomerMonthlySummary> page = summaryRepository.findByStaffAndMonth(
                currentUserId, currentMonth, null, null, PageRequest.of(0, 100));

        return page.getContent().stream()
                .map(s -> mapToStaffCustomerTargetDto(s, activeRanges))
                .filter(dto -> Boolean.TRUE.equals(dto.getIsCloseToTarget()) && !Boolean.TRUE.equals(dto.getIsHighestRange()))
                .sorted(Comparator.comparing(StaffCustomerTargetDto::getRemainingAmount))
                .limit(10)
                .toList();
    }

    // =========================================================================
    // 5. Manager Dashboard & Staff Performance
    // =========================================================================

    public static boolean canAccessManagementDashboard() {
        return SecurityUtils.isAdministrator()
                || SecurityUtils.hasRole("ROLE_MANAGER")
                || SecurityUtils.hasRole("ROLE_DIRECTOR")
                || SecurityUtils.hasAuthority("CUSTOMER_TARGET_MANAGE");
    }

    public void enforceManagementDashboardAccess(String operation, String targetMonth) {
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && !"anonymousUser".equals(auth.getPrincipal())) {
            if (!canAccessManagementDashboard()) {
                throw new org.springframework.security.access.AccessDeniedException(
                        "Access Denied: Only management or users explicitly assigned CUSTOMER_TARGET_MANAGE can access manager dashboards and staff performance reports."
                );
            }
            recordAuditLog(operation, null, "Accessed " + operation.toLowerCase(java.util.Locale.ROOT) + " for month: " + targetMonth);
        }
    }

    @Transactional
    public ManagerRangeDashboardDto getManagerDashboard(String yearMonth, Long staffId, Long rangeId, String search, Pageable pageable) {
        String targetMonth = (yearMonth != null && !yearMonth.isBlank()) ? yearMonth.trim() : getCurrentYearMonth();
        enforceManagementDashboardAccess("MANAGER_DASHBOARD_VIEW", targetMonth);
        ensureSummariesForMonth(targetMonth);
        List<CustomerRangeConfig> activeRanges = getActiveRanges();

        long totalActiveCustomers = customerRepository.countByIsActiveTrue();
        long activePurchasers = summaryRepository.countActivePurchasersByYearMonth(targetMonth);
        long zeroPurchasers = Math.max(0, totalActiveCustomers - activePurchasers);
        BigDecimal totalSales = summaryRepository.getTotalQualifyingSalesByYearMonth(targetMonth);

        // Range customer counts breakdown
        Map<String, Long> rangeCounts = new LinkedHashMap<>();
        long promotedCount = 0;
        for (CustomerRangeConfig r : activeRanges) {
            long count = summaryRepository.countByYearMonthAndCurrentRangeId(targetMonth, r.getId());
            rangeCounts.put(r.getName(), count);
            if (r.getMinSpend().compareTo(BigDecimal.ZERO) > 0) {
                promotedCount += count;
            }
        }

        Page<CustomerMonthlySummary> summariesPage = summaryRepository.searchMonthlySummaries(
                targetMonth, rangeId, staffId, search, pageable);

        Map<Long, StaffCustomerTargetDto> uniqueCustomers = new LinkedHashMap<>();
        for (CustomerMonthlySummary summary : summariesPage.getContent()) {
            StaffCustomerTargetDto dto = mapToStaffCustomerTargetDto(summary, activeRanges);
            if (dto.getCustomerId() != null) {
                uniqueCustomers.putIfAbsent(dto.getCustomerId(), dto);
            }
        }
        List<StaffCustomerTargetDto> customerDtos = new ArrayList<>(uniqueCustomers.values());

        long nearTargetCount = customerDtos.stream()
                .filter(c -> Boolean.TRUE.equals(c.getIsCloseToTarget()) && !Boolean.TRUE.equals(c.getIsHighestRange()))
                .count();

        List<CustomerRangeConfigDto> rangeConfigDtos = activeRanges.stream()
                .map(r -> CustomerRangeConfigDto.from(r, rangeCounts.getOrDefault(r.getName(), 0L)))
                .toList();

        return ManagerRangeDashboardDto.builder()
                .yearMonth(targetMonth)
                .monthLabel(formatMonthLabel(targetMonth))
                .totalActiveCustomers(totalActiveCustomers)
                .customersWithPurchases(activePurchasers)
                .customersWithZeroPurchases(zeroPurchasers)
                .totalMonthlyQualifyingSales(totalSales)
                .promotedCustomersCount(promotedCount)
                .customersCloseToTargetCount(nearTargetCount)
                .rangeCustomerCounts(rangeCounts)
                .configuredRanges(rangeConfigDtos)
                .customers(customerDtos)
                .pageNumber(summariesPage.getNumber())
                .pageSize(summariesPage.getSize())
                .totalElements(summariesPage.getTotalElements())
                .totalPages(summariesPage.getTotalPages())
                .build();
    }

    @Transactional
    public List<StaffPerformanceDto> getStaffPerformanceReport(String yearMonth) {
        String targetMonth = (yearMonth != null && !yearMonth.isBlank()) ? yearMonth.trim() : getCurrentYearMonth();
        enforceManagementDashboardAccess("STAFF_PERFORMANCE_VIEW", targetMonth);
        ensureSummariesForMonth(targetMonth);
        List<CustomerMonthlySummaryRepository.StaffPerformanceProjection> list = summaryRepository.getStaffPerformanceForMonth(targetMonth);

        return list.stream().map(p -> StaffPerformanceDto.builder()
                .staffId(p.getStaffId())
                .staffName(p.getStaffName() != null ? p.getStaffName() : p.getStaffUsername())
                .staffUsername(p.getStaffUsername())
                .totalAssignedCustomers(p.getTotalAssignedCustomers() != null ? p.getTotalAssignedCustomers() : 0)
                .activePurchasingCustomers(p.getActivePurchasingCustomers() != null ? p.getActivePurchasingCustomers() : 0)
                .promotedCustomers(p.getPromotedCustomers() != null ? p.getPromotedCustomers() : 0)
                .totalQualifyingPurchases(p.getTotalQualifyingPurchases() != null ? p.getTotalQualifyingPurchases() : BigDecimal.ZERO)
                .build()).toList();
    }

    @Transactional
    public List<CustomerRangeHistoryDto> getCustomerRangeHistory(Long customerId) {
        Customer customer = customerRepository.findByIdAndIsActiveTrue(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", "id", customerId));
        Set<String> months = invoiceRepository.findByCustomerId(customerId).stream()
                .map(RangeContributions::reviewedAt).filter(Objects::nonNull)
                .map(at -> YearMonth.from(at).toString()).collect(Collectors.toSet());
        summaryRepository.findByCustomerIdOrderByYearMonthDesc(customerId).forEach(s -> months.add(s.getYearMonth()));
        for (String month : months) recalculateSummary(customer,month,null);
        List<CustomerMonthlySummary> summaries = summaryRepository.findByCustomerIdOrderByYearMonthDesc(customerId);

        return summaries.stream().map(s -> CustomerRangeHistoryDto.builder()
                .yearMonth(s.getYearMonth())
                .monthLabel(formatMonthLabel(s.getYearMonth()))
                .qualifyingPurchases(s.getQualifyingPurchases())
                .finalRangeName(s.getCurrentRange().getName())
                .finalRangeCode(s.getCurrentRange().getRangeCode())
                .finalRangeMinSpend(s.getCurrentRange().getMinSpend())
                .invoiceCount(s.getInvoiceCount())
                .lastPurchaseDate(s.getLastPurchaseDate())
                .build()).toList();
    }

    // =========================================================================
    // 6. Internal Calculation Helpers
    // =========================================================================

    public String getCurrentYearMonth() {
        return YearMonth.now(BUSINESS_ZONE).toString();
    }

    @Transactional
    public CustomerMonthlySummary getOrRecalculateSummary(Customer customer, String yearMonth) {
        // Warehouse submission and cancellation also change qualification, before any invoice exists.
        return recalculateSummary(customer, yearMonth, null);
    }

    @Transactional
    public CustomerMonthlySummary recalculateSummary(Customer customer, String yearMonth, Invoice latestInv) {
        YearMonth ym = YearMonth.parse(yearMonth);
        LocalDate start = ym.atDay(1);
        LocalDate end = ym.atEndOfMonth();

        var calculation = monthlyCalculation(customer.getId(), ym);
        BigDecimal qualifying = calculation.qualifying();
        long invCount = calculation.bills().size();

        List<CustomerRangeConfig> activeRanges = getActiveRanges();
        CustomerRangeConfig matchedRange = determineRangeForAmount(activeRanges, qualifying);

        CustomerMonthlySummary summary = summaryRepository.findByCustomerIdAndYearMonth(customer.getId(), yearMonth)
                .orElseGet(() -> CustomerMonthlySummary.builder()
                        .customer(customer)
                        .yearMonth(yearMonth)
                        .currentRange(matchedRange)
                        .highestRangeAchieved(matchedRange)
                        .build());

        CustomerRangeConfig prevRange = summary.getCurrentRange();
        summary.setQualifyingPurchases(qualifying);
        summary.setInvoiceCount((int) invCount);
        summary.setCurrentRange(matchedRange);

        // Update highest range achieved if promoted
        if (summary.getHighestRangeAchieved() == null ||
                matchedRange.getMinSpend().compareTo(summary.getHighestRangeAchieved().getMinSpend()) > 0) {
            summary.setHighestRangeAchieved(matchedRange);
        }

        Invoice lastReviewed = calculation.bills().isEmpty() ? null : calculation.bills().getLast();
        summary.setLastInvoice(lastReviewed);
        summary.setLastPurchaseDate(lastReviewed == null ? null : RangeContributions.reviewedAt(lastReviewed).toLocalDate());

        User staff = customer.getEffectiveAssignedStaff();
        summary.setAssignedStaff(staff);

        CustomerMonthlySummary saved = summaryRepository.save(summary);

        // Check for promotion milestone audit logging
        if (prevRange != null && matchedRange.getMinSpend().compareTo(prevRange.getMinSpend()) > 0) {
            recordAuditLog("RANGE_ACHIEVED", customer.getId(),
                    String.format("Customer '%s' promoted from %s to %s with monthly purchases Rs. %s in %s",
                            customer.getName(), prevRange.getName(), matchedRange.getName(), qualifying, yearMonth));
        }

        return saved;
    }

    public static BigDecimal qualifyingRangeAmount(BigDecimal reviewedTotal, BigDecimal returns) {
        return RangeContributions.provisional(reviewedTotal).subtract(RangeContributions.money(returns)).max(BigDecimal.ZERO);
    }

    private record MonthlyCalculation(List<Invoice> bills, List<RangeContributions.Contribution> contributions,
            BigDecimal reviewedTotal, BigDecimal returns, BigDecimal beforeReturns, BigDecimal provisionalDiscount,
            BigDecimal overallDiscount, BigDecimal actualCashDiscount, BigDecimal taxAdjustment,
            BigDecimal invoiceBillTotal, BigDecimal invoiceNetTotal,
            BigDecimal reviewBillTotal, BigDecimal reviewNetTotal, BigDecimal qualifying) {
        BigDecimal cashDiscount() { return provisionalDiscount.add(actualCashDiscount); }
    }

    private MonthlyCalculation monthlyCalculation(Long customerId, YearMonth month) {
        return periodCalculation(customerId,month.atDay(1),month.atEndOfMonth());
    }

    @Transactional(readOnly=true)
    public CustomerMonthlyProgressDto getPeriodBreakdown(Long customerId, LocalDate start, LocalDate end) {
        var c=periodCalculation(customerId,start,end);
        return CustomerMonthlyProgressDto.builder().monthlyPurchases(c.qualifying()).reviewedBillTotal(c.reviewedTotal())
                .salesReturns(c.returns()).amountBeforeReturns(c.beforeReturns()).provisionalCashDiscount(c.provisionalDiscount())
                .invoiceOverallDiscount(c.overallDiscount()).invoiceCashDiscount(c.actualCashDiscount())
                .invoiceBillTotal(c.invoiceBillTotal()).invoiceNetTotal(c.invoiceNetTotal())
                .warehouseReviewBillTotal(c.reviewBillTotal()).warehouseReviewNetTotal(c.reviewNetTotal())
                .taxAdjustment(c.taxAdjustment())
                .invoiceCount(c.bills().size()).reviewedBills(c.contributions().stream().map(row->new CustomerMonthlyProgressDto.ReviewedBill(
                    row.bill().getId(),row.bill().getHeldNumber()!=null?row.bill().getHeldNumber():row.bill().getInvoiceNumber(),RangeContributions.reviewedAt(row.bill()).toLocalDate(),
                    row.reviewedAmount(),row.stage(),row.invoiceNumber(),row.overallDiscount(),row.cashDiscount(),row.taxAdjustment(),row.amount())).toList())
                .salesReturnDocuments(returnDocuments(salesReturnRepository.findCustomerCompletedBetween(customerId,start,end))).build();
    }

    private List<CustomerMonthlyProgressDto.ReturnDocument> returnDocuments(List<SalesReturn> records) {
        Map<String,List<SalesReturn>> grouped=new LinkedHashMap<>();
        for(var record:records) {
            String key=record.getBatchReference()==null?"return:"+record.getId():"batch:"+record.getBatchReference();
            grouped.computeIfAbsent(key,ignored->new ArrayList<>()).add(record);
        }
        return grouped.values().stream().map(this::returnDocument).toList();
    }

    private CustomerMonthlyProgressDto.ReturnDocument returnDocument(List<SalesReturn> records) {
        var first=records.getFirst();
        var conditions=records.stream().flatMap(r->r.getItems().stream()).map(item->{
            String value=item.getConditionType();
            return "RESTOCKABLE".equals(value)?"GOOD_RETURN":value;
        }).filter(Objects::nonNull).collect(Collectors.toCollection(LinkedHashSet::new));
        String condition=conditions.size()>1?"MIXED":conditions.stream().findFirst().orElse("GOOD_RETURN");
        BigDecimal credit=BigDecimal.ZERO,applied=BigDecimal.ZERO,direct=BigDecimal.ZERO;
        for(var record:records) {
            var note=creditNoteRepository.findBySalesReturnId(record.getId()).orElse(null);
            direct=direct.add(com.nbh.erp.salesreturn.service.SalesReturnService.originalInvoiceDeduction(record,note==null?null:note.getAmount()));
            if(note!=null && !"VOID".equals(note.getStatus())) {
                credit=credit.add(note.getAmount()==null?BigDecimal.ZERO:note.getAmount());
                applied=applied.add(note.getAppliedAmount()==null?BigDecimal.ZERO:note.getAppliedAmount());
            }
        }
        BigDecimal available=credit.subtract(applied).max(BigDecimal.ZERO);
        boolean returned=records.stream().anyMatch(r->"REFUND".equals(r.getReturnType()) && r.getRefundAmount()!=null && r.getRefundAmount().signum()>0);
        boolean recordedDeduction=records.stream().anyMatch(r->Set.of("DEDUCTED_FROM_INVOICE","APPLIED_TO_INVOICE","PARTIALLY_APPLIED_TO_INVOICE").contains(r.getStatus()));
        String status="REJECTED".equals(condition)?com.nbh.erp.salesreturn.service.SalesReturnStatus.rejectedStatus(first.getRejectedDelivery()==null?null:first.getRejectedDelivery().getId(),first.getRejectedDelivery()==null?null:first.getRejectedDelivery().getStatus()):applied.add(direct).signum()>0 || recordedDeduction?"DEDUCTED_IN_INVOICE":returned?"RETURNED_TO_CUSTOMER":"CREDIT_AVAILABLE";
        String invoices=records.stream().filter(r->r.getInvoice()!=null).map(r->r.getInvoice().getInvoiceNumber()).filter(Objects::nonNull).distinct().collect(Collectors.joining(" / "));
        BigDecimal amount=records.stream().map(SalesReturn::getTotalAmount).filter(Objects::nonNull).reduce(BigDecimal.ZERO,BigDecimal::add);
        return new CustomerMonthlyProgressDto.ReturnDocument(first.getId(),first.getReturnNumber(),first.getCustomer().getName(),
                first.getReturnDate(),invoices,amount,condition,status);
    }

    private MonthlyCalculation periodCalculation(Long customerId, LocalDate start, LocalDate end) {
        var bills = invoiceRepository.findRangeQualifiedBills(customerId, start.atStartOfDay(), end.plusDays(1).atStartOfDay());
        var contributions = RangeContributions.calculate(bills,invoiceRepository);
        BigDecimal total=BigDecimal.ZERO, before=BigDecimal.ZERO, provisional=BigDecimal.ZERO;
        BigDecimal overall=BigDecimal.ZERO, cash=BigDecimal.ZERO, tax=BigDecimal.ZERO;
        BigDecimal invoiceGross=BigDecimal.ZERO, invoiceNet=BigDecimal.ZERO;
        BigDecimal reviewGross=BigDecimal.ZERO, reviewNet=BigDecimal.ZERO;
        for (var c : contributions) {
            total=total.add(c.reviewedAmount()); before=before.add(c.amount());
            overall=overall.add(c.overallDiscount()); tax=tax.add(c.taxAdjustment());
            if ("WAREHOUSE_REVIEWED".equals(c.stage())) {
                provisional=provisional.add(c.cashDiscount());
                reviewGross=reviewGross.add(c.reviewedAmount());
                reviewNet=reviewNet.add(c.amount());
            } else {
                cash=cash.add(c.cashDiscount());
                invoiceGross=invoiceGross.add(c.reviewedAmount());
                invoiceNet=invoiceNet.add(c.amount());
            }
        }
        BigDecimal returns=RangeContributions.money(salesReturnRepository.getCustomerReturnsBetween(customerId,start,end));
        return new MonthlyCalculation(contributions.stream().map(RangeContributions.Contribution::bill).toList(),contributions,
                RangeContributions.money(total), returns, RangeContributions.money(before), RangeContributions.money(provisional),
                RangeContributions.money(overall), RangeContributions.money(cash), RangeContributions.money(tax),
                RangeContributions.money(invoiceGross), RangeContributions.money(invoiceNet),
                RangeContributions.money(reviewGross), RangeContributions.money(reviewNet),
                before.subtract(returns).max(BigDecimal.ZERO).setScale(2,RoundingMode.HALF_UP));
    }

    public CustomerRangeConfig determineRangeForAmount(List<CustomerRangeConfig> ranges, BigDecimal amount) {
        if (ranges == null || ranges.isEmpty()) {
            ensureDefaultRanges();
            ranges = rangeConfigRepository.findByIsActiveTrueOrderByMinSpendAsc();
        }

        CustomerRangeConfig matched = ranges.get(0);
        for (CustomerRangeConfig r : ranges) {
            if (amount.compareTo(r.getMinSpend()) >= 0) {
                matched = r;
            } else {
                break;
            }
        }
        return matched;
    }

    public CustomerRangeConfig findNextRange(List<CustomerRangeConfig> ranges, CustomerRangeConfig current) {
        if (ranges == null || current == null) return null;
        for (CustomerRangeConfig r : ranges) {
            if (r.getMinSpend().compareTo(current.getMinSpend()) > 0) {
                return r;
            }
        }
        return null; // Already at highest range
    }

    private StaffCustomerTargetDto mapToStaffCustomerTargetDto(CustomerMonthlySummary s, List<CustomerRangeConfig> activeRanges) {
        Customer c = s.getCustomer();
        CustomerRangeConfig curr = s.getCurrentRange();
        CustomerRangeConfig next = findNextRange(activeRanges, curr);

        BigDecimal qualifying = s.getQualifyingPurchases();
        BigDecimal remaining = BigDecimal.ZERO;
        BigDecimal progressPct = BigDecimal.valueOf(100);
        boolean isHighest = (next == null);

        if (next != null) {
            remaining = next.getMinSpend().subtract(qualifying).max(BigDecimal.ZERO);
            if (next.getMinSpend().compareTo(BigDecimal.ZERO) > 0) {
                progressPct = qualifying.divide(next.getMinSpend(), 4, RoundingMode.HALF_UP)
                        .multiply(BigDecimal.valueOf(100)).setScale(2, RoundingMode.HALF_UP);
                if (progressPct.compareTo(BigDecimal.valueOf(100)) > 0) {
                    progressPct = BigDecimal.valueOf(100);
                }
            }
        }

        // Close to target: progress >= 75% or remaining is less than 25% of step
        boolean close = false;
        if (next != null) {
            BigDecimal step = next.getMinSpend().subtract(curr.getMinSpend());
            if (step.compareTo(BigDecimal.ZERO) > 0 && remaining.compareTo(step.multiply(BigDecimal.valueOf(0.25))) <= 0) {
                close = true;
            } else if (progressPct.compareTo(BigDecimal.valueOf(75)) >= 0) {
                close = true;
            }
        }

        User staff = s.getAssignedStaff() != null ? s.getAssignedStaff() : c.getEffectiveAssignedStaff();

        return StaffCustomerTargetDto.builder()
                .customerId(c.getId())
                .customerCode(c.getCustomerCode())
                .customerName(c.getName())
                .customerPhone(c.getPhone())
                .contactPerson(c.getContactPerson())
                .currentRangeId(curr.getId())
                .currentRangeName(curr.getName())
                .currentRangeCode(curr.getRangeCode())
                .monthlyPurchases(qualifying)
                .nextRangeId(next != null ? next.getId() : null)
                .nextRangeName(next != null ? next.getName() : "Highest Tier Achieved")
                .nextTargetAmount(next != null ? next.getMinSpend() : curr.getMinSpend())
                .remainingAmount(remaining)
                .progressPercentage(progressPct)
                .isCloseToTarget(close)
                .isHighestRange(isHighest)
                .lastPurchaseDate(s.getLastPurchaseDate())
                .latestInvoiceNumber(s.getLastInvoice() != null ? s.getLastInvoice().getInvoiceNumber() : null)
                .latestInvoiceAmount(s.getLastInvoice() != null ? s.getLastInvoice().getNetTotal() : null)
                .assignedStaffId(staff != null ? staff.getId() : null)
                .assignedStaffName(staff != null ? (staff.getFullName() != null ? staff.getFullName() : staff.getUsername()) : "Unassigned")
                .build();
    }

    private String formatMonthLabel(String yearMonth) {
        try {
            YearMonth ym = YearMonth.parse(yearMonth);
            return ym.format(DateTimeFormatter.ofPattern("MMMM yyyy"));
        } catch (Exception e) {
            return yearMonth;
        }
    }

    private void recordAuditLog(String actionType, Long targetId, String details) {
        String user = SecurityUtils.getCurrentUsername().orElse("SYSTEM");
        CustomerRangeAuditLog logEntity = CustomerRangeAuditLog.builder()
                .actionType(actionType)
                .targetId(targetId)
                .details(details)
                .performedBy(user)
                .performedAt(LocalDateTime.now(BUSINESS_ZONE))
                .build();
        auditLogRepository.save(logEntity);
    }

    @Transactional
    public void synchronizeMonth(String yearMonth) {
        String targetMonth = (yearMonth != null && !yearMonth.isBlank()) ? yearMonth.trim() : getCurrentYearMonth();
        try { YearMonth.parse(targetMonth); }
        catch (java.time.format.DateTimeParseException e) { throw new BusinessException("Select a valid calculation month"); }
        for (Customer customer : customerRepository.findByIsActiveTrue()) {
            if (customer.isDeleted() || Boolean.TRUE.equals(customer.getDraft())) continue;
            recalculateSummary(customer, targetMonth, null);
        }
    }

    @Transactional
    public void ensureSummariesForMonth(String yearMonth) {
        String targetMonth = (yearMonth != null && !yearMonth.isBlank()) ? yearMonth.trim() : getCurrentYearMonth();
        YearMonth ym;
        try {
            ym = YearMonth.parse(targetMonth);
        } catch (Exception e) {
            ym = YearMonth.now(BUSINESS_ZONE);
            targetMonth = ym.toString();
        }
        List<Customer> allCustomers = customerRepository.findByIsActiveTrue();
        for (Customer c : allCustomers) {
            if (c.isDeleted() || Boolean.TRUE.equals(c.getDraft())) continue;
            Optional<CustomerMonthlySummary> existing = summaryRepository.findByCustomerIdAndYearMonth(c.getId(), targetMonth);
            if (existing.isEmpty()) {
                // Serialize first-time creation when two dashboard requests arrive together.
                if (customerRepository.findAnyByIdForUpdate(c.getId()).filter(customer -> Boolean.TRUE.equals(customer.getIsActive())).isEmpty()) continue;
                existing = summaryRepository.findForUpdate(c.getId(), targetMonth);
            }
            recalculateSummary(c, targetMonth, null);
        }
    }

    @Transactional
    public CustomerMonthlyProgressDto assignStaff(Long customerId, Long staffId) {
        Customer customer = customerRepository.findByIdAndIsActiveTrue(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", "id", customerId));
        User staff = null;
        if (staffId != null) {
            staff = userRepository.findById(staffId)
                    .orElseThrow(() -> new ResourceNotFoundException("User", "id", staffId));
        }
        customer.setAssignedStaff(staff);
        customerRepository.save(customer);

        String currentMonth = getCurrentYearMonth();
        CustomerMonthlySummary summary = getOrRecalculateSummary(customer, currentMonth);
        summary.setAssignedStaff(staff);
        summaryRepository.save(summary);

        recordAuditLog("ASSIGN_STAFF", customer.getId(),
                String.format("Assigned customer '%s' to staff '%s'",
                        customer.getName(), staff != null ? (staff.getFullName() != null ? staff.getFullName() : staff.getUsername()) : "Unassigned"));

        return getCustomerProgress(customerId, null);
    }

    private void ensureDefaultRanges() {
        if (rangeConfigRepository.count() == 0) {
            rangeConfigRepository.save(CustomerRangeConfig.builder()
                    .rangeCode("RANGE_0").name("Range 0").minSpend(BigDecimal.ZERO).displayOrder(0)
                    .isActive(true).description("Default starting tier").build());
            CustomerRangeSet defaultSet = null;
            if (rangeSetRepository != null && rangeSetRepository.count() == 0) {
                defaultSet = rangeSetRepository.save(CustomerRangeSet.builder()
                        .setCode(generateSetCode())
                        .name("Default Monthly Ranges")
                        .isActive(true)
                        .build());
            }
            rangeConfigRepository.save(CustomerRangeConfig.builder().rangeSet(defaultSet).rangeCode("RANGE_1").name("Range 1").minSpend(BigDecimal.valueOf(50000)).displayOrder(1).isActive(true).description("Bronze tier purchasing target").build());
            rangeConfigRepository.save(CustomerRangeConfig.builder().rangeSet(defaultSet).rangeCode("RANGE_2").name("Range 2").minSpend(BigDecimal.valueOf(150000)).displayOrder(2).isActive(true).description("Silver tier purchasing target").build());
            rangeConfigRepository.save(CustomerRangeConfig.builder().rangeSet(defaultSet).rangeCode("RANGE_3").name("Range 3").minSpend(BigDecimal.valueOf(300000)).displayOrder(3).isActive(true).description("Gold tier purchasing target").build());
            rangeConfigRepository.save(CustomerRangeConfig.builder().rangeSet(defaultSet).rangeCode("RANGE_4").name("Range 4").minSpend(BigDecimal.valueOf(500000)).displayOrder(4).isActive(true).description("Platinum tier purchasing target").build());
            rangeConfigRepository.save(CustomerRangeConfig.builder().rangeSet(defaultSet).rangeCode("RANGE_5").name("Range 5").minSpend(BigDecimal.valueOf(1000000)).displayOrder(5).isActive(true).description("Diamond VIP purchasing target").build());
        }
    }
}
