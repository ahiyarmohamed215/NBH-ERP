package com.nbh.erp.delivery.repository;

import com.nbh.erp.delivery.entity.DeliveryInvoiceOutcome;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface DeliveryInvoiceOutcomeRepository extends JpaRepository<DeliveryInvoiceOutcome, Long> {
    List<DeliveryInvoiceOutcome> findByDeliveryId(Long deliveryId);
    Optional<DeliveryInvoiceOutcome> findByDeliveryIdAndInvoiceId(Long deliveryId, Long invoiceId);
}
