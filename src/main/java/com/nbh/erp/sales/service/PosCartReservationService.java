package com.nbh.erp.sales.service;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.common.exception.InsufficientStockException;
import com.nbh.erp.common.exception.ResourceNotFoundException;
import com.nbh.erp.inventory.entity.StockBalance;
import com.nbh.erp.inventory.repository.StockBalanceRepository;
import com.nbh.erp.product.entity.Product;
import com.nbh.erp.product.repository.ProductRepository;
import com.nbh.erp.sales.entity.PosCartReservation;
import com.nbh.erp.sales.repository.PosCartReservationRepository;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.warehouse.entity.Warehouse;
import com.nbh.erp.warehouse.repository.WarehouseRepository;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Holds temporary, first-come-first-served stock reservations while a sales rep builds an unsaved POS table.
 * Shares {@link StockBalance#getReservedQuantity()} so every ERP read and write sees the live availability immediately.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PosCartReservationService {

    private static final Pattern SESSION_ID_PATTERN = Pattern.compile("^[A-Za-z0-9_-]{8,64}$");
    private static final int MAX_CART_LINES = 500;

    private final PosCartReservationRepository reservationRepository;
    private final StockBalanceRepository stockBalanceRepository;
    private final WarehouseRepository warehouseRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;
    private final PosAllocationService posAllocations;
    private final Clock clock;

    @Value("${app.pos.cart-reservation-ttl-minutes:5}")
    private long ttlMinutes = 5L;

    public record StockKey(Long warehouseId, Long productId) implements Comparable<StockKey> {
        @Override
        public int compareTo(StockKey other) {
            int cmp = warehouseId.compareTo(other.warehouseId);
            return cmp != 0 ? cmp : productId.compareTo(other.productId);
        }
    }

    public record CartLine(
            @NotNull(message = "Warehouse ID is required") Long warehouseId,
            @NotNull(message = "Product ID is required") Long productId,
            @NotNull(message = "Quantity is required") @Positive(message = "Quantity must be greater than zero") BigDecimal quantity
    ) {}

    public record BalanceSnapshot(
            Long warehouseId,
            Long productId,
            BigDecimal quantity,
            BigDecimal reservedQuantity,
            BigDecimal availableQuantity
    ) {}

    public record SyncResponse(
            String sessionId,
            List<CartLine> items,
            List<BalanceSnapshot> balances,
            LocalDateTime expiresAt
    ) {}

    public record HeartbeatResponse(
            boolean active,
            LocalDateTime expiresAt
    ) {}

    private Duration ttl() {
        return Duration.ofMinutes(Math.max(1L, ttlMinutes));
    }

    private String normalizeSessionId(String rawSessionId) {
        if (rawSessionId == null || !SESSION_ID_PATTERN.matcher(rawSessionId.trim()).matches()) {
            throw new BusinessException("Invalid POS cart session identifier");
        }
        return rawSessionId.trim();
    }

    private User lockCurrentUser() {
        Long userId = SecurityUtils.getCurrentUserId()
                .orElseGet(() -> SecurityUtils.getCurrentUsername()
                        .flatMap(userRepository::findByUsername)
                        .map(User::getId)
                        .orElse(null));
        if (userId == null) {
            throw new AccessDeniedException("Authentication required to reserve POS stock");
        }
        return userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
    }

    private void assertSessionOwnership(List<PosCartReservationRepository.SessionKeyView> keys, Long userId) {
        for (var row : keys) {
            if (!Objects.equals(row.getUserId(), userId)) {
                throw new AccessDeniedException("POS cart session belongs to another user");
            }
        }
    }

    private static BigDecimal safe(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }

    private void purgeExpiredLocked(StockBalance balance, Long warehouseId, Long productId, LocalDateTime now) {
        List<PosCartReservation> expired = reservationRepository.lockExpiredForKey(warehouseId, productId, now);
        if (expired.isEmpty()) return;
        BigDecimal released = BigDecimal.ZERO;
        for (PosCartReservation row : expired) {
            released = released.add(safe(row.getQuantity()));
        }
        BigDecimal nextReserved = safe(balance.getReservedQuantity()).subtract(released);
        if (nextReserved.signum() < 0) {
            throw new IllegalStateException("Stock reservation is inconsistent");
        }
        reservationRepository.deleteAll(expired);
        reservationRepository.flush();
        balance.setReservedQuantity(nextReserved);
        stockBalanceRepository.save(balance);
    }

    private InsufficientStockException buildInsufficientStock(
            Warehouse warehouse,
            Product product,
            BigDecimal available,
            BigDecimal requestedDelta,
            BigDecimal alreadyInCart
    ) {
        BigDecimal cleanAvailable = available.max(BigDecimal.ZERO);
        String qty = InsufficientStockException.formatQty(cleanAvailable);
        String unitWord = cleanAvailable.compareTo(BigDecimal.ONE) == 0 ? "unit" : "units";
        String message = alreadyInCart.signum() > 0
                ? String.format("Only %s more %s of '%s' available in %s (%s already in your bill).",
                        qty, unitWord, product.getName(), warehouse.getName(), InsufficientStockException.formatQty(alreadyInCart))
                : String.format("Only %s %s of '%s' available in %s.",
                        qty, unitWord, product.getName(), warehouse.getName());
        return new InsufficientStockException(message, product.getId(), warehouse.getId(), cleanAvailable, requestedDelta);
    }

    private BalanceSnapshot snapshot(StockBalance balance) {
        return new BalanceSnapshot(
                balance.getWarehouse().getId(),
                balance.getProduct().getId(),
                safe(balance.getQuantity()),
                safe(balance.getReservedQuantity()),
                balance.getAvailableQuantity()
        );
    }

    @Transactional
    public SyncResponse sync(String rawSessionId, List<CartLine> rawItems) {
        String sessionId = normalizeSessionId(rawSessionId);
        List<CartLine> incoming = rawItems == null ? List.of() : rawItems;
        if (incoming.size() > MAX_CART_LINES) {
            throw new BusinessException("POS bill exceeds the maximum supported number of lines");
        }

        User user = lockCurrentUser();
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime expiresAt = now.plus(ttl());

        Map<StockKey, BigDecimal> requested = new TreeMap<>();
        Map<Long, Warehouse> warehouses = new HashMap<>();
        Map<Long, Product> products = new HashMap<>();
        for (CartLine line : incoming) {
            if (line == null || line.warehouseId() == null || line.productId() == null
                    || line.quantity() == null || line.quantity().signum() <= 0
                    || line.quantity().stripTrailingZeros().scale() > 2) {
                throw new BusinessException("Active warehouse, product, and positive quantity (up to 2 decimals) are required");
            }
            Warehouse warehouse = warehouses.computeIfAbsent(line.warehouseId(), id -> {
                Warehouse found = warehouseRepository.findById(id)
                        .orElseThrow(() -> new BusinessException("Unknown warehouse"));
                if (!Boolean.TRUE.equals(found.getIsActive())) {
                    throw new BusinessException("Choose an active warehouse");
                }
                return found;
            });
            Product product = products.computeIfAbsent(line.productId(), id -> {
                Product found = productRepository.findById(id)
                        .orElseThrow(() -> new ResourceNotFoundException("Product", "id", id));
                if (!Boolean.TRUE.equals(found.getIsActive()) || found.isDeleted()) {
                    throw new BusinessException("Choose an active product");
                }
                return found;
            });
            requested.merge(new StockKey(warehouse.getId(), product.getId()), line.quantity(), BigDecimal::add);
        }

        var existingKeys = reservationRepository.findSessionKeys(sessionId);
        assertSessionOwnership(existingKeys, user.getId());

        var allocationItems = requested.entrySet().stream()
                .map(entry -> new PosAllocationService.ItemQuantity(entry.getKey().warehouseId(), entry.getKey().productId(), entry.getValue()))
                .toList();
        posAllocations.validateLockedStaffItems(user, allocationItems, sessionId);

        SortedSet<StockKey> allKeys = new TreeSet<>(requested.keySet());
        for (var row : existingKeys) {
            allKeys.add(new StockKey(row.getWarehouseId(), row.getProductId()));
        }

        List<BalanceSnapshot> balances = new ArrayList<>(allKeys.size());
        List<CartLine> confirmedItems = new ArrayList<>(requested.size());

        for (StockKey key : allKeys) {
            BigDecimal targetQty = requested.getOrDefault(key, BigDecimal.ZERO);
            StockBalance balance = stockBalanceRepository
                    .findByWarehouseIdAndProductIdForUpdate(key.warehouseId(), key.productId())
                    .orElse(null);

            if (balance == null) {
                if (targetQty.signum() > 0) {
                    throw buildInsufficientStock(
                            warehouses.get(key.warehouseId()),
                            products.get(key.productId()),
                            BigDecimal.ZERO,
                            targetQty,
                            BigDecimal.ZERO
                    );
                }
                continue;
            }

            purgeExpiredLocked(balance, key.warehouseId(), key.productId(), now);

            PosCartReservation currentRow = reservationRepository
                    .lockBySessionAndKey(sessionId, key.warehouseId(), key.productId())
                    .orElse(null);
            BigDecimal previousQty = currentRow != null ? safe(currentRow.getQuantity()) : BigDecimal.ZERO;
            BigDecimal delta = targetQty.subtract(previousQty);

            if (delta.signum() > 0) {
                BigDecimal available = balance.getAvailableQuantity();
                if (available.compareTo(delta) < 0) {
                    throw buildInsufficientStock(
                            warehouses.get(key.warehouseId()),
                            products.get(key.productId()),
                            available,
                            delta,
                            previousQty
                    );
                }
            }

            if (delta.signum() != 0) {
                BigDecimal nextReserved = safe(balance.getReservedQuantity()).add(delta);
                if (nextReserved.signum() < 0) {
                    throw new IllegalStateException("Stock reservation is inconsistent");
                }
                balance.setReservedQuantity(nextReserved);
                stockBalanceRepository.save(balance);
            }

            if (targetQty.signum() > 0) {
                if (currentRow == null) {
                    currentRow = PosCartReservation.builder()
                            .sessionId(sessionId)
                            .user(user)
                            .username(user.getUsername())
                            .warehouse(balance.getWarehouse())
                            .product(balance.getProduct())
                            .quantity(targetQty)
                            .expiresAt(expiresAt)
                            .createdAt(now)
                            .updatedAt(now)
                            .build();
                } else {
                    currentRow.setQuantity(targetQty);
                    currentRow.setExpiresAt(expiresAt);
                    currentRow.setUpdatedAt(now);
                }
                reservationRepository.save(currentRow);
                confirmedItems.add(new CartLine(key.warehouseId(), key.productId(), targetQty));
            } else if (currentRow != null) {
                reservationRepository.delete(currentRow);
            }

            balances.add(snapshot(balance));
        }

        reservationRepository.flush();
        stockBalanceRepository.flush();
        return new SyncResponse(sessionId, confirmedItems, balances, confirmedItems.isEmpty() ? null : expiresAt);
    }

    @Transactional
    public HeartbeatResponse heartbeat(String rawSessionId) {
        String sessionId = normalizeSessionId(rawSessionId);
        User user = lockCurrentUser();
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime expiresAt = now.plus(ttl());

        var existingKeys = reservationRepository.findSessionKeys(sessionId);
        assertSessionOwnership(existingKeys, user.getId());
        if (existingKeys.isEmpty()) {
            return new HeartbeatResponse(false, null);
        }

        SortedSet<StockKey> allKeys = new TreeSet<>();
        for (var row : existingKeys) {
            allKeys.add(new StockKey(row.getWarehouseId(), row.getProductId()));
        }

        boolean active = false;
        for (StockKey key : allKeys) {
            StockBalance balance = stockBalanceRepository
                    .findByWarehouseIdAndProductIdForUpdate(key.warehouseId(), key.productId())
                    .orElse(null);
            if (balance == null) continue;
            purgeExpiredLocked(balance, key.warehouseId(), key.productId(), now);
            PosCartReservation row = reservationRepository
                    .lockBySessionAndKey(sessionId, key.warehouseId(), key.productId())
                    .orElse(null);
            if (row != null) {
                row.setExpiresAt(expiresAt);
                row.setUpdatedAt(now);
                reservationRepository.save(row);
                active = true;
            }
        }
        reservationRepository.flush();
        stockBalanceRepository.flush();
        return new HeartbeatResponse(active, active ? expiresAt : null);
    }

    @Transactional
    public SyncResponse release(String rawSessionId) {
        String sessionId = normalizeSessionId(rawSessionId);
        User user = lockCurrentUser();
        List<BalanceSnapshot> balances = releaseSessionInternal(sessionId, user.getId(), List.of());
        return new SyncResponse(sessionId, List.of(), balances, null);
    }

    /**
     * Locks every affected stock row in sorted order, clears expired temporary holds on those rows,
     * and releases the caller's own cart session inside the caller's invoice save transaction so the
     * invoice immediately takes over the exact same reservation without opening a window to other reps.
     * Callers passing a non-blank {@code rawSessionId} must already hold the lock on {@code currentUserId}.
     */
    public void prepareForInvoice(String rawSessionId, Long currentUserId, Collection<StockKey> invoiceKeys) {
        String sessionId = rawSessionId == null || rawSessionId.isBlank() ? null : normalizeSessionId(rawSessionId);
        if (sessionId != null && currentUserId == null) {
            throw new AccessDeniedException("Authentication required to consume POS cart reservations");
        }
        releaseSessionInternal(sessionId, currentUserId, invoiceKeys == null ? List.of() : invoiceKeys);
    }

    private List<BalanceSnapshot> releaseSessionInternal(String sessionId, Long userId, Collection<StockKey> extraKeys) {
        LocalDateTime now = LocalDateTime.now(clock);
        SortedSet<StockKey> allKeys = new TreeSet<>(extraKeys);
        if (sessionId != null) {
            var existingKeys = reservationRepository.findSessionKeys(sessionId);
            assertSessionOwnership(existingKeys, userId);
            for (var row : existingKeys) {
                allKeys.add(new StockKey(row.getWarehouseId(), row.getProductId()));
            }
        }
        if (allKeys.isEmpty()) {
            return List.of();
        }

        List<BalanceSnapshot> balances = new ArrayList<>(allKeys.size());
        for (StockKey key : allKeys) {
            StockBalance balance = stockBalanceRepository
                    .findByWarehouseIdAndProductIdForUpdate(key.warehouseId(), key.productId())
                    .orElse(null);
            if (balance == null) continue;
            purgeExpiredLocked(balance, key.warehouseId(), key.productId(), now);
            if (sessionId != null) {
                PosCartReservation row = reservationRepository
                        .lockBySessionAndKey(sessionId, key.warehouseId(), key.productId())
                        .orElse(null);
                if (row != null) {
                    BigDecimal nextReserved = safe(balance.getReservedQuantity()).subtract(safe(row.getQuantity()));
                    if (nextReserved.signum() < 0) {
                        throw new IllegalStateException("Stock reservation is inconsistent");
                    }
                    reservationRepository.delete(row);
                    balance.setReservedQuantity(nextReserved);
                    stockBalanceRepository.save(balance);
                }
            }
            balances.add(snapshot(balance));
        }
        reservationRepository.flush();
        stockBalanceRepository.flush();
        return balances;
    }

    @Transactional
    public void releaseAllForUsername(String username) {
        if (username == null || username.isBlank()) return;
        User found = userRepository.findByUsername(username.trim()).orElse(null);
        if (found == null) return;
        User user = userRepository.findByIdForUpdate(found.getId()).orElse(null);
        if (user == null) return;

        var userKeys = reservationRepository.findUserStockKeys(user.getId());
        if (userKeys.isEmpty()) return;

        LocalDateTime now = LocalDateTime.now(clock);
        SortedSet<StockKey> allKeys = new TreeSet<>();
        for (var row : userKeys) {
            allKeys.add(new StockKey(row.getWarehouseId(), row.getProductId()));
        }
        for (StockKey key : allKeys) {
            StockBalance balance = stockBalanceRepository
                    .findByWarehouseIdAndProductIdForUpdate(key.warehouseId(), key.productId())
                    .orElse(null);
            if (balance == null) continue;
            purgeExpiredLocked(balance, key.warehouseId(), key.productId(), now);
            List<PosCartReservation> rows = reservationRepository.lockByUserAndKey(user.getId(), key.warehouseId(), key.productId());
            if (rows.isEmpty()) continue;
            BigDecimal released = rows.stream().map(r -> safe(r.getQuantity())).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal nextReserved = safe(balance.getReservedQuantity()).subtract(released);
            if (nextReserved.signum() < 0) {
                throw new IllegalStateException("Stock reservation is inconsistent");
            }
            reservationRepository.deleteAll(rows);
            balance.setReservedQuantity(nextReserved);
            stockBalanceRepository.save(balance);
        }
        reservationRepository.flush();
        stockBalanceRepository.flush();
    }

    @Scheduled(fixedDelayString = "${app.pos.cart-reservation-cleanup-ms:30000}")
    @Transactional
    public int releaseExpired() {
        LocalDateTime now = LocalDateTime.now(clock);
        var expiredKeys = reservationRepository.findExpiredStockKeys(now);
        if (expiredKeys.isEmpty()) return 0;

        SortedSet<StockKey> allKeys = new TreeSet<>();
        for (var row : expiredKeys) {
            allKeys.add(new StockKey(row.getWarehouseId(), row.getProductId()));
        }
        int processed = 0;
        for (StockKey key : allKeys) {
            StockBalance balance = stockBalanceRepository
                    .findByWarehouseIdAndProductIdForUpdate(key.warehouseId(), key.productId())
                    .orElse(null);
            if (balance == null) continue;
            List<PosCartReservation> expired = reservationRepository.lockExpiredForKey(key.warehouseId(), key.productId(), now);
            if (expired.isEmpty()) continue;
            BigDecimal released = expired.stream().map(r -> safe(r.getQuantity())).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal nextReserved = safe(balance.getReservedQuantity()).subtract(released);
            if (nextReserved.signum() < 0) {
                throw new IllegalStateException("Stock reservation is inconsistent");
            }
            reservationRepository.deleteAll(expired);
            balance.setReservedQuantity(nextReserved);
            stockBalanceRepository.save(balance);
            processed += expired.size();
        }
        reservationRepository.flush();
        stockBalanceRepository.flush();
        if (processed > 0) {
            log.info("Released {} expired POS temporary cart reservation row(s)", processed);
        }
        return processed;
    }
}
