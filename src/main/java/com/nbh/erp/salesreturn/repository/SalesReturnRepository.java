package com.nbh.erp.salesreturn.repository;

import com.nbh.erp.salesreturn.entity.SalesReturn;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface SalesReturnRepository extends JpaRepository<SalesReturn, Long> {
    java.util.List<SalesReturn> findByCustomerIdOrderByIdDesc(Long customerId);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from SalesReturn r where r.id=:id")
    Optional<SalesReturn> findByIdForUpdate(@Param("id") Long id);
    @Query("select distinct r from SalesReturn r join r.items i left join r.rejectedDelivery handBack where r.status not in ('CANCELLED','CANCELED','DRAFT') and i.conditionType='REJECTED' and r.customer.id in :customers and (handBack is null or handBack.status='CANCELLED') order by r.id")
    java.util.List<SalesReturn> pendingRejected(@Param("customers") java.util.Collection<Long> customers);
    java.util.List<SalesReturn> findByRejectedDeliveryIdOrderByIdAsc(Long id);
    java.util.List<SalesReturn> findByDeliveryIdOrderByIdAsc(Long deliveryId);

    @Query("select distinct r from SalesReturn r left join fetch r.items where r.status in ('COMPLETED','APPROVED','GOOD_RETURN','DAMAGED','DEDUCTED_FROM_INVOICE','APPLIED_TO_INVOICE','PARTIALLY_APPLIED_TO_INVOICE') and r.returnDate between :start and :end")
    java.util.List<SalesReturn> findCompletedForPerformance(@Param("start") java.time.LocalDate start,@Param("end") java.time.LocalDate end);

    @Query("select r from SalesReturn r where r.customer.id=:customerId and r.status in ('COMPLETED','APPROVED','GOOD_RETURN','DAMAGED','DEDUCTED_FROM_INVOICE','APPLIED_TO_INVOICE','PARTIALLY_APPLIED_TO_INVOICE') and r.returnDate between :start and :end order by r.returnDate,r.id")
    java.util.List<SalesReturn> findCustomerCompletedBetween(@Param("customerId") Long customerId,@Param("start") java.time.LocalDate start,@Param("end") java.time.LocalDate end);

    Optional<SalesReturn> findByReturnNumber(String returnNumber);
    java.util.List<SalesReturn> findByBatchReferenceOrderByIdAsc(String batchReference);
    java.util.List<SalesReturn> findBySubmissionReferenceOrderByIdAsc(String submissionReference);
    @Query("select distinct sr from SalesReturn sr left join fetch sr.items item where sr.customer.id=:customerId and sr.status='DRAFT' and sr.deliveryId is null and (:excludeDraftId is null or sr.id <> :excludeDraftId) order by sr.id asc")
    java.util.List<SalesReturn> findActiveCustomerDrafts(@Param("customerId") Long customerId, @Param("excludeDraftId") Long excludeDraftId);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select line from SalesReturnItem line join line.salesReturn r where line.invoiceItemId=:lineId and r.status in ('COMPLETED','APPROVED','GOOD_RETURN','DAMAGED','DEDUCTED_FROM_INVOICE','APPLIED_TO_INVOICE','PARTIALLY_APPLIED_TO_INVOICE') and line.conditionType <> 'REJECTED'")
    java.util.List<com.nbh.erp.salesreturn.entity.SalesReturnItem> lockReturnedItems(@Param("lineId") Long lineId);

    @Query("select coalesce(sum(i.quantity),0) from SalesReturnItem i where i.invoiceItemId=:lineId and i.salesReturn.status in ('COMPLETED','APPROVED','GOOD_RETURN','DAMAGED','DEDUCTED_FROM_INVOICE','APPLIED_TO_INVOICE','PARTIALLY_APPLIED_TO_INVOICE') and i.conditionType <> 'REJECTED'")
    java.math.BigDecimal returnedQuantity(@Param("lineId") Long lineId);

    @Query("SELECT COALESCE(SUM(sr.totalAmount), 0) FROM SalesReturn sr WHERE sr.customer.id = :customerId AND sr.status in ('COMPLETED','APPROVED','GOOD_RETURN','DAMAGED','DEDUCTED_FROM_INVOICE','APPLIED_TO_INVOICE','PARTIALLY_APPLIED_TO_INVOICE') AND (:startDate IS NULL OR sr.returnDate >= :startDate) AND (:endDate IS NULL OR sr.returnDate <= :endDate)")
    java.math.BigDecimal getCustomerReturnsBetween(@Param("customerId") Long customerId, @Param("startDate") java.time.LocalDate startDate, @Param("endDate") java.time.LocalDate endDate);


    @Query("SELECT sr FROM SalesReturn sr LEFT JOIN sr.invoice inv WHERE sr.customer.isActive = true AND " +
            "(sr.batchReference is null or sr.id = (select min(part.id) from SalesReturn part where part.batchReference=sr.batchReference)) AND " +
            "(:warehouseId IS NULL OR sr.warehouse.id = :warehouseId) AND " +
            "(:customerId IS NULL OR sr.customer.id = :customerId) AND " +
            "(:status IS NULL OR :status = '' OR :status = 'ALL' OR sr.status = :status) AND " +
            "(:query IS NULL OR :query = '' OR LOWER(sr.returnNumber) LIKE LOWER(CONCAT('%', :query, '%')) " +
            "OR (inv IS NOT NULL AND LOWER(inv.invoiceNumber) LIKE LOWER(CONCAT('%', :query, '%'))))")
    Page<SalesReturn> searchSalesReturns(
            @Param("warehouseId") Long warehouseId,
            @Param("customerId") Long customerId,
            @Param("status") String status,
            @Param("query") String query,
            Pageable pageable
    );
}
