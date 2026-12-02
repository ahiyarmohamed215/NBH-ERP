package com.nbh.erp.delivery.repository;

import com.nbh.erp.delivery.entity.Vehicle;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface VehicleRepository extends com.nbh.erp.common.repository.RecyclableRepository<Vehicle> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select e from Vehicle e where e.id = :id and e.deletedAt is null")
    java.util.Optional<Vehicle> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.Query("select count(d) from Delivery d where d.vehicle.id=:vehicleId and d.status in ('SCHEDULED','RESCHEDULED','IN_TRANSIT')")
    long activeDeliveryCount(@org.springframework.data.repository.query.Param("vehicleId") Long vehicleId);

    @org.springframework.data.jpa.repository.Query("select count(d) > 0 from Delivery d where d.vehicle.id=:vehicleId and d.status = 'IN_TRANSIT'")
    boolean hasInTransitDelivery(@org.springframework.data.repository.query.Param("vehicleId") Long vehicleId);

    @org.springframework.data.jpa.repository.Query("select count(d) from Delivery d where d.vehicle.id=:vehicleId and d.id<>:excludeId and d.status in ('SCHEDULED','RESCHEDULED','IN_TRANSIT')")
    long activeDeliveryCountExcluding(@org.springframework.data.repository.query.Param("vehicleId") Long vehicleId, @org.springframework.data.repository.query.Param("excludeId") Long excludeId);

    Optional<Vehicle> findByVehicleNumber(String vehicleNumber);
    boolean existsByVehicleNumber(String vehicleNumber);
    List<Vehicle> findByIsActiveTrue();
    List<Vehicle> findByStatusAndIsActiveTrue(String status);
}
