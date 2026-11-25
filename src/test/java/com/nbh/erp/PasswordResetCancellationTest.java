package com.nbh.erp;

import com.nbh.erp.user.entity.User;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.user.service.UserService;
import com.nbh.erp.role.repository.RoleRepository;
import com.nbh.erp.audit.service.AuditLogService;
import com.nbh.erp.security.SecurityUtils;
import com.nbh.erp.common.exception.BusinessException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.junit.jupiter.api.Test;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PasswordResetCancellationTest {
 @Test void cancellationRequiresReasonAndPersistsIt() {
  var repo=mock(UserRepository.class);
  var audit=mock(AuditLogService.class);
  var service=new UserService(repo,mock(RoleRepository.class),mock(PasswordEncoder.class),audit);
  assertThrows(BusinessException.class,()->service.cancelPasswordReset(1L,"  "));
  assertThrows(BusinessException.class,()->service.cancelPasswordReset(1L,"x".repeat(181)));
  var user=User.builder().id(1L).username("employee").passwordResetRequested(true).build();
  when(repo.findByIdForUpdate(1L)).thenReturn(Optional.of(user));
  try(var security=mockStatic(SecurityUtils.class)) {
   service.cancelPasswordReset(1L,"  Duplicate request  ");
   assertFalse(user.getPasswordResetRequested());
   assertTrue(user.getPasswordResetNotes().endsWith("\nReason: Duplicate request"));
   assertTrue(user.getPasswordResetNotes().length()<=255);
   verify(repo).saveAndFlush(user);
   verify(audit).log(eq("PASSWORD_RESET_CANCELLED"),eq("EMPLOYEES"),eq("User"),eq("employee"),contains("Duplicate request"));
   assertThrows(BusinessException.class,()->service.cancelPasswordReset(1L,"Already cancelled"));
  }
 }
}
