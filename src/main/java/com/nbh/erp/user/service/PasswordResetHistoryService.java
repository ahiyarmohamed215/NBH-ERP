package com.nbh.erp.user.service;

import com.nbh.erp.user.entity.*;
import com.nbh.erp.user.dto.UserDto;
import com.nbh.erp.user.repository.PasswordResetHistoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.util.StringUtils;
import java.util.List;

@Service @RequiredArgsConstructor
public class PasswordResetHistoryService {
 private final PasswordResetHistoryRepository repository;

 /** Called with the employee row locked, in the same transaction as the new request. */
 @Transactional(propagation=Propagation.MANDATORY)
 public void archiveCompletedRequest(User user) {
  if (Boolean.TRUE.equals(user.getPasswordResetRequested()) || !StringUtils.hasText(user.getPasswordResetNotes())) return;
  var history=new PasswordResetHistory();
  history.setUser(user);
  history.setResetStatus(UserDto.from(user).getResetStatus());
  history.setNotes(user.getPasswordResetNotes());
  history.setAdditionalNote(user.getPasswordResetAdditionalNote());
  history.setRequestedAt(user.getPasswordResetRequestedAt());
  history.setTemporaryPasswordCiphertext(user.getResetTemporaryPasswordCiphertext());
  history.setOccurredAt(user.getUpdatedAt()!=null ? user.getUpdatedAt() : java.time.LocalDateTime.now());
  repository.save(history);
 }

 @Transactional(readOnly=true)
 public List<UserDto> listHistory() {
  return repository.findVisibleHistory().stream().map(history -> {
   var dto=UserDto.from(history.getUser());
   dto.setResetHistoryId(history.getId());
   dto.setResetStatus(history.getResetStatus());
   dto.setTemporaryPasswordAvailable("CHANGED".equals(history.getResetStatus()) && history.getTemporaryPasswordCiphertext()!=null);
   dto.setPasswordResetRequested(false);
   dto.setPasswordResetNotes(history.getNotes());
   dto.setPasswordResetAdditionalNote(history.getAdditionalNote());
   dto.setPasswordResetRequestedAt(history.getRequestedAt());
   dto.setUpdatedAt(history.getOccurredAt());
   return dto;
  }).toList();
 }
}
