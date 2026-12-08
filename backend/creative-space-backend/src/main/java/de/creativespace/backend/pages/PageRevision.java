package de.creativespace.backend.pages;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * One saved version of a page. A revision that is neither the page's published revision nor an
 * older published one is an editable draft; once published it is never modified again.
 */
@Entity
@Table(name = "page_revisions")
@Getter
@Setter
public class PageRevision {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "page_id", nullable = false, updatable = false)
    private Long pageId;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String slug;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String title;

    @Column(name = "is_home", nullable = false)
    private boolean home;

    /** Block content as a JSON document (validated on write, stored verbatim). */
    @Column(nullable = false, columnDefinition = "TEXT")
    private String content = "[]";

    /** JSON snapshot of the page's translations at the time of this revision; may be NULL. */
    @Column(name = "translations_snapshot", columnDefinition = "TEXT")
    private String translationsSnapshot;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();
}
