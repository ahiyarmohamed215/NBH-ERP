package com.nbh.erp.payment.repository;
import com.nbh.erp.payment.entity.PaymentAllocation;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
public interface PaymentAllocationRepository extends JpaRepository<PaymentAllocation,Long> {
 @org.springframework.data.jpa.repository.Query("select coalesce(sum(a.amount),0) from PaymentAllocation a where a.payment.customer.id=:customerId and a.payment.paymentType='ADVANCE' and a.payment.status='COMPLETED' and a.reversed=false and a.payment.paymentMethod<>'CREDIT_NOTE' and (a.payment.notes is null or a.payment.notes not like 'Advance deposit credited from Sales Return%')")
 java.math.BigDecimal usedAdvances(@org.springframework.data.repository.query.Param("customerId") Long customerId);
 @org.springframework.data.jpa.repository.Query("select coalesce(sum(a.amount),0) from PaymentAllocation a where a.invoice.id=:invoiceId and a.payment.paymentType='ADVANCE' and a.payment.status='COMPLETED' and a.reversed=false")
 java.math.BigDecimal advanceAppliedToInvoice(@org.springframework.data.repository.query.Param("invoiceId") Long invoiceId);
 List<PaymentAllocation> findByPaymentIdAndReversedFalse(Long id);
}
