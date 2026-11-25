package com.nbh.erp.role.repository;

import com.nbh.erp.role.entity.Role;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface RoleRepository extends JpaRepository<Role, Long> {
    @org.springframework.data.jpa.repository.Query(value = "select count(*) from user_roles where role_id = :id", nativeQuery = true)
    long countAssignments(@org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.Query(value = "select ur.user_id from user_roles ur join users u on u.id = ur.user_id where ur.role_id = :id and u.deleted_at is null", nativeQuery = true)
    List<Long> findAssignedUserIds(@org.springframework.data.repository.query.Param("id") Long id);

    Optional<Role> findByName(String name);

    Optional<Role> findByRoleCode(String roleCode);

    boolean existsByRoleCode(String roleCode);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select r from Role r where r.id = :id")
    Optional<Role> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);

    List<Role> findByNameContainingIgnoreCaseOrDescriptionContainingIgnoreCase(String name, String description);
}
