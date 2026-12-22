package de.creativespace.backend.pages;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * A CMS page. The content lives in {@link PageRevision}s; this row only holds the two pointers
 * (draft / published) plus the denormalised {@code active_*} columns that back the database-level
 * uniqueness of published slugs. See V11__pages_and_revisions.sql for the invariants.
 */
@Entity
@Table(name = "pages")
@Getter
@Setter
public class Page {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "draft_revision_id")
    private Long draftRevisionId;

    @Column(name = "published_revision_id")
    private Long publishedRevisionId;

    /** Set by the first publish, never changed or cleared afterwards. */
    @Column(name = "published_at")
    private LocalDateTime publishedAt;

    /** Slug of the published revision; NULL while the page is not published. */
    @Column(name = "active_slug", columnDefinition = "TEXT")
    private String activeSlug;

    /** The slug that was active just before the most recent slug change; used for HTTP 301 redirects. */
    @Column(name = "previous_slug", columnDefinition = "TEXT")
    private String previousSlug;

    @Column(name = "active_is_home", nullable = false)
    private boolean activeIsHome;

    /**
     * What a page created by the Settings migration (#33) stands for: {@code home}, {@code blog-index} or
     * {@code blog-post:<index>}. NULL for every page an editor created; the migration never touches those.
     */
    @Column(name = "legacy_ref", columnDefinition = "TEXT", updatable = false)
    private String legacyRef;

    /** Optimistic locking: also what a client's {@code expectedVersion} is compared against. */
    @Version
    private Long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt = LocalDateTime.now();
}
