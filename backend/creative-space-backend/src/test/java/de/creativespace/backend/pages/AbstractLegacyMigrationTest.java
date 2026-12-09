package de.creativespace.backend.pages;

import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.audit.AuditLogRepository;
import de.creativespace.backend.settings.CutoverGate;
import de.creativespace.backend.settings.SettingsService;
import de.creativespace.backend.translations.Translation;
import de.creativespace.backend.translations.TranslationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Base of the Settings-to-Pages migration tests (#33). The database is shared with every other integration
 * test and holds the seeded Settings they rely on, so each test starts from empty page tables and known
 * content, and puts the {@code settings} and {@code translations} tables back exactly as it found them.
 */
abstract class AbstractLegacyMigrationTest extends AbstractIntegrationTest {

    static final String BLOCK_ORDER = "[{\"id\":\"hero\",\"enabled\":true},{\"id\":\"about\",\"enabled\":true},"
            + "{\"id\":\"services\",\"enabled\":true},{\"id\":\"portfolio\",\"enabled\":true},"
            + "{\"id\":\"blog\",\"enabled\":true},{\"id\":\"contact\",\"enabled\":true}]";

    /** Two published posts around a draft: the three of them become pages (the draft only a draft revision). */
    static final String POSTS = "[{\"title\":\"Erster Beitrag\",\"excerpt\":\"E1\",\"content\":\"C1\"},"
            + "{\"title\":\"Zweiter Entwurf\",\"excerpt\":\"E2\",\"content\":\"C2\",\"published\":false},"
            + "{\"title\":\"Dritter Beitrag\",\"excerpt\":\"E3\",\"content\":\"C3\"}]";

    /** The pages {@link #POSTS} maps to: home, the blog index and one per post. */
    static final int PAGES = 5;

    @Autowired
    protected SettingsService settings;

    @Autowired
    protected JdbcTemplate jdbc;

    @Autowired
    protected TranslationRepository translationRepository;

    @Autowired
    protected AuditLogRepository auditLogRepository;

    private List<Map<String, Object>> settingsBackup;
    private List<Map<String, Object>> translationsBackup;

    @BeforeEach
    void backUpAndPrepare() {
        settingsBackup = jdbc.queryForList("SELECT * FROM settings");
        translationsBackup = jdbc.queryForList("SELECT * FROM translations");
        wipePages();
        jdbc.update("DELETE FROM settings WHERE setting_key LIKE 'system.pages.%'");

        set("content.page.blockOrder", BLOCK_ORDER);
        set("content.page.customSections", "[]");
        set("content.blog.posts", POSTS);
        set("feature.blog.enabled", "true");
        set("seo.metaTitle", "Meta Titel");
    }

    @AfterEach
    void restore() {
        wipePages();
        restoreTable("settings", settingsBackup);
        restoreTable("translations", translationsBackup);
    }

    protected void set(String key, String value) {
        settings.set(key, value);
    }

    /**
     * The state "after the cutover", put there the way the runbook's emergency path does: in SQL. The settings API, and the service
     * behind it, refuse to switch the flag on until the cutover ticket has lifted the translation-parity blocker, so a test of what
     * happens from the cutover on cannot ask them to. The row exists once a run of the migration has happened (or V14 seeded it).
     */
    protected void putTheCutoverFlagInSql(String value) {
        assertEquals(1, jdbc.update("UPDATE settings SET setting_value = ? WHERE setting_key = ?", value, CutoverGate.KEY),
                "the cutover row is there to be written");
    }

    protected void translate(String key, String lang, String value) {
        Translation row = new Translation();
        row.setKey(key);
        row.setLangCode(lang);
        row.setValue(value);
        row.setCategory("CONTENT");
        translationRepository.save(row);
    }

    /** {@link #POSTS} with one more post appended. */
    protected static String postsPlus(String postJson) {
        return POSTS.substring(0, POSTS.length() - 1) + "," + postJson + "]";
    }

    /** A post whose page document is over the 1,000,000 character limit, so it cannot be stored. */
    protected static String oversizedPost() {
        return "{\"title\":\"Riesig\",\"excerpt\":\"" + "x".repeat(1_000_001) + "\"}";
    }

    protected void wipePages() {
        jdbc.update("UPDATE pages SET draft_revision_id = NULL, published_revision_id = NULL, "
                + "active_slug = NULL, active_is_home = FALSE");
        jdbc.update("DELETE FROM page_revisions");
        jdbc.update("DELETE FROM pages");
    }

    protected long legacyPageCount() {
        return jdbc.queryForObject("SELECT count(*) FROM pages WHERE legacy_ref IS NOT NULL", Long.class);
    }

    protected long idOf(String legacyRef) {
        return jdbc.queryForObject("SELECT id FROM pages WHERE legacy_ref = ?", Long.class, legacyRef);
    }

    /** Legacy ref to the slug of the page's draft revision. */
    protected Map<String, String> slugs() {
        Map<String, String> slugs = new LinkedHashMap<>();
        jdbc.query("SELECT p.legacy_ref, r.slug FROM pages p JOIN page_revisions r ON r.id = p.draft_revision_id "
                + "WHERE p.legacy_ref IS NOT NULL ORDER BY p.id", rs -> {
            slugs.put(rs.getString(1), rs.getString(2));
        });
        return slugs;
    }

    /** Everything a run may change, as plain values: two equal mirrors are the same rows, ids and versions included. */
    record Mirror(List<Map<String, Object>> pages, List<Map<String, Object>> revisions, String hashMarker, long audits) {}

    protected Mirror mirror() {
        return new Mirror(
                jdbc.queryForList("SELECT id, legacy_ref, version, draft_revision_id, published_revision_id, "
                        + "active_slug, active_is_home, published_at FROM pages ORDER BY id"),
                jdbc.queryForList("SELECT id, page_id, slug, title, is_home, page_type, nav_visible, nav_order, "
                        + "seo::text AS seo, content::text AS content, translations_snapshot::text AS snapshot "
                        + "FROM page_revisions ORDER BY id"),
                settings.getOrNull(LegacyPagesMigration.HASH_KEY),
                auditLogRepository.count());
    }

    private void restoreTable(String table, List<Map<String, Object>> rows) {
        jdbc.update("DELETE FROM " + table);
        for (Map<String, Object> row : rows) {
            jdbc.update("INSERT INTO " + table + " (" + String.join(", ", row.keySet()) + ") VALUES ("
                    + String.join(", ", Collections.nCopies(row.size(), "?")) + ")", row.values().toArray());
        }
    }
}
