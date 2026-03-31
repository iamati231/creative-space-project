package de.creativespace.backend.translations;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "translations")
@Getter
@Setter
public class Translation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "trans_key", nullable = false)
    private String key;

    @Column(name = "lang_code", nullable = false, length = 10)
    private String langCode;

    @Column(name = "trans_value", columnDefinition = "TEXT")
    private String value;

    @Column(length = 100)
    private String category;

    @Column(length = 500)
    private String description;

    @Column(name = "is_auto_translated")
    private Boolean autoTranslated = false;

    @Column(name = "created_at")
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt = LocalDateTime.now();
}
