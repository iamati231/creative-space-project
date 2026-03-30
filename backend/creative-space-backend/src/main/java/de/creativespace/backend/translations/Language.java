package de.creativespace.backend.translations;

import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDateTime;

@Entity
@Table(name = "languages")
@Data
public class Language {

    @Id
    @Column(length = 10)
    private String code;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(name = "native_name", length = 100)
    private String nativeName;

    @Column(nullable = false)
    private Boolean enabled = true;

    @Column(name = "is_default")
    private Boolean isDefault = false;

    @Column(name = "flag_emoji", length = 10)
    private String flagEmoji;

    @Column(name = "created_at")
    private LocalDateTime createdAt = LocalDateTime.now();
}
