package com.nbh.erp.salesreturn.service;
import com.nbh.erp.salesreturn.entity.SalesReturnReason;
import com.nbh.erp.salesreturn.repository.SalesReturnReasonRepository;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
@Service @RequiredArgsConstructor
public class SalesReturnReasonService {
 private final SalesReturnReasonRepository repository;
 public record Reason(Long id,String name) {}
 private Reason dto(SalesReturnReason reason){return new Reason(reason.getId(),reason.getName());}
 @Transactional(readOnly=true) public List<Reason> list(){SecurityUtils.requirePermission("SALES_RETURN");return repository.findAllByOrderByNameAsc().stream().map(this::dto).toList();}
 @Transactional public Reason add(String value){
  SecurityUtils.requirePermission("SALES_RETURN");
  String name=value==null?"":value.trim().replaceAll("\\s+"," ");
  if(name.isBlank() || name.length()>120)throw new BusinessException("Enter a return reason between 1 and 120 characters");
  String normalized=name.toLowerCase(Locale.ROOT);
  var existing=repository.findByNormalizedName(normalized);if(existing.isPresent())return dto(existing.get());
  var reason=new SalesReturnReason();reason.setName(name);reason.setNormalizedName(normalized);return dto(repository.save(reason));
 }
}
