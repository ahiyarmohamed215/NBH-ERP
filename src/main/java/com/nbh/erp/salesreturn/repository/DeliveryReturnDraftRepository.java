package com.nbh.erp.salesreturn.repository;
import com.nbh.erp.salesreturn.entity.DeliveryReturnDraft;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.*;
public interface DeliveryReturnDraftRepository extends JpaRepository<DeliveryReturnDraft,Long> {
    @org.springframework.data.jpa.repository.Query("select d from DeliveryReturnDraft d where size(d.lines)>0 and exists (select t.id from Delivery t where t.id=d.deliveryId and t.status in ('IN_TRANSIT','DELIVERED')) order by d.updatedAt desc")
    List<DeliveryReturnDraft> findOpenDrafts();
    Optional<DeliveryReturnDraft> findByDeliveryIdAndCustomerId(Long deliveryId,Long customerId);
    List<DeliveryReturnDraft> findByDeliveryIdOrderByIdAsc(Long deliveryId);
}
