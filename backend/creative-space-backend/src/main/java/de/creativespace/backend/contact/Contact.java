package de.creativespace.backend.contact;

import jakarta.persistence.*;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "contacts")
@Getter
@Setter
public class Contact {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    private String name;

    @NotBlank
    @Email
    private String email;

    private String subject;

    @NotBlank
    private String message;

    @Column(length = 1000)
    private String attachments;

    @Column(name = "read", nullable = false)
    private boolean read = false;

    @Column(name = "notification_failed", nullable = false)
    private boolean notificationFailed = false;

    @Column(name = "created_at")
    private LocalDateTime createdAt = LocalDateTime.now();
}
