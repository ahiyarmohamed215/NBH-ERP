package com.nbh.erp.customerrange.repository;

import com.nbh.erp.customerrange.entity.CustomerRangeSet;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CustomerRangeSetRepository extends JpaRepository<CustomerRangeSet, Long> {

    List<CustomerRangeSet> findAllByDeletedAtIsNullOrderByIsActiveDescCreatedAtDesc();

    Optional<CustomerRangeSet> findFirstByIsActiveTrueAndDeletedAtIsNull();

    boolean existsBySetCode(String setCode);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM CustomerRangeSet s WHERE s.deletedAt IS NULL")
    List<CustomerRangeSet> findAllActiveOrInactiveForUpdate();
}
