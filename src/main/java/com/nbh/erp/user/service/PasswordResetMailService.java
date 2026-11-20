package com.nbh.erp.user.service;

import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.user.entity.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class PasswordResetMailService {
    private final ObjectProvider<JavaMailSender> sender;
    @Value("${SMTP_FROM:${SMTP_USERNAME:}}") private String from;
    @Value("${SMTP_HOST:}") private String host;

    public void send(User user, String temporaryPassword) {
        JavaMailSender mail = sender.getIfAvailable();
        if (mail == null || host == null || host.isBlank() || from == null || from.isBlank()) {
            log.warn("SMTP email delivery is not configured (SMTP_HOST or SMTP_FROM is blank). Automatic mail send skipped; mail client composer will be used.");
            return;
        }
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from); message.setTo(user.getEmail());
        message.setSubject("Your ERP temporary password");
        message.setText("Hello " + user.getFullName() + ",\n\nYour ERP password has been reset.\nEmail: "
                + user.getEmail() + "\nUsername: " + user.getUsername() + "\nTemporary password: " + temporaryPassword
                + "\n\nSign in and change this password before using the system.\nIf you did not request this, contact your administrator.");
        try { mail.send(message); }
        catch (org.springframework.mail.MailException ex) {
            log.error("Failed to send password reset email automatically via SMTP: {}", ex.getMessage());
            throw new BusinessException("Email delivery failed. Password reset was not saved; please retry.");
        }
    }
}
