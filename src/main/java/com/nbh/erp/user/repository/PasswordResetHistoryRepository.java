package com.nbh.erp.user.repository;

import com.nbh.erp.user.entity.PasswordResetHistory;
import org.springframework.data.jpa.repository.*;
import java.util.List;

public interface PasswordResetHistoryRepository extends JpaRepository<PasswordResetHistory,Long> {
 @Query("select h from PasswordResetHistory h join fetch h.user u where u.deletedAt is null order by h.occurredAt desc, h.id desc")
 List<PasswordResetHistory> findVisibleHistory();
}
