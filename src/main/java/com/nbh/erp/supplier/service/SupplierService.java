package com.nbh.erp.supplier.service;

import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.grn.repository.GrnRepository;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.supplier.dto.CreateSupplierRequest;
import com.nbh.erp.supplier.dto.SupplierDto;
import com.nbh.erp.supplier.entity.Supplier;
import com.nbh.erp.supplier.repository.SupplierRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class SupplierService {

    private final jakarta.validation.Validator validator;
    private final SupplierRepository supplierRepository;
    private final GrnRepository grnRepository;
    private final ProductRepository productRepository;
    private final AuditLogService auditLogService;

    private void validateInput(CreateSupplierRequest request, String status) {
        if(request.getName()!=null)request.setName(request.getName().trim());
        if(request.getSupplierCode()!=null)request.setSupplierCode(request.getSupplierCode().trim());
        if(request.getEmail()!=null)request.setEmail(request.getEmail().trim());
        request.setPhone(com.nbh.erp.common.validation.PhoneValidator.normalize(request.getPhone()));
        if(request.getName()!=null && request.getName().isBlank())request.setName(null);
        if(!"DRAFT".equals(status) && !StringUtils.hasText(request.getName())) throw new BusinessException("Supplier name is required before activation");
        if(request.getName()!=null && request.getName().length()<2)throw new BusinessException("Supplier name must contain 2–150 characters");
        if("DRAFT".equals(status) && !java.util.stream.Stream.of(request.getName(),request.getContactPerson(),request.getPhone(),request.getEmail(),request.getAddress(),request.getRemarks()).anyMatch(StringUtils::hasText))throw new BusinessException("Fill at least one input before saving a supplier draft");
        var violations=validator.validate(request);
        if(!violations.isEmpty())throw new BusinessException(violations.stream().map(jakarta.validation.ConstraintViolation::getMessage).sorted().collect(java.util.stream.Collectors.joining("; ")));
    }

    @Transactional(readOnly = true)
    public List<SupplierDto> getAllSuppliers() {
        return supplierRepository.findByDeletedAtIsNull(org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC,"createdAt","id")).stream()
                .map(SupplierDto::from)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<SupplierDto> getActiveSuppliers() {
        return supplierRepository.findByIsActiveTrue().stream()
                .filter(s -> !s.isDeleted())
                .map(SupplierDto::from)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<SupplierDto> searchSuppliers(String query) {
        if (!StringUtils.hasText(query)) {
            return getActiveSuppliers();
        }
        return supplierRepository.searchSuppliers(query).stream()
                .map(SupplierDto::from)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public SupplierDto getSupplierById(Long id) {
        Supplier supplier = supplierRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Supplier", "id", id));
        if (supplier.getPurgedAt() != null) throw new ResourceNotFoundException("Supplier", "id", id);
        return SupplierDto.from(supplier);
    }

    @Transactional
    public SupplierDto createSupplier(CreateSupplierRequest request) {
        String status=request.getStatus()!=null?request.getStatus():"ACTIVE";
        if(!java.util.Set.of("DRAFT","ACTIVE").contains(status))throw new BusinessException("New suppliers must be draft or active");
        validateInput(request,status);
        long next = supplierRepository.count() + 1;
        String code;
        do { code = String.format("SUPP-%04d", next++); }
        while (supplierRepository.existsBySupplierCode(code));

        Supplier supplier = Supplier.builder()
                .supplierCode(code)
                .name(request.getName())
                .contactPerson(request.getContactPerson())
                .phone(request.getPhone())
                .email(request.getEmail())
                .address(request.getAddress())
                .remarks(request.getRemarks())
                .isActive("ACTIVE".equals(status))
                .status(status)
                .build();

        Supplier saved = supplierRepository.save(supplier);

        auditLogService.log("SUPPLIER_CREATE", "PURCHASING", "Supplier", saved.getSupplierCode(),
                String.format("Created supplier '%s' (Code: %s)", saved.getName(), saved.getSupplierCode()));

        return SupplierDto.from(saved);
    }

    @Transactional
    public SupplierDto updateSupplier(Long id, CreateSupplierRequest request) {
        Supplier supplier = supplierRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Supplier", "id", id));

        SecurityUtils.enforceCanEdit("SUPPLIER", "Supplier: " + supplier.getName());
        ensureNotDeleted(supplier);

        if(request.getStatus()!=null && !request.getStatus().equals(supplier.getStatus()))throw new BusinessException("Change supplier status from the view popup with a reason");
        validateInput(request,supplier.getStatus());
        supplier.setName(request.getName());
        supplier.setContactPerson(request.getContactPerson());
        supplier.setPhone(request.getPhone());
        supplier.setEmail(request.getEmail());
        supplier.setAddress(request.getAddress());
        supplier.setRemarks(request.getRemarks());

        Supplier saved = supplierRepository.save(supplier);

        auditLogService.log("SUPPLIER_UPDATE", "PURCHASING", "Supplier", saved.getSupplierCode(),
                String.format("Updated supplier '%s' (Code: %s)", saved.getName(), saved.getSupplierCode()));

        return SupplierDto.from(saved);
    }

    @Transactional
    public void toggleActive(Long id, String reason) {
        Supplier supplier=supplierRepository.findByIdForUpdate(id).orElseThrow(()->new ResourceNotFoundException("Supplier","id",id));
        changeStatus(id,Boolean.TRUE.equals(supplier.getIsActive())?"INACTIVE":"ACTIVE",reason);
    }

    @Transactional
    public SupplierDto changeStatus(Long id,String target,String reason) {
        reason=com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
        if(!java.util.Set.of("DRAFT","ACTIVE","INACTIVE").contains(target))throw new BusinessException("Invalid supplier status");
        Supplier supplier=supplierRepository.findByIdForUpdate(id).orElseThrow(()->new ResourceNotFoundException("Supplier","id",id));
        SecurityUtils.enforceCanEdit("SUPPLIER","Supplier: "+supplier.getSupplierCode());
        ensureNotDeleted(supplier);
        String previous=supplier.getStatus();
        var input=new CreateSupplierRequest();input.setName(supplier.getName());input.setContactPerson(supplier.getContactPerson());input.setPhone(supplier.getPhone());input.setEmail(supplier.getEmail());input.setAddress(supplier.getAddress());input.setRemarks(supplier.getRemarks());
        if(!"INACTIVE".equals(target))validateInput(input,target);
        supplier.setStatus(target);supplier.setIsActive("ACTIVE".equals(target));
        if (!previous.equals(target)) supplier.setStatusReason(reason);
        Supplier saved=supplierRepository.save(supplier);
        auditLogService.log("SUPPLIER_STATUS","PURCHASING","Supplier",supplier.getSupplierCode(),previous+" -> "+target+": "+reason);
        return SupplierDto.from(saved);
    }

    @Transactional
    public void deleteSupplier(Long id) {
        Supplier supplier = locked(id);
        ensureNotDeleted(supplier);
        supplier.setStatusBeforeDelete(supplier.getStatus());
        supplier.setDeletedAt(java.time.LocalDateTime.now());
        supplier.setIsActive(false);
        supplierRepository.save(supplier);
        auditLogService.log("SUPPLIER_DELETE", "PURCHASING", "Supplier", supplier.getSupplierCode(), "Moved supplier to recycle bin");
    }

    @Transactional(readOnly = true)
    public List<SupplierDto> getRecycleBin() {
        return supplierRepository.findByDeletedAtIsNotNullAndPurgedAtIsNullOrderByDeletedAtDesc().stream().map(SupplierDto::from).toList();
    }

    private Supplier locked(Long id) {
        SecurityUtils.enforceCanEdit("SUPPLIER", "Supplier: " + id);
        return supplierRepository.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("Supplier", "id", id));
    }

    private void ensureNotDeleted(Supplier supplier) {
        if (supplier.isDeleted()) throw new BusinessException("Restore this supplier from the recycle bin before changing it");
    }

    @Transactional
    public SupplierDto restoreSupplier(Long id) {
        Supplier supplier = locked(id);
        if (!supplier.isDeleted() || supplier.getPurgedAt() != null) throw new BusinessException("Only suppliers in the recycle bin can be restored");
        String previous = supplier.getStatusBeforeDelete() != null ? supplier.getStatusBeforeDelete() : "INACTIVE";
        supplier.setDeletedAt(null);
        supplier.setStatus(previous);
        supplier.setIsActive("ACTIVE".equals(previous));
        supplier.setStatusBeforeDelete(null);
        auditLogService.log("SUPPLIER_RESTORE", "PURCHASING", "Supplier", supplier.getSupplierCode(), "Restored supplier from recycle bin");
        return SupplierDto.from(supplierRepository.save(supplier));
    }

    @Transactional
    public void permanentlyDeleteSupplier(Long id) {
        Supplier supplier = locked(id);
        if (!supplier.isDeleted() || supplier.getPurgedAt() != null) throw new BusinessException("Only suppliers in the recycle bin can be permanently deleted");
        // Keep only the historical identity so every existing foreign key and transaction remains valid.
        supplier.setPurgedAt(java.time.LocalDateTime.now());
        supplier.setStatusBeforeDelete(null);
        supplier.setContactPerson(null);
        supplier.setPhone(null);
        supplier.setEmail(null);
        supplier.setAddress(null);supplier.setRemarks(null);
        supplierRepository.save(supplier);
        auditLogService.log("SUPPLIER_PURGE", "PURCHASING", "Supplier", supplier.getSupplierCode(), "Permanently removed supplier; historical identity retained for linked records");
    }
}
