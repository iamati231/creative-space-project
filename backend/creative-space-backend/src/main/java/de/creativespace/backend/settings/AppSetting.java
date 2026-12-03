package de.creativespace.backend.settings;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "settings")
@Getter
@Setter
public class AppSetting {

    /** Eindeutiger Schlüssel, z. B. "mail.to" oder "feature.blog.enabled" */
    @Id
    @Column(name = "setting_key")
    private String key;

    @Column(name = "setting_value", columnDefinition = "TEXT")
    private String value;

    /** Gruppe für Filterung und Admin-UI: MAIL | SYSTEM | CONTACT | FEATURE */
    private String category;

    /** Kurzbeschreibung für die Admin-UI */
    private String description;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt = LocalDateTime.now();

    /** Optimistic Locking: verhindert, dass zwei gleichzeitige Updates sich stillschweigend überschreiben */
    @Version
    private Long version;
}
