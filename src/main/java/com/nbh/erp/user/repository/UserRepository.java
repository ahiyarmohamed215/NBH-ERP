package com.nbh.erp.user.repository;

import com.nbh.erp.user.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface UserRepository extends com.nbh.erp.common.repository.RecyclableRepository<User> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select e from User e where e.id = :id and e.deletedAt is null")
    java.util.Optional<User> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);

    java.util.List<User> findByIsActiveTrueAndApprovalStatusOrderByFullNameAsc(String approvalStatus);

    Optional<User> findByUsername(String username);
    java.util.List<User> findByUsernameIn(java.util.Collection<String> usernames);
    Optional<User> findByEmail(String email);
    Optional<User> findByUsernameIgnoreCase(String username);
    Optional<User> findByEmailIgnoreCase(String email);

    @org.springframework.data.jpa.repository.Query("SELECT DISTINCT u FROM User u " +
            "LEFT JOIN FETCH u.roles r " +
            "LEFT JOIN FETCH r.permissions p " +
            "WHERE (u.username = :usernameOrEmail OR u.email = :usernameOrEmail) " +
            "AND u.deletedAt IS NULL")
    Optional<User> findByUsernameOrEmailWithRolesAndPermissions(@org.springframework.data.repository.query.Param("usernameOrEmail") String usernameOrEmail);

    @org.springframework.data.jpa.repository.Query("SELECT DISTINCT u FROM User u " +
            "JOIN u.roles r " +
            "WHERE (UPPER(r.name) = UPPER(:roleName) OR UPPER(r.name) = CONCAT('ROLE_', UPPER(:roleName))) " +
            "AND u.deletedAt IS NULL " +
            "AND u.isActive = true " +
            "ORDER BY u.updatedAt DESC, u.id ASC")
    java.util.List<User> findActiveUsersByRoleName(@org.springframework.data.repository.query.Param("roleName") String roleName);

    boolean existsByUsername(String username);
    boolean existsByEmail(String email);
    boolean existsByUsernameIgnoreCase(String username);
    boolean existsByEmailIgnoreCase(String email);

    Optional<User> findByPhone(String phone);
    boolean existsByPhone(String phone);

    String PHONE_DIGITS = "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(u.phone, ' ', ''), '-', ''), '(', ''), ')', ''), '.', ''), '+', '')";

    @org.springframework.data.jpa.repository.Query("SELECT u FROM User u WHERE u.phone IS NOT NULL AND (" +
            "u.phone = :phone OR " +
            "(:normalizedPhone IS NOT NULL AND u.phone = :normalizedPhone) OR " +
            "(:normalizedPhone IS NOT NULL AND (" + PHONE_DIGITS + " = REPLACE(:normalizedPhone, '+', '') OR " +
            "(" + PHONE_DIGITS + " LIKE '0%' AND " + PHONE_DIGITS + " NOT LIKE '00%' AND " +
            "CONCAT('94', SUBSTRING(" + PHONE_DIGITS + ", 2)) = REPLACE(:normalizedPhone, '+', '')) OR " +
            "(" + PHONE_DIGITS + " LIKE '00%' AND SUBSTRING(" + PHONE_DIGITS + ", 3) = REPLACE(:normalizedPhone, '+', '')))) OR " +
            "(:cleanDigits IS NOT NULL AND :cleanDigits <> '' AND " +
            "REPLACE(REPLACE(REPLACE(REPLACE(u.phone, ' ', ''), '-', ''), '(', ''), ')', '') = :cleanDigits))")
    java.util.List<User> findMatchingPhone(
            @org.springframework.data.repository.query.Param("phone") String phone,
            @org.springframework.data.repository.query.Param("normalizedPhone") String normalizedPhone,
            @org.springframework.data.repository.query.Param("cleanDigits") String cleanDigits);

    org.springframework.data.domain.Page<User> findByApprovalStatusAndDeletedAtIsNull(String approvalStatus, org.springframework.data.domain.Pageable pageable);
    java.util.List<User> findByPasswordResetRequestedTrueAndDeletedAtIsNullOrderByUpdatedAtAsc();
    @org.springframework.data.jpa.repository.Query("SELECT u FROM User u WHERE (u.passwordResetRequested = true OR u.passwordResetNotes IS NOT NULL) AND u.deletedAt IS NULL ORDER BY u.updatedAt DESC")
    java.util.List<User> findPasswordResetRequestsAndHistory();
    long countByApprovalStatusAndDeletedAtIsNull(String approvalStatus);
    long countByPasswordResetRequestedTrueAndDeletedAtIsNull();
}
