package com.nbh.erp.sales.repository;

import com.nbh.erp.sales.entity.PosCartReservation;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface PosCartReservationRepository extends JpaRepository<PosCartReservation, Long> {

    interface SessionKeyView {
        Long getUserId();
        Long getWarehouseId();
        Long getProductId();
    }

    interface StockKeyView {
        Long getWarehouseId();
        Long getProductId();
    }

    interface ActiveAllocationView {
        String getSessionId();
        Long getWarehouseId();
        Long getProductId();
        BigDecimal getQuantity();
    }

    @Query("SELECT r.user.id AS userId, r.warehouse.id AS warehouseId, r.product.id AS productId " +
            "FROM PosCartReservation r WHERE r.sessionId = :sessionId")
    List<SessionKeyView> findSessionKeys(@Param("sessionId") String sessionId);

    @Query("SELECT DISTINCT r.warehouse.id AS warehouseId, r.product.id AS productId " +
            "FROM PosCartReservation r WHERE r.user.id = :userId")
    List<StockKeyView> findUserStockKeys(@Param("userId") Long userId);

    @Query("SELECT DISTINCT r.warehouse.id AS warehouseId, r.product.id AS productId " +
            "FROM PosCartReservation r WHERE r.expiresAt <= :now")
    List<StockKeyView> findExpiredStockKeys(@Param("now") LocalDateTime now);

    @Query("SELECT r.sessionId AS sessionId, r.warehouse.id AS warehouseId, r.product.id AS productId, r.quantity AS quantity " +
            "FROM PosCartReservation r WHERE r.user.id = :userId AND r.expiresAt > :now")
    List<ActiveAllocationView> findActiveByUserId(@Param("userId") Long userId, @Param("now") LocalDateTime now);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM PosCartReservation r " +
            "WHERE r.warehouse.id = :warehouseId AND r.product.id = :productId AND r.expiresAt <= :now " +
            "ORDER BY r.id ASC")
    List<PosCartReservation> lockExpiredForKey(
            @Param("warehouseId") Long warehouseId,
            @Param("productId") Long productId,
            @Param("now") LocalDateTime now
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM PosCartReservation r " +
            "WHERE r.sessionId = :sessionId AND r.warehouse.id = :warehouseId AND r.product.id = :productId")
    Optional<PosCartReservation> lockBySessionAndKey(
            @Param("sessionId") String sessionId,
            @Param("warehouseId") Long warehouseId,
            @Param("productId") Long productId
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM PosCartReservation r " +
            "WHERE r.user.id = :userId AND r.warehouse.id = :warehouseId AND r.product.id = :productId " +
            "ORDER BY r.id ASC")
    List<PosCartReservation> lockByUserAndKey(
            @Param("userId") Long userId,
            @Param("warehouseId") Long warehouseId,
            @Param("productId") Long productId
    );
}
