package com.nbh.erp.recyclebin;

import com.nbh.erp.common.entity.RecyclableEntity;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.supplier.service.SupplierService;
import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.inventory.entity.ProductStaffQuota;
import com.nbh.erp.inventory.service.StockService;
import com.nbh.erp.user.entity.User;
import jakarta.persistence.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.*;

@Service @RequiredArgsConstructor
public class RecycleBinService {
    private final EntityManager entities;
    private final com.nbh.erp.customer.service.CustomerAssignmentPolicy customerAssignments;
    private final com.nbh.erp.customer.repository.CustomerRepository customers;
    private final SupplierService suppliers;
    private final AuditLogService audit;
    private final StockService stock;
    private final com.nbh.erp.inventory.repository.StockBalanceRepository balances;
    private static final Map<String,Class<? extends RecyclableEntity>> TYPES=Map.ofEntries(
        Map.entry("BRAND",com.nbh.erp.brand.entity.Brand.class),Map.entry("CATEGORY",com.nbh.erp.category.entity.Category.class),
        Map.entry("WAREHOUSE",com.nbh.erp.warehouse.entity.Warehouse.class),Map.entry("CUSTOMER",com.nbh.erp.customer.entity.Customer.class),
        Map.entry("USER",User.class),Map.entry("ALLOCATION",ProductStaffQuota.class),Map.entry("PRODUCT",com.nbh.erp.product.entity.Product.class),
        Map.entry("VEHICLE",com.nbh.erp.delivery.entity.Vehicle.class),Map.entry("DELIVERY_ROUTE",com.nbh.erp.delivery.entity.DeliveryRoute.class),
        Map.entry("CUSTOMER_GROUP",com.nbh.erp.customergroup.entity.CustomerGroup.class),
        Map.entry("CUSTOMER_RANGE",com.nbh.erp.customerrange.entity.CustomerRangeConfig.class),
        Map.entry("CUSTOMER_RANGE_SET",com.nbh.erp.customerrange.entity.CustomerRangeSet.class));
    public record Entry(String type,Long id,String code,String name,LocalDateTime deletedAt) {}
    private String permission(String type) { if("CUSTOMER_GROUP".equals(type))return "CUSTOMER"; if("CUSTOMER_RANGE".equals(type) || "CUSTOMER_RANGE_SET".equals(type))return "CUSTOMER_TARGET"; return java.util.Set.of("VEHICLE","DELIVERY_ROUTE").contains(type)?"DELIVERY":"ALLOCATION".equals(type)?"INVENTORY":type; }
    private void authorize(String type) { SecurityUtils.enforceCanEdit(permission(type),"Recycle bin: "+type); }
    private RecyclableEntity locked(String type,Long id) {
        authorize(type);Class<? extends RecyclableEntity> cls=TYPES.get(type);
        if(cls==null) throw new BusinessException("Unsupported recycle bin record type");
        RecyclableEntity record=entities.find(cls,id,LockModeType.PESSIMISTIC_WRITE);
        if(record==null) throw new BusinessException("Record not found");
        if(record instanceof User user) {
            SecurityUtils.protectUser(user);
            if(SecurityUtils.isSuperAdmin(user)) throw new BusinessException("The super administrator account cannot be deleted");
            if(SecurityUtils.getCurrentUserId().filter(id::equals).isPresent()) throw new BusinessException("You cannot delete or restore your own account");
        }
        return record;
    }
    private String value(Object entity,String method) {
        try { Object result=entity.getClass().getMethod(method).invoke(entity);return result==null?"—":result.toString(); }
        catch(ReflectiveOperationException ignored) { return "—"; }
    }
    private Entry entry(String type,RecyclableEntity record) {
        String name=record instanceof User ? value(record,"getFullName") : record instanceof ProductStaffQuota quota ? (quota.getProduct()==null?"Draft allocation":quota.getProduct().getName())+" / "+(quota.getUser()==null?"Unassigned":quota.getUser().getFullName()) : value(record,"getName");
        String code=record instanceof User ? value(record,"getEmployeeCode") : "CUSTOMER".equals(type)?value(record,"getCustomerCode"):"PRODUCT".equals(type)?value(record,"getSku"):value(record,"getCode");
        if(record instanceof com.nbh.erp.delivery.entity.Vehicle vehicle){code=vehicle.getVehicleNumber();name=vehicle.getModel()!=null?vehicle.getModel():"Vehicle draft";}
        if(record instanceof com.nbh.erp.delivery.entity.DeliveryRoute route){code=route.getRouteCode();name=route.getRouteName();}
        if(record instanceof com.nbh.erp.customergroup.entity.CustomerGroup group){code=group.getGroupCode();name=group.getGroupName();}
        if(record instanceof com.nbh.erp.customerrange.entity.CustomerRangeConfig range){code=range.getRangeCode();name=range.getName();}
        if(record instanceof com.nbh.erp.customerrange.entity.CustomerRangeSet rangeSet){
            code=rangeSet.getSetCode();
            name=rangeSet.getName()!=null && !rangeSet.getName().isBlank()
                ? rangeSet.getName()
                : "Customer Range ("+rangeSet.getSetCode()+")";
        }
        return new Entry(type,record.getId(),code==null || "—".equals(code)?String.valueOf(record.getId()):code,name,record.getDeletedAt());
    }
    @Transactional(readOnly=true) public List<Entry> list() {
        List<Entry> result=new ArrayList<>();
        if(SecurityUtils.canEdit("SUPPLIER")) suppliers.getRecycleBin().forEach(s -> result.add(new Entry("SUPPLIER",s.getId(),s.getSupplierCode(),s.getName(),s.getDeletedAt())));
        TYPES.forEach((type,cls)->{if(SecurityUtils.canEdit(permission(type))) entities.createQuery("select e from "+cls.getSimpleName()+" e where e.deletedAt is not null and e.purgedAt is null",cls).getResultList().forEach(record->result.add(entry(type,record)));});
        result.sort(Comparator.comparing(Entry::deletedAt).reversed());return result;
    }
    @Transactional public void delete(String type,Long id) { delete(type,id,null); }
    @Transactional public void delete(String type,Long id,String reason) {
        if("SUPPLIER".equals(type)){authorize(type);suppliers.deleteSupplier(id);return;}
        RecyclableEntity record=locked(type,id);record.requireNotDeleted();
        if(record instanceof com.nbh.erp.customergroup.entity.CustomerGroup) reason=com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
        if(record instanceof com.nbh.erp.customerrange.entity.CustomerRangeConfig range){
            if("RANGE_0".equalsIgnoreCase(range.getRangeCode()) || Integer.valueOf(0).equals(range.getDisplayOrder())){
                throw new BusinessException("Baseline Range 0 cannot be deleted");
            }
            reason=com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
            record.setStatusBeforeDelete(Boolean.TRUE.equals(range.getDraft())?"DRAFT":Boolean.TRUE.equals(record.getIsActive())?"ACTIVE":"INACTIVE");
            range.setStatusReason(reason);
        }
        if(record instanceof com.nbh.erp.customerrange.entity.CustomerRangeSet rangeSet){
            reason=com.nbh.erp.common.dto.StatusChangeRequest.requireReason(reason);
            boolean wasDraft=Boolean.TRUE.equals(rangeSet.getDraft());
            boolean wasActive=!wasDraft && Boolean.TRUE.equals(rangeSet.getIsActive());
            String priorStatus=wasDraft?"DRAFT":wasActive?"ACTIVE":"INACTIVE";
            record.setStatusBeforeDelete(priorStatus);
            rangeSet.setStatusReason(reason);
            if(rangeSet.getTiers()!=null){
                LocalDateTime deletedNow=LocalDateTime.now();
                for(var tier:rangeSet.getTiers()){
                    if(!tier.isDeleted()){
                        tier.setStatusBeforeDelete(priorStatus);
                        tier.setActiveBeforeDelete(tier.getIsActive());
                        tier.setIsActive(false);
                        tier.setDeletedAt(deletedNow);
                        tier.setStatusReason(reason);
                    }
                }
            }
        }
        record.setActiveBeforeDelete(record.getIsActive());
        if(record instanceof com.nbh.erp.delivery.entity.Vehicle vehicle){
            record.setStatusBeforeDelete(vehicle.getStatus());
            vehicle.setStatus("INACTIVE");
            if(reason!=null && !reason.isBlank()){
                String existing=vehicle.getNotes()!=null && !vehicle.getNotes().isBlank()?vehicle.getNotes()+"\n":"";
                vehicle.setNotes(existing+"[Deletion reason: "+reason.trim()+"]");
            }
        }
        if(record instanceof com.nbh.erp.delivery.entity.DeliveryRoute route){record.setStatusBeforeDelete(route.getStatus());route.setStatus("INACTIVE");}
        if(record instanceof com.nbh.erp.customergroup.entity.CustomerGroup group){record.setStatusBeforeDelete(group.getStatus());group.setStatus("INACTIVE");}
        if(record instanceof com.nbh.erp.product.entity.Product product){record.setStatusBeforeDelete(product.getStatus());product.setStatus("INACTIVE");}
        if(record instanceof com.nbh.erp.brand.entity.Brand brand){record.setStatusBeforeDelete(brand.getStatus());brand.setStatus("INACTIVE");}
        if(record instanceof com.nbh.erp.category.entity.Category category){record.setStatusBeforeDelete(category.getStatus());category.setStatus("INACTIVE");}
        if(record instanceof com.nbh.erp.warehouse.entity.Warehouse warehouse){record.setStatusBeforeDelete(warehouse.getStatus());warehouse.setStatus("INACTIVE");}
        if(record instanceof ProductStaffQuota quota){record.setStatusBeforeDelete(quota.getAllocationStatus());quota.setAllocationStatus("INACTIVE");}
        record.setIsActive(false);record.setDeletedAt(LocalDateTime.now());
        if(record instanceof User user) user.setTokenVersion(user.getTokenVersion()+1);
        String auditDetail=reason!=null && !reason.isBlank()?"Moved to global recycle bin. Reason: "+reason.trim():"Moved to global recycle bin";
        audit.log("RECORD_DELETE",type,String.valueOf(id),auditDetail);
    }
    @Transactional public void restore(String type,Long id) {
        if("SUPPLIER".equals(type)){authorize(type);suppliers.restoreSupplier(id);return;}
        RecyclableEntity record=locked(type,id);
        if(!record.isDeleted() || record.getPurgedAt()!=null) throw new BusinessException("Only records in the recycle bin can be restored");
        if(record instanceof ProductStaffQuota quota && Boolean.TRUE.equals(record.getActiveBeforeDelete())) {
            if(quota.getProduct()==null || quota.getUser()==null || !Boolean.TRUE.equals(quota.getProduct().getIsActive()) || !Boolean.TRUE.equals(quota.getUser().getIsActive()) || (quota.getWarehouse()!=null && !Boolean.TRUE.equals(quota.getWarehouse().getIsActive()))) throw new BusinessException("Restore and activate the linked product, employee and warehouse first");
            var available=quota.getWarehouse()!=null?stock.getAvailableStock(quota.getWarehouse().getId(),quota.getProduct().getId()):balances.getTotalEnterpriseStockForProduct(quota.getProduct().getId());
            if(available==null)available=java.math.BigDecimal.ZERO;
            if(quota.getRemainingQuantity().compareTo(available)>0) throw new BusinessException("Not enough available stock to restore this active allocation");
        }
        if(record instanceof com.nbh.erp.customergroup.entity.CustomerGroup group) {
            var members=customerAssignments.lockCustomers(customers.findAllGroupMembers(group.getId()).stream().map(com.nbh.erp.customer.entity.Customer::getId).toList());
            customerAssignments.validateGroup(group.getId(),group.getAssignedStaff()!=null?group.getAssignedStaff().getId():null,members);
            if(Boolean.TRUE.equals(group.getActiveBeforeDelete()) && group.getAssignedStaff()!=null && !com.nbh.erp.customer.service.PosCustomerAccess.canUsePos(group.getAssignedStaff())) throw new BusinessException("Activate and approve the assigned POS staff member before restoring this customer group");
        }
        record.setDeletedAt(null);record.setIsActive(Boolean.TRUE.equals(record.getActiveBeforeDelete()));
        if(record instanceof ProductStaffQuota quota) quota.setAllocationStatus(record.getStatusBeforeDelete());
        if(record instanceof com.nbh.erp.product.entity.Product product)product.setStatus(record.getStatusBeforeDelete());
        if(record instanceof com.nbh.erp.brand.entity.Brand brand)brand.setStatus(record.getStatusBeforeDelete());
        if(record instanceof com.nbh.erp.category.entity.Category category)category.setStatus(record.getStatusBeforeDelete());
        if(record instanceof com.nbh.erp.warehouse.entity.Warehouse warehouse)warehouse.setStatus(record.getStatusBeforeDelete());
        if(record instanceof com.nbh.erp.delivery.entity.DeliveryRoute route)route.setStatus(record.getStatusBeforeDelete()!=null?record.getStatusBeforeDelete():(Boolean.TRUE.equals(record.getActiveBeforeDelete())?"ACTIVE":"INACTIVE"));
        if(record instanceof com.nbh.erp.customergroup.entity.CustomerGroup group)group.setStatus(record.getStatusBeforeDelete()!=null?record.getStatusBeforeDelete():(Boolean.TRUE.equals(record.getActiveBeforeDelete())?"ACTIVE":"INACTIVE"));
        if(record instanceof com.nbh.erp.customerrange.entity.CustomerRangeConfig range){
            if("DRAFT".equalsIgnoreCase(record.getStatusBeforeDelete())){range.setDraft(true);range.setIsActive(false);}
            range.setStatusReason(null);
        }
        if(record instanceof com.nbh.erp.customerrange.entity.CustomerRangeSet rangeSet){
            boolean wasDraft="DRAFT".equalsIgnoreCase(record.getStatusBeforeDelete());
            Long activeOthers=entities.createQuery("select count(s) from CustomerRangeSet s where s.isActive = true and s.deletedAt is null and s.id <> :id",Long.class)
                    .setParameter("id",rangeSet.getId()).getSingleResult();
            boolean restoreActive=!wasDraft && Boolean.TRUE.equals(record.getActiveBeforeDelete()) && activeOthers!=null && activeOthers==0L;
            rangeSet.setDraft(wasDraft);
            record.setIsActive(restoreActive);
            rangeSet.setStatusReason(null);
            if(rangeSet.getTiers()!=null){
                for(var tier:rangeSet.getTiers()){
                    if(tier.isDeleted() && tier.getPurgedAt()==null){
                        tier.setDeletedAt(null);
                        tier.setDraft(wasDraft);
                        tier.setIsActive(restoreActive);
                        tier.setActiveBeforeDelete(null);
                        tier.setStatusBeforeDelete(null);
                        tier.setStatusReason(null);
                    }
                }
            }
        }
        if(record instanceof com.nbh.erp.delivery.entity.Vehicle vehicle)vehicle.setStatus(record.getStatusBeforeDelete());
        record.setActiveBeforeDelete(null);record.setStatusBeforeDelete(null);
        if(record instanceof User user) user.setTokenVersion(user.getTokenVersion()+1);
        audit.log("RECORD_RESTORE",type,String.valueOf(id),"Restored from global recycle bin");
    }
    @Transactional public void purge(String type,Long id) {
        if("SUPPLIER".equals(type)){authorize(type);suppliers.permanentlyDeleteSupplier(id);return;}
        RecyclableEntity record=locked(type,id);
        if(!record.isDeleted() || record.getPurgedAt()!=null) throw new BusinessException("Only records in the recycle bin can be permanently deleted");
        record.setPurgedAt(LocalDateTime.now());record.setActiveBeforeDelete(null);record.setStatusBeforeDelete(null);
        if(record instanceof com.nbh.erp.delivery.entity.Vehicle vehicle)vehicle.setNotes(null);
        if(record instanceof com.nbh.erp.delivery.entity.DeliveryRoute route)route.setDescription(null);
        if(record instanceof com.nbh.erp.customergroup.entity.CustomerGroup group){group.setDescription(null);group.setStatusReason(null);group.setAssignedStaff(null);}
        if(record instanceof com.nbh.erp.customerrange.entity.CustomerRangeConfig range){range.setDescription(null);range.setStatusReason(null);}
        if(record instanceof com.nbh.erp.customerrange.entity.CustomerRangeSet rangeSet){
            rangeSet.setStatusReason(null);
            if(rangeSet.getTiers()!=null){
                LocalDateTime purgedNow=LocalDateTime.now();
                for(var tier:rangeSet.getTiers()){
                    tier.setPurgedAt(purgedNow);
                    tier.setDescription(null);
                    tier.setStatusReason(null);
                    tier.setActiveBeforeDelete(null);
                    tier.setStatusBeforeDelete(null);
                }
            }
        }
        if(record instanceof com.nbh.erp.customer.entity.Customer customer){customer.setContactPerson(null);customer.setEmail(null);customer.setPhone(null);customer.setAddress(null);}
        if(record instanceof com.nbh.erp.warehouse.entity.Warehouse warehouse){warehouse.setContactPerson(null);warehouse.setPhone(null);warehouse.setAddress(null);warehouse.setRemarks(null);}
        if(record instanceof com.nbh.erp.brand.entity.Brand brand)brand.setDescription(null);
        if(record instanceof com.nbh.erp.category.entity.Category category)category.setDescription(null);
        if(record instanceof ProductStaffQuota allocation)allocation.setNotes(null);
        if(record instanceof com.nbh.erp.product.entity.Product product)product.setDescription(null);
        if(record instanceof User user){user.setPhone(null);user.setEmail("deleted-"+user.getId()+"@deleted.invalid");user.setPassword(java.util.UUID.randomUUID().toString());user.getRoles().clear();user.setTokenVersion(user.getTokenVersion()+1);}
        audit.log("RECORD_PURGE",type,String.valueOf(id),"Permanently removed; historical references retained");
    }
}
