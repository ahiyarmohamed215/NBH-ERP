package com.nbh.erp.payment.repository;

import com.nbh.erp.payment.entity.Payment;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Repository
public interface PaymentRepository extends JpaRepository<Payment, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select e from Payment e where e.id = :id")
    java.util.Optional<Payment> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);


    Optional<Payment> findByPaymentNumber(String paymentNumber);

    List<Payment> findByInvoiceId(Long invoiceId);

    List<Payment> findByInvoiceIdAndPaymentTypeAndStatusOrderByIdAsc(Long invoiceId, String paymentType, String status);

    List<Payment> findByCustomerId(Long customerId);
    List<Payment> findBySourceInvoiceIdAndPaymentTypeAndStatus(Long sourceInvoiceId, String paymentType, String status);
    List<Payment> findBySourceInvoiceIdAndPaymentTypeAndStatusOrderByIdAsc(Long sourceInvoiceId, String paymentType, String status);

    @Query("SELECT p FROM Payment p " +
           "LEFT JOIN p.customer c " +
           "LEFT JOIN p.invoice i " +
           "WHERE c.isActive = true AND (:customerId IS NULL OR c.id = :customerId) " +
           "AND (:invoiceId IS NULL OR i.id = :invoiceId) " +
           "AND (:paymentType IS NULL OR p.paymentType = :paymentType) " +
           "AND (:paymentMethod IS NULL OR p.paymentMethod = :paymentMethod) " +
           "AND (:status IS NULL OR p.status = :status) " +
           "AND (:startDate IS NULL OR p.paymentDate >= :startDate) " +
           "AND (:endDate IS NULL OR p.paymentDate <= :endDate) " +
           "AND (:query IS NULL OR (" +
           "   LOWER(p.paymentNumber) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "   LOWER(c.name) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "   LOWER(i.invoiceNumber) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "   LOWER(p.referenceNumber) LIKE LOWER(CONCAT('%', :query, '%'))" +
           ")) " +
           "ORDER BY p.paymentDate DESC, p.id DESC")
    Page<Payment> searchPayments(
            @Param("customerId") Long customerId,
            @Param("invoiceId") Long invoiceId,
            @Param("paymentType") String paymentType,
            @Param("paymentMethod") String paymentMethod,
            @Param("status") String status,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate,
            @Param("query") String query,
            Pageable pageable
    );
    @Query("select coalesce(sum(p.amount),0) from Payment p where p.customer.id=:customerId and p.paymentType='ADVANCE' and p.status='COMPLETED' and p.paymentMethod<>'CREDIT_NOTE' and (p.notes is null or p.notes not like 'Advance deposit credited from Sales Return%')")
    java.math.BigDecimal totalAdvances(@Param("customerId") Long customerId);

    @Query("select coalesce(sum(p.amount),0) from Payment p where p.sourceInvoice.id=:invoiceId and p.paymentType='ADVANCE' and p.status='COMPLETED' and p.paymentMethod<>'CREDIT_NOTE'")
    java.math.BigDecimal sumCashAdvanceFromInvoice(@Param("invoiceId") Long invoiceId);

    @Query("select p from Payment p where p.customer.id=:customerId and p.carriedToInvoiceId is null and p.paymentType='ADVANCE' and p.status='COMPLETED' and p.paymentMethod<>'CREDIT_NOTE' and (p.notes is null or p.notes not like 'Advance deposit credited from Sales Return%') order by p.paymentDate asc, p.id asc")
    List<Payment> findUnassignedAdvancesForCustomer(@Param("customerId") Long customerId);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Payment p where p.customer.id=:customerId and p.carriedToInvoiceId is null and p.paymentType='ADVANCE' and p.status='COMPLETED' and p.paymentMethod<>'CREDIT_NOTE' and (p.notes is null or p.notes not like 'Advance deposit credited from Sales Return%') order by p.paymentDate asc, p.id asc")
    List<Payment> lockUnassignedAdvancesForCustomer(@Param("customerId") Long customerId);

    List<Payment> findByCarriedToInvoiceId(Long carriedToInvoiceId);

    @Query("select coalesce(sum(p.amount),0) from Payment p " +
           "where p.customer.isActive=true and p.carriedToInvoiceId is null " +
           "and p.paymentType='ADVANCE' and p.status='COMPLETED' " +
           "and p.paymentMethod<>'CREDIT_NOTE' " +
           "and (p.notes is null or p.notes not like 'Advance deposit credited from Sales Return%')")
    java.math.BigDecimal getTotalUnassignedAdvanceBalance();

}
