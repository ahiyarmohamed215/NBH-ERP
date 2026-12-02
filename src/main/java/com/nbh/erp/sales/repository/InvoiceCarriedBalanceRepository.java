package com.nbh.erp.sales.repository;

import com.nbh.erp.sales.entity.InvoiceCarriedBalance;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface InvoiceCarriedBalanceRepository extends JpaRepository<InvoiceCarriedBalance, Long> {
    boolean existsByTargetInvoiceId(Long targetInvoiceId);

    List<InvoiceCarriedBalance> findByTargetInvoiceIdOrderByIdAsc(Long targetInvoiceId);

    void deleteByTargetInvoiceId(Long targetInvoiceId);
}
