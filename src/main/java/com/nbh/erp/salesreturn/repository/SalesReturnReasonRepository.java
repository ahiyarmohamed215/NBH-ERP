package com.nbh.erp.salesreturn.repository;
import com.nbh.erp.salesreturn.entity.SalesReturnReason;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.*;
public interface SalesReturnReasonRepository extends JpaRepository<SalesReturnReason,Long> {
 Optional<SalesReturnReason> findByNormalizedName(String name);
 List<SalesReturnReason> findAllByOrderByNameAsc();
}
