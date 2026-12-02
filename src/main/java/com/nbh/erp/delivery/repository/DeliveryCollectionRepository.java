package com.nbh.erp.delivery.repository;

import com.nbh.erp.delivery.entity.DeliveryCollection;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface DeliveryCollectionRepository extends JpaRepository<DeliveryCollection, Long> {
    List<DeliveryCollection> findByDeliveryIdOrderByIdAsc(Long deliveryId);
    List<DeliveryCollection> findByDeliveryIdAndInvoiceId(Long deliveryId, Long invoiceId);
    Optional<DeliveryCollection> findByIdAndDeliveryId(Long id, Long deliveryId);
    boolean existsByDeliveryId(Long deliveryId);
}
