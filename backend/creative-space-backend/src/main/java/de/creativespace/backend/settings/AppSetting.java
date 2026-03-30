package de.creativespace.backend.settings;

import jakarta.persistence.*;
import lombok.Data;

import java.time.LocalDateTime;

@Entity
@Table(name = "settings")
@Data
public class AppSetting {

    /** Eindeutiger Schlüssel, z. B. "mail.to" oder "feature.blog.enabled" */
    @Id
    private String key;

    @Column(columnDefinition = "TEXT")
    private String value;

    /** Gruppe für Filterung und Admin-UI: MAIL | SYSTEM | CONTACT | FEATURE */
    private String category;

    /** Kurzbeschreibung für die Admin-UI */
    private String description;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt = LocalDateTime.now();
}
