package de.creativespace.backend.audit;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "audit_logs")
@Getter
@Setter
public class AuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String action;

    @Column(name = "entity_type", nullable = false, length = 100)
    private String entityType;

    @Column(name = "entity_id", length = 255)
    private String entityId;

    @Column(columnDefinition = "TEXT")
    private String details;

    /** Benutzername, der die Aktion ausgeführt hat */
    @Column(name = "performed_by", length = 255)
    private String performedBy;

    /** Alter Wert vor der Änderung (z. B. bei Settings) */
    @Column(name = "old_value", columnDefinition = "TEXT")
    private String oldValue;

    /** Neuer Wert nach der Änderung */
    @Column(name = "new_value", columnDefinition = "TEXT")
    private String newValue;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();
}
