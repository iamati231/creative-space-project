package de.creativespace.backend.pages;

import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageState;
import de.creativespace.backend.pages.PageService.PageValidationException;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PageService.PublicPageView;
import de.creativespace.backend.pages.PageService.RevisionView;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.NullNode;

import java.util.List;

import static de.creativespace.backend.pages.PageTestJson.assertJsonEquals;
import static de.creativespace.backend.pages.PageTestJson.json;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * What a revision stores besides slug, title and documents (Issue #33, slice 33a): the page type, its
 * place in the navigation and its SEO fields. They are part of what is published, so a published revision
 * keeps its own, and restoring a revision brings them back. Against a real PostgreSQL, like the other page tests.
 */
class PageMetadataServiceTest extends AbstractIntegrationTest {

    private static final String FULL_SEO = """
            {"title":"SEO title","description":"A description","keywords":"a, b","ogTitle":"OG title",
             "ogDescription":"OG description","ogImage":"/uploads/og.png","canonicalUrl":"https://example.org/about",
             "robotsIndex":false}""";

    @Autowired
    private PageService pageService;

    @Autowired
    private JdbcTemplate jdbc;

    // The pointers are NULLed first so the (deferred) FKs and CHECKs never see a half-deleted state.
    @BeforeEach
    void cleanPages() {
        jdbc.update("UPDATE pages SET draft_revision_id = NULL, published_revision_id = NULL, "
                + "active_slug = NULL, active_is_home = FALSE");
        jdbc.update("DELETE FROM page_revisions");
        jdbc.update("DELETE FROM pages");
    }

    // ── What a revision stores ────────────────────────────────────────────────

    @Test
    void aPageCreatedTheShortWay_isAStandardPageInTheNavigationWithoutSeo() {
        RevisionView draft = pageService.createPage(new PageDraft("about", "About", false, json("[]"), null)).draft();

        assertEquals(PageType.STANDARD, draft.type());
        assertTrue(draft.navVisible());
        assertEquals(0, draft.navOrder());
        assertNull(draft.seo());
    }

    @Test
    void typeNavigationAndSeo_roundTripThroughTheDatabase() {
        PageView created = pageService.createPage(draft("first-post", PageType.BLOG_POST, false, 7, json(FULL_SEO)));

        RevisionView read = pageService.get(created.id()).draft(); // a new transaction: from the database, not a cache

        assertEquals(PageType.BLOG_POST, read.type());
        assertFalse(read.navVisible());
        assertEquals(7, read.navOrder());
        assertJsonEquals(json(FULL_SEO), read.seo());
        assertEquals("BLOG_POST", jdbc.queryForObject("SELECT page_type FROM page_revisions WHERE id = ?",
                String.class, created.draftRevisionId()));
        assertEquals("object", jdbc.queryForObject("SELECT jsonb_typeof(seo) FROM page_revisions WHERE id = ?",
                String.class, created.draftRevisionId()));
        assertEquals("boolean", jdbc.queryForObject("SELECT jsonb_typeof(seo -> 'robotsIndex') FROM page_revisions "
                + "WHERE id = ?", String.class, created.draftRevisionId()), "a real boolean inside the document");
    }

    @Test
    void everyPageTypeCanBeStored() {
        for (PageType type : PageType.values()) {
            PageView created = pageService.createPage(draft("page-" + type.name().toLowerCase().replace('_', '-'),
                    type, true, 0, null));
            assertEquals(type, pageService.get(created.id()).draft().type());
        }
    }

    @Test
    void saveDraft_replacesTheMetadata_leavingThePublishedRevisionAlone() {
        PageView published = publish(pageService.createPage(draft("about", PageType.BLOG_POST, false, 3,
                json("{\"title\":\"Live SEO\"}"))));

        PageView edited = pageService.saveDraft(published.id(), published.version(),
                draft("about", PageType.BLOG_INDEX, true, 8, json("{\"title\":\"Draft SEO\",\"robotsIndex\":false}")));

        assertEquals(PageState.PUBLISHED_WITH_DRAFT, edited.state());
        assertEquals(PageType.BLOG_POST, edited.published().type());
        assertFalse(edited.published().navVisible());
        assertEquals(3, edited.published().navOrder());
        assertJsonEquals(json("{\"title\":\"Live SEO\"}"), edited.published().seo());
        assertEquals(PageType.BLOG_INDEX, edited.draft().type());
        assertTrue(edited.draft().navVisible());
        assertEquals(8, edited.draft().navOrder());
        assertJsonEquals(json("{\"title\":\"Draft SEO\",\"robotsIndex\":false}"), edited.draft().seo());
    }

    @Test
    void saveDraft_withoutSeo_clearsTheSeoOfTheDraft() {
        PageView created = pageService.createPage(draft("about", PageType.STANDARD, true, 0, json(FULL_SEO)));

        PageView cleared = pageService.saveDraft(created.id(), created.version(),
                draft("about", PageType.STANDARD, true, 0, null));

        assertNull(cleared.draft().seo());
        assertNull(jdbc.queryForObject("SELECT seo::text FROM page_revisions WHERE id = ?", String.class,
                cleared.draftRevisionId()), "SQL NULL, not a stored JSON null");
    }

    @Test
    void restore_copiesTheMetadataOfTheSourceRevision_notTheCurrentDrafts() {
        PageView published = publish(pageService.createPage(draft("post", PageType.BLOG_POST, false, 3,
                json("{\"title\":\"A\"}"))));
        Long publishedRevisionId = published.publishedRevisionId();
        PageView edited = pageService.saveDraft(published.id(), published.version(),
                draft("post", PageType.STANDARD, true, 0, null));

        PageView restored = pageService.restore(edited.id(), publishedRevisionId, edited.version());

        assertEquals(PageType.BLOG_POST, restored.draft().type());
        assertFalse(restored.draft().navVisible());
        assertEquals(3, restored.draft().navOrder());
        assertJsonEquals(json("{\"title\":\"A\"}"), restored.draft().seo());
        assertNotEquals(publishedRevisionId, restored.draftRevisionId(), "the restore is a draft, the published revision is untouched");
    }

    @Test
    void publicPage_carriesTheMetadataOfThePublishedRevision_neverTheDrafts() {
        PageView published = publish(pageService.createPage(draft("news", PageType.BLOG_INDEX, true, 5,
                json("{\"title\":\"Live SEO\"}"))));
        pageService.saveDraft(published.id(), published.version(),
                draft("news", PageType.STANDARD, false, 9, json("{\"title\":\"Secret draft SEO\"}")));

        PublicPageView visible = pageService.getPublicPage("news");

        assertEquals(PageType.BLOG_INDEX, visible.type());
        assertTrue(visible.navVisible());
        assertEquals(5, visible.navOrder());
        assertJsonEquals(json("{\"title\":\"Live SEO\"}"), visible.seo());
        assertFalse(visible.seo().toString().contains("Secret"), "the public view must not contain draft metadata");
    }

    // ── Validation ────────────────────────────────────────────────────────────

    @Test
    void aMissingType_isRejected() {
        PageValidationException e = assertThrows(PageValidationException.class,
                () -> pageService.createPage(draft("about", null, true, 0, null)));

        assertTrue(e.getMessage().contains("Seitentyp"), e.getMessage());
    }

    @Test
    void aNegativeNavOrder_isRejected() {
        PageValidationException e = assertThrows(PageValidationException.class,
                () -> pageService.createPage(draft("about", PageType.STANDARD, true, -1, null)));

        assertTrue(e.getMessage().contains("navOrder"), e.getMessage());
    }

    @Test
    void seoIsAbsentOrAnObject() {
        // Absent and JSON null both mean "no SEO fields".
        for (JsonNode none : new JsonNode[]{null, NullNode.instance}) {
            PageView created = pageService.createPage(draft("none-" + (none == null ? "absent" : "null"),
                    PageType.STANDARD, true, 0, none));
            assertNull(created.draft().seo());
        }
        // An empty object is a valid (empty) set of fields and is kept as it is.
        PageView empty = pageService.createPage(draft("empty", PageType.STANDARD, true, 0, json("{}")));
        assertJsonEquals(json("{}"), pageService.get(empty.id()).draft().seo());

        for (String notAnObject : List.of("[]", "[{\"title\":\"x\"}]", "\"{}\"", "1", "true")) {
            PageValidationException e = assertThrows(PageValidationException.class,
                    () -> pageService.createPage(draft("bad", PageType.STANDARD, true, 0, json(notAnObject))), notAnObject);
            assertTrue(e.getMessage().contains("'seo' muss ein JSON-Objekt sein"), e.getMessage());
        }
    }

    @Test
    void seoRejectsKeysItDoesNotKnow() {
        PageValidationException e = assertThrows(PageValidationException.class, () -> pageService.createPage(
                draft("about", PageType.STANDARD, true, 0, json("{\"title\":\"x\",\"robots\":true}"))));

        assertTrue(e.getMessage().contains("'robots'"), "names the offending key: " + e.getMessage());
        assertEquals(0, pageCount(), "a rejected save writes nothing");
    }

    @Test
    void seoValuesHaveToBeOfTheRightType() {
        for (String wrong : List.of("{\"title\":1}", "{\"title\":null}", "{\"title\":[\"a\"]}", "{\"description\":{}}",
                "{\"robotsIndex\":\"false\"}", "{\"robotsIndex\":0}", "{\"robotsIndex\":null}")) {
            assertThrows(PageValidationException.class,
                    () -> pageService.createPage(draft("bad", PageType.STANDARD, true, 0, json(wrong))), wrong);
        }
        assertEquals(0, pageCount());
    }

    @Test
    void seoValuesAreLimitedInLength() {
        record Limit(String key, int max) {}
        for (Limit limit : List.of(new Limit("title", 255), new Limit("ogTitle", 255), new Limit("description", 1000),
                new Limit("ogDescription", 1000), new Limit("keywords", 500), new Limit("ogImage", 2048),
                new Limit("canonicalUrl", 2048))) {
            String atLimit = "{\"" + limit.key() + "\":\"" + "x".repeat(limit.max()) + "\"}";
            String overLimit = "{\"" + limit.key() + "\":\"" + "x".repeat(limit.max() + 1) + "\"}";

            PageView ok = pageService.createPage(draft("at-" + limit.key().toLowerCase(), PageType.STANDARD, true, 0, json(atLimit)));
            assertEquals(limit.max(), pageService.get(ok.id()).draft().seo().get(limit.key()).stringValue().length());
            PageValidationException e = assertThrows(PageValidationException.class, () -> pageService.createPage(
                    draft("over-" + limit.key().toLowerCase(), PageType.STANDARD, true, 0, json(overLimit))), limit.key());
            assertTrue(e.getMessage().contains("seo." + limit.key()), e.getMessage());
        }
    }

    @Test
    void seoRejectsTextTheDatabaseCannotKeep() {
        // U+0000 is refused by jsonb (a database error, not a 400, if it got that far); an unpaired surrogate would be stored as '?'.
        for (String unstorable : List.of("{\"title\":\"a\\u0000b\"}", "{\"description\":\"\\ud800\"}")) {
            assertThrows(PageValidationException.class,
                    () -> pageService.createPage(draft("bad", PageType.STANDARD, true, 0, json(unstorable))), unstorable);
        }
        assertEquals(0, pageCount());
    }

    @Test
    void emojiAndNonLatinTextInSeo_surviveTheRoundTrip() {
        JsonNode seo = json("{\"title\":\"Größe & Maß 🎨\",\"description\":\"İstanbul'da güzel bir gün: şğıİ\"}");
        PageView created = pageService.createPage(draft("about", PageType.STANDARD, true, 0, seo));

        assertJsonEquals(seo, pageService.get(created.id()).draft().seo());
    }

    // ── Database ──────────────────────────────────────────────────────────────

    @Test
    void database_rejectsAnUnknownPageType() {
        PageView page = pageService.createPage(draft("about", PageType.STANDARD, true, 0, null));

        for (String type : List.of("WIKI", "blog_post", "", "standard")) {
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                    "UPDATE page_revisions SET page_type = ? WHERE id = ?", type, page.draftRevisionId()), type);
        }
        assertThrows(DataIntegrityViolationException.class,
                () -> jdbc.update("UPDATE page_revisions SET page_type = NULL WHERE id = ?", page.draftRevisionId()));
    }

    @Test
    void database_rejectsANegativeNavOrder() {
        PageView page = pageService.createPage(draft("about", PageType.STANDARD, true, 0, null));

        assertThrows(DataIntegrityViolationException.class,
                () -> jdbc.update("UPDATE page_revisions SET nav_order = -1 WHERE id = ?", page.draftRevisionId()));
        assertEquals(1, jdbc.update("UPDATE page_revisions SET nav_order = 0 WHERE id = ?", page.draftRevisionId()));
    }

    @Test
    void database_rejectsSeoThatIsNotAnObject() {
        PageView page = pageService.createPage(draft("about", PageType.STANDARD, true, 0, null));

        for (String notAnObject : List.of("[]", "\"{}\"", "1", "true", "null")) {
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                    "UPDATE page_revisions SET seo = ?::jsonb WHERE id = ?", notAnObject, page.draftRevisionId()), notAnObject);
        }
        assertEquals(1, jdbc.update("UPDATE page_revisions SET seo = '{}'::jsonb WHERE id = ?", page.draftRevisionId()));
        assertEquals(1, jdbc.update("UPDATE page_revisions SET seo = NULL WHERE id = ?", page.draftRevisionId()),
                "SQL NULL means no SEO fields");
    }

    @Test
    void database_defaultsMatchTheServiceDefaults() {
        Long pageId = jdbc.queryForObject("INSERT INTO pages DEFAULT VALUES RETURNING id", Long.class);

        Long revisionId = jdbc.queryForObject("INSERT INTO page_revisions (page_id, slug, title) VALUES (?, 'bare', 'Bare') "
                + "RETURNING id", Long.class, pageId);

        assertEquals("STANDARD", jdbc.queryForObject("SELECT page_type FROM page_revisions WHERE id = ?", String.class, revisionId));
        assertEquals(Boolean.TRUE, jdbc.queryForObject("SELECT nav_visible FROM page_revisions WHERE id = ?", Boolean.class, revisionId));
        assertEquals(0, jdbc.queryForObject("SELECT nav_order FROM page_revisions WHERE id = ?", Integer.class, revisionId));
        assertNull(jdbc.queryForObject("SELECT seo::text FROM page_revisions WHERE id = ?", String.class, revisionId));
    }

    @Test
    void database_hasTheDocumentedColumnsAndConstraints() {
        assertEquals("NO", columnNullable("page_type"));
        assertEquals("NO", columnNullable("nav_visible"));
        assertEquals("NO", columnNullable("nav_order"));
        assertEquals("YES", columnNullable("seo"));
        assertEquals("jsonb", jdbc.queryForObject("SELECT data_type FROM information_schema.columns "
                + "WHERE table_name = 'page_revisions' AND column_name = 'seo'", String.class));
        assertTrue(jdbc.queryForList("SELECT conname FROM pg_constraint WHERE conrelid = to_regclass('page_revisions') "
                        + "AND contype = 'c'", String.class)
                .containsAll(List.of("page_revisions_page_type_valid", "page_revisions_nav_order_not_negative",
                        "page_revisions_seo_is_object")));
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static PageDraft draft(String slug, PageType type, boolean navVisible, int navOrder, JsonNode seo) {
        return new PageDraft(slug, "Title " + slug, false, type, navVisible, navOrder, seo, json("[]"), null);
    }

    private PageView publish(PageView page) {
        return pageService.publish(page.id(), page.version());
    }

    private int pageCount() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM pages", Integer.class);
    }

    private String columnNullable(String column) {
        return jdbc.queryForObject("SELECT is_nullable FROM information_schema.columns "
                + "WHERE table_name = 'page_revisions' AND column_name = ?", String.class, column);
    }
}
