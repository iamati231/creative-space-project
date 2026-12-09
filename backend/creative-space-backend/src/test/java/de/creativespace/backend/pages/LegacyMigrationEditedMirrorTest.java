package de.creativespace.backend.pages;

import de.creativespace.backend.auth.AuthService;
import de.creativespace.backend.auth.jwt.JwtUtil;
import de.creativespace.backend.pages.LegacyPagesMigration.MigrationRefusedException;
import de.creativespace.backend.pages.LegacyPagesMigration.Outcome;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PageService.RevisionView;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.node.JsonNodeFactory;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Content edited in the new CMS is never overwritten by a rebuild of the mirror without an explicit approval
 * (#33). Before the cutover the legacy Settings stay the source of truth, but the mirror pages are ordinary
 * pages that an editor can open: a rebuild (a changed Setting at startup, or {@code force}) would throw their
 * work away. A run therefore refuses when any mirror page differs from what the last run wrote, names the
 * pages, and rebuilds only with {@code discardEdits}.
 */
class LegacyMigrationEditedMirrorTest extends AbstractLegacyMigrationTest {

    /** What an editor can do to a mirror page: every page operation moves the page's version, pointers or revisions. */
    private enum Edit { SAVE_DRAFT, UNPUBLISH, PUBLISH, SAVE_THEN_DISCARD, SAVE_THEN_RESTORE }

    @Autowired
    private LegacyPagesMigration migration;

    @Autowired
    private PageService pageService;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private AuthService authService;

    @BeforeEach
    void migrate() {
        migration.run(false);
    }

    private void saveDraft(String ref, String title) {
        PageView page = pageService.get(idOf(ref));
        RevisionView draft = page.draft();
        pageService.saveDraft(page.id(), page.version(), new PageDraft(draft.slug(), title, draft.home(), draft.type(),
                draft.navVisible(), draft.navOrder(), draft.seo(), draft.content(), draft.translationsSnapshot()));
    }

    /** Applies the edit and returns the legacy ref of the page it touched. */
    private String edit(Edit edit) {
        switch (edit) {
            case SAVE_DRAFT -> saveDraft("home", "Im CMS bearbeitet");
            case UNPUBLISH -> {
                PageView page = pageService.get(idOf("blog-post:0"));
                pageService.unpublish(page.id(), page.version());
                return "blog-post:0";
            }
            case PUBLISH -> {
                PageView page = pageService.get(idOf("blog-post:1"));
                pageService.publish(page.id(), page.version());
                return "blog-post:1";
            }
            case SAVE_THEN_DISCARD -> {
                // the page ends up with the pointers it started with: only its version tells
                saveDraft("home", "Gleich wieder verworfen");
                PageView page = pageService.get(idOf("home"));
                pageService.discardDraft(page.id(), page.version());
            }
            case SAVE_THEN_RESTORE -> {
                saveDraft("home", "Gleich wiederhergestellt");
                PageView page = pageService.get(idOf("home"));
                pageService.restore(page.id(), pageService.revisions(page.id()).getLast().id(), page.version());
            }
        }
        return "home";
    }

    private void changeTheSource() {
        set("content.hero.title", "Ein ganz neuer Titel");
    }

    private long migrationAuditEntries() {
        return jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'PAGES_LEGACY_MIGRATION'", Long.class);
    }

    // ── A rebuild would destroy an edit: refused, nothing changes ─────────────

    @ParameterizedTest
    @EnumSource(Edit.class)
    void aChangedSource_doesNotOverwriteAnEditedMirrorPage(Edit edit) {
        String ref = edit(edit);
        changeTheSource();
        Mirror before = mirror();
        String state = settings.getOrNull(LegacyPagesMigration.STATE_KEY);
        assertNotNull(state, "the run records what it wrote");

        MigrationRefusedException refused = assertThrows(MigrationRefusedException.class, () -> migration.run(false));

        assertTrue(refused.getMessage().contains("[" + ref + "]"), refused.getMessage());
        assertTrue(refused.getMessage().contains("discardEdits"), refused.getMessage());
        assertEquals(before, mirror(), "nothing changed");
        assertEquals(state, settings.getOrNull(LegacyPagesMigration.STATE_KEY));
    }

    @ParameterizedTest
    @EnumSource(Edit.class)
    void force_doesNotOverwriteAnEditedMirrorPageEither(Edit edit) {
        String ref = edit(edit);
        Mirror before = mirror();

        MigrationRefusedException refused = assertThrows(MigrationRefusedException.class, () -> migration.run(true));

        assertTrue(refused.getMessage().contains("[" + ref + "]"), refused.getMessage());
        assertEquals(before, mirror());
    }

    @Test
    void theRefusalNamesEveryEditedPage_andOnlyThose() {
        edit(Edit.SAVE_DRAFT);
        edit(Edit.PUBLISH);

        MigrationRefusedException refused = assertThrows(MigrationRefusedException.class, () -> migration.run(true));

        assertTrue(refused.getMessage().contains("[home, blog-post:1]"), refused.getMessage());
        assertFalse(refused.getMessage().contains("blog-index") || refused.getMessage().contains("blog-post:0"), refused.getMessage());
    }

    // ── The operator approves: the edits are discarded and recorded ───────────

    @Test
    void discardEdits_rebuildsTheMirror_andTheAuditLogSaysWhatWasThrownAway() {
        edit(Edit.SAVE_DRAFT);
        edit(Edit.PUBLISH);
        long runsLogged = migrationAuditEntries();

        assertEquals(Outcome.REBUILT, migration.run(true, true).outcome());

        assertEquals(List.of(), migration.verify().deviations());
        assertEquals(List.of(), migration.verify().editedPages());
        assertEquals("Startseite", pageService.get(idOf("home")).draft().title());
        assertEquals(runsLogged + 1, migrationAuditEntries(), "one entry for the run (the page service logs the pages it creates under their own actions)");
        String details = jdbc.queryForObject("SELECT details FROM audit_logs WHERE action = 'PAGES_LEGACY_MIGRATION' "
                + "ORDER BY id DESC LIMIT 1", String.class);
        assertTrue(details.contains("[home, blog-post:1]"), details);
        assertEquals(Outcome.UNCHANGED, migration.run(false).outcome(), "and the rebuilt mirror is the new reference point");
    }

    @Test
    void aRunThatDiscardedNothing_doesNotMentionDiscardsInTheAuditLog() {
        assertEquals(Outcome.REBUILT, migration.run(true, true).outcome());

        String details = jdbc.queryForObject("SELECT details FROM audit_logs WHERE action = 'PAGES_LEGACY_MIGRATION' "
                + "ORDER BY id DESC LIMIT 1", String.class);
        assertFalse(details.contains("verworfen"), details);
        assertEquals(Outcome.UNCHANGED, migration.run(false, true).outcome());
        assertEquals(List.of(), migration.verify().deviations());
    }

    // ── When nothing would be rewritten, nothing is refused ───────────────────

    @Test
    void anUnchangedSource_isStillANoOp_whateverWasEdited() {
        edit(Edit.SAVE_DRAFT);
        Mirror before = mirror();

        assertEquals(Outcome.UNCHANGED, migration.run(false).outcome());

        assertEquals(before, mirror());
    }

    @Test
    void aMirrorThatWasNotEdited_isRebuiltByASourceChange_andByForce_asBefore() {
        changeTheSource();

        assertEquals(Outcome.REBUILT, migration.run(false).outcome());
        assertEquals(Outcome.REBUILT, migration.run(true).outcome());
        assertEquals(List.of(), migration.verify().deviations());
        assertEquals(List.of(), migration.verify().editedPages());
    }

    @Test
    void pagesCreatedInTheNewCms_areNeverCountedAsEditsOfTheMirror_andNeverTouched() {
        PageView mine = pageService.createPage(new PageDraft("meine-seite", "Meine Seite", false,
                JsonNodeFactory.instance.arrayNode(), null));
        pageService.saveDraft(mine.id(), mine.version(), new PageDraft("meine-seite", "Meine Seite 2", false,
                JsonNodeFactory.instance.arrayNode(), null));
        PageView edited = pageService.get(mine.id());
        changeTheSource();

        assertEquals(List.of(), migration.verify().editedPages());
        assertEquals(Outcome.REBUILT, migration.run(false).outcome());

        assertEquals(edited, pageService.get(mine.id()));
    }

    // ── Pages that carry a legacy_ref but whose origin is unknown ─────────────

    @Test
    void mirrorPagesWithoutAStateMarker_areProtected_asAfterAnImportIntoAFreshDatabase() {
        // an export carries the pages but not the Settings markers: the importing database has pages and no memory of them
        jdbc.update("DELETE FROM settings WHERE setting_key LIKE 'system.pages.%'");
        Mirror before = mirror();

        MigrationRefusedException refused = assertThrows(MigrationRefusedException.class, () -> migration.run(false));

        assertTrue(refused.getMessage().contains("home"), refused.getMessage());
        assertEquals(before, mirror());
        assertEquals(PAGES, migration.verify().editedPages().size(), "every page of unknown origin counts");

        assertEquals(Outcome.CREATED, migration.run(false, true).outcome(), "the operator can still approve it");
        assertEquals(List.of(), migration.verify().deviations());
        assertEquals(List.of(), migration.verify().editedPages());
    }

    @Test
    void aStateMarkerThatIsNotReadable_protectsEveryPageToo() {
        settings.set(LegacyPagesMigration.STATE_KEY, "not what a run writes");
        changeTheSource();

        assertThrows(MigrationRefusedException.class, () -> migration.run(false));
        assertEquals(PAGES, migration.verify().editedPages().size());
    }

    // ── The state is more than the version ────────────────────────────────────

    /**
     * Every page operation moves the version, so the version alone would do for what the API can do. The pointers are the
     * second line: an import from another database, or a fix made in SQL, can leave the same version with other revisions.
     */
    @Test
    void aDraftPointerThatMovedWithoutTheVersion_isAnEdit() {
        long id = idOf("home");
        long version = jdbc.queryForObject("SELECT version FROM pages WHERE id = ?", Long.class, id);

        jdbc.update("UPDATE pages SET draft_revision_id = ? WHERE id = ?", copyOfTheDraft(id), id);

        assertEquals(version, jdbc.queryForObject("SELECT version FROM pages WHERE id = ?", Long.class, id), "only the pointer moved");
        assertEquals(List.of("home"), migration.verify().editedPages());
    }

    @Test
    void aPublishedPointerThatMovedWithoutTheVersion_isAnEdit() {
        long id = idOf("home");
        long version = jdbc.queryForObject("SELECT version FROM pages WHERE id = ?", Long.class, id);

        jdbc.update("UPDATE pages SET published_revision_id = ? WHERE id = ?", copyOfTheDraft(id), id);

        assertEquals(version, jdbc.queryForObject("SELECT version FROM pages WHERE id = ?", Long.class, id), "only the pointer moved");
        assertEquals(List.of("home"), migration.verify().editedPages());
    }

    /** A new revision with the content of the page's draft, so a pointer can move to it (the composite foreign keys allow it). */
    private long copyOfTheDraft(long pageId) {
        return jdbc.queryForObject("INSERT INTO page_revisions (page_id, slug, title, is_home, content, translations_snapshot, "
                + "page_type, nav_visible, nav_order, seo) SELECT page_id, slug, title, is_home, content, translations_snapshot, "
                + "page_type, nav_visible, nav_order, seo FROM page_revisions "
                + "WHERE id = (SELECT draft_revision_id FROM pages WHERE id = ?) RETURNING id", Long.class, pageId);
    }

    // ── verify shows it ───────────────────────────────────────────────────────

    @Test
    void verify_namesTheEditedPages_andDoesNotCountThemAsDeviations() {
        assertEquals(List.of(), migration.verify().editedPages());

        edit(Edit.SAVE_DRAFT);
        edit(Edit.UNPUBLISH);

        assertEquals(List.of("home", "blog-post:0"), migration.verify().editedPages());
        assertEquals(List.of(), migration.verify().deviations(), "an edit differs from the Settings on purpose, it is no deviation");
    }

    @Test
    void verify_stillReportsWhatIsNotAnEdit_nextToTheEditedPages() {
        edit(Edit.SAVE_DRAFT);
        long id = idOf("blog-post:2");
        jdbc.update("UPDATE pages SET draft_revision_id = NULL, published_revision_id = NULL, active_slug = NULL, "
                + "active_is_home = FALSE WHERE id = ?", id);
        jdbc.update("DELETE FROM page_revisions WHERE page_id = ?", id);
        jdbc.update("DELETE FROM pages WHERE id = ?", id);

        assertEquals(List.of("home"), migration.verify().editedPages());
        assertEquals(List.of("blog-post:2: Seite fehlt"), migration.verify().deviations());
    }

    @Test
    void verify_stillReportsAnEditedPageThatTheSettingsNoLongerProduce() {
        edit(Edit.PUBLISH);                                    // blog-post:1, the draft post, is now published by an editor
        saveDraft("blog-post:2", "Im CMS bearbeitet");
        // the last post is removed in the Blog manager: its page is stale, and an editor changed it
        set("content.blog.posts", "[{\"title\":\"Erster Beitrag\",\"excerpt\":\"E1\",\"content\":\"C1\"},"
                + "{\"title\":\"Zweiter Entwurf\",\"excerpt\":\"E2\",\"content\":\"C2\",\"published\":false}]");

        assertEquals(List.of("blog-post:1", "blog-post:2"), migration.verify().editedPages());
        assertEquals(List.of("blog-post:2: Seite wird aus den Einstellungen nicht mehr erzeugt"), migration.verify().deviations(),
                "the content of an edited page is not compared, whether it should exist at all is");
    }

    // ── Over HTTP ─────────────────────────────────────────────────────────────

    @Test
    void theRunEndpoint_answers409ForAnEditedMirror_andRebuildsOnlyWithDiscardEdits() throws Exception {
        edit(Edit.SAVE_DRAFT);
        String token = "Bearer " + jwtUtil.generateToken(authService.loadUserByUsername("admin"));

        mockMvc.perform(post("/api/admin/pages/migration/run?force=true").header("Authorization", token))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("discardEdits")));
        assertEquals("Im CMS bearbeitet", pageService.get(idOf("home")).draft().title());

        mockMvc.perform(post("/api/admin/pages/migration/run?force=true&discardEdits=true").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.outcome").value("REBUILT"));
        assertEquals("Startseite", pageService.get(idOf("home")).draft().title());
    }

    @Test
    void theVerifyEndpoint_listsTheEditedPages() throws Exception {
        edit(Edit.SAVE_DRAFT);
        String token = "Bearer " + jwtUtil.generateToken(authService.loadUserByUsername("admin"));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .get("/api/admin/pages/migration/verify").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.editedPages[0]").value("home"))
                .andExpect(jsonPath("$.data.deviations").isEmpty());
    }
}
