package com.nbh.erp.user.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

@Entity
@Table(name="password_reset_history")
@Getter @Setter @NoArgsConstructor
public class PasswordResetHistory {
 @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
 @ManyToOne(fetch=FetchType.LAZY,optional=false) @JoinColumn(name="user_id",nullable=false) private User user;
 @Column(name="reset_status",nullable=false,length=20) private String resetStatus;
 @Column(length=255) private String notes;
 @Column(name="additional_note",length=200) private String additionalNote;
 @com.fasterxml.jackson.annotation.JsonIgnore
 @Column(name="temporary_password_ciphertext",length=1024) private String temporaryPasswordCiphertext;
 @Column(name="requested_at") private LocalDateTime requestedAt;
 @Column(name="occurred_at",nullable=false) private LocalDateTime occurredAt;
}
