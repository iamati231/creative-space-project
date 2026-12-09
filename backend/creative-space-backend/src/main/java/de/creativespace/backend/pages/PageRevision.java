package de.creativespace.backend.pages;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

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

    @Enumerated(EnumType.STRING)
    @Column(name = "page_type", nullable = false)
    private PageType pageType = PageType.STANDARD;

    @Column(name = "nav_visible", nullable = false)
    private boolean navVisible = true;

    @Column(name = "nav_order", nullable = false)
    private int navOrder;

    /** The page's SEO fields: a JSON object with a fixed set of keys, or NULL for none (CHECK page_revisions_seo_is_object). */
    @JdbcTypeCode(SqlTypes.JSON)
    private JsonNode seo;

    /** The page's ordered list of sections: always a JSON array (CHECK page_revisions_content_is_array). */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private JsonNode content = JsonNodeFactory.instance.arrayNode();

    /** The page's translations when this revision was saved: a JSON object keyed by language, or NULL. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "translations_snapshot")
    private JsonNode translationsSnapshot;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();
}
