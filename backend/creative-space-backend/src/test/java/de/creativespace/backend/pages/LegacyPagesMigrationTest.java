package de.creativespace.backend.pages;

import de.creativespace.backend.audit.AuditLog;
import de.creativespace.backend.pages.LegacyPagesMigration.MigrationFailedException;
import de.creativespace.backend.pages.LegacyPagesMigration.MigrationRefusedException;
import de.creativespace.backend.pages.LegacyPagesMigration.Outcome;
import de.creativespace.backend.pages.LegacyPagesMigration.RunResult;
import de.creativespace.backend.pages.LegacyPagesMigration.VerifyResult;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageNotFoundException;
import de.creativespace.backend.pages.PageService.PageState;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PageService.PublicPageView;
import de.creativespace.backend.pages.PageService.RevisionView;
import de.creativespace.backend.settings.LegacyWriteLock;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.node.JsonNodeFactory;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static de.creativespace.backend.pages.LegacyContentMapper.sectionId;
import static de.creativespace.backend.pages.PageTestConcurrency.runConcurrently;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The Settings-to-Pages migration against a real PostgreSQL (#33, slice 33b): what is created, that a second
 * run changes nothing, that a failure changes nothing, that nothing outside the mirror is touched, and that
 * two runs starting together end in one mirror. What each page contains is pinned by LegacyContentMapperTest.
 */
class LegacyPagesMigrationTest extends AbstractLegacyMigrationTest {

    @Autowired
    private LegacyPagesMigration migration;

    @Autowired
    private PageService pageService;

    // ── The first run ─────────────────────────────────────────────────────────

    @Test
    void firstRun_createsTheMirror_publishesWhatTheSiteShows_andKeepsADraftPostUnpublished() {
        RunResult result = migration.run(false);

        assertEquals(Outcome.CREATED, result.outcome());
        assertEquals(PAGES, result.pages());
        assertEquals(4, result.published());
        assertEquals(1, result.drafts());
        assertEquals(Map.of("home", "home", "blog-index", "blog", "blog-post:0", "erster-beitrag",
                "blog-post:1", "zweiter-entwurf", "blog-post:2", "dritter-beitrag"), slugs());

        assertEquals(PageState.PUBLISHED, pageService.get(idOf("home")).state());
        assertEquals(PageState.PUBLISHED, pageService.get(idOf("blog-index")).state());
        assertEquals(PageState.PUBLISHED, pageService.get(idOf("blog-post:0")).state());
        assertEquals(PageState.PUBLISHED, pageService.get(idOf("blog-post:2")).state());

        // The draft post has a draft revision and nothing else: no published pointer, no active slug, not public.
        PageView draft = pageService.get(idOf("blog-post:1"));
        assertEquals(PageState.DRAFT, draft.state());
        assertNull(draft.publishedRevisionId());
        assertNull(draft.activeSlug());
        assertThrows(PageNotFoundException.class, () -> pageService.getPublicPage("zweiter-entwurf"));

        PublicPageView home = pageService.getPublicPage("home");
        assertTrue(home.home());
        assertEquals(PageType.STANDARD, home.type());
        assertEquals(6, home.content().size());
        assertEquals("Meta Titel", home.seo().get("title").stringValue());
        assertEquals(PageType.BLOG_INDEX, pageService.getPublicPage("blog").type());
        assertEquals(PageType.BLOG_POST, pageService.getPublicPage("erster-beitrag").type());
    }

    @Test
    void firstRun_writesItsMarkersInACategoryNoPublicEndpointServes_andAnAuditEntry() {
        RunResult result = migration.run(false);

        assertEquals("false", settings.getOrNull(LegacyPagesMigration.CUTOVER_KEY));
        assertEquals("false", settings.getOrNull(LegacyWriteLock.KEY));
        assertEquals(result.sourceHash(), settings.getOrNull(LegacyPagesMigration.HASH_KEY));
        assertEquals(Set.of("MIGRATION"), Set.copyOf(jdbc.queryForList(
                "SELECT category FROM settings WHERE setting_key LIKE 'system.pages.%'", String.class)));
        assertTrue(auditLogRepository.findTop200ByOrderByCreatedAtDesc().stream().map(AuditLog::getAction)
                .anyMatch("PAGES_LEGACY_MIGRATION"::equals));
    }

    // ── Running again ─────────────────────────────────────────────────────────

    @Test
    void secondRun_changesNothing_notEvenAnId_aVersion_orAnAuditEntry() {
        migration.run(false);
        Mirror before = mirror();

        RunResult second = migration.run(false);

        assertEquals(Outcome.UNCHANGED, second.outcome());
        assertEquals(before, mirror());
    }

    @Test
    void changedContent_rebuildsTheMirror() {
        migration.run(false);
        Mirror before = mirror();

        set("content.blog.posts", postsPlus("{\"title\":\"Vierter Beitrag\",\"excerpt\":\"E4\",\"content\":\"C4\"}"));
        RunResult second = migration.run(false);

        assertEquals(Outcome.REBUILT, second.outcome());
        assertEquals(PAGES + 1, second.pages());
        assertEquals(PAGES + 1, legacyPageCount());
        assertEquals("vierter-beitrag", slugs().get("blog-post:3"));
        assertFalse(before.equals(mirror()));
        VerifyResult verified = migration.verify();
        assertEquals(List.of(), verified.deviations());
        assertTrue(verified.sourceHashMatches());
    }

    @Test
    void changesThatMapToTheSamePages_doNotRebuild() {
        migration.run(false);
        translate("content.header.title", "en", "Header EN");   // header rows are out of scope
        set("mail.to", "somebody@example.com");                  // not content
        set("content.hero.title.draft", "A saved draft");        // a draft copy, not what the site shows
        Mirror before = mirror();

        assertEquals(Outcome.UNCHANGED, migration.run(false).outcome());
        assertEquals(before, mirror());
    }

    // ── Failure ───────────────────────────────────────────────────────────────

    @Test
    void aFailureOnTheFirstRun_leavesNoPage_noRevision_andNoMarker() {
        set("content.blog.posts", postsPlus(oversizedPost()));

        MigrationFailedException failure = assertThrows(MigrationFailedException.class, () -> migration.run(false));

        // Home, the blog index and three posts were already created and published when the fourth post failed.
        assertTrue(failure.getMessage().contains("blog-post:3"), failure.getMessage());
        assertEquals(0, legacyPageCount());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM page_revisions", Long.class));
        assertNull(settings.getOrNull(LegacyPagesMigration.HASH_KEY));
        assertNull(settings.getOrNull(LegacyPagesMigration.CUTOVER_KEY));
    }

    @Test
    void aFailureOnALaterRun_putsTheOldMirrorBackExactly() {
        migration.run(false);
        Mirror before = mirror();

        set("content.blog.posts", postsPlus(oversizedPost()));
        assertThrows(MigrationFailedException.class, () -> migration.run(false));

        assertEquals(before, mirror());
    }

    @Test
    void aSlugAnotherPublishedPageHolds_failsLoudly_andChangesNothing() {
        PageView foreign = pageService.createPage(new PageDraft("blog", "Mein Blog", false,
                JsonNodeFactory.instance.arrayNode(), null));
        pageService.publish(foreign.id(), foreign.version());

        MigrationFailedException failure = assertThrows(MigrationFailedException.class, () -> migration.run(false));

        assertTrue(failure.getMessage().contains("blog-index") && failure.getMessage().contains("'blog'"), failure.getMessage());
        assertEquals(0, legacyPageCount());
        assertNull(settings.getOrNull(LegacyPagesMigration.HASH_KEY));
        assertEquals(PageState.PUBLISHED, pageService.get(foreign.id()).state());
    }

    // ── What is never touched ─────────────────────────────────────────────────

    @Test
    void legacySettingsAndTranslationRows_areByteIdentical_afterEveryRun() {
        translate("content.hero.title", "en", "Hero EN");
        translate("content.blog.posts.1.title", "en", "Draft EN");
        List<Map<String, Object>> settingsBefore = ownSettings();
        List<Map<String, Object>> translationsBefore = jdbc.queryForList("SELECT * FROM translations ORDER BY id");

        migration.run(false);
        assertEquals(settingsBefore, ownSettings());
        assertEquals(translationsBefore, jdbc.queryForList("SELECT * FROM translations ORDER BY id"));

        migration.run(true);
        assertEquals(settingsBefore, ownSettings());
        assertEquals(translationsBefore, jdbc.queryForList("SELECT * FROM translations ORDER BY id"));
    }

    @Test
    void pagesAnEditorCreated_areNeverTouched_byARebuild() {
        PageView draftOnly = pageService.createPage(new PageDraft("extra", "Extra", false,
                JsonNodeFactory.instance.arrayNode(), null));
        PageView live = pageService.createPage(new PageDraft("news", "News", false,
                JsonNodeFactory.instance.arrayNode(), null));
        pageService.publish(live.id(), live.version());
        PageView draftBefore = pageService.get(draftOnly.id());
        PageView liveBefore = pageService.get(live.id());

        migration.run(false);
        set("content.blog.posts", postsPlus("{\"title\":\"Vierter Beitrag\"}"));
        migration.run(false);
        migration.run(true);

        assertEquals(draftBefore, pageService.get(draftOnly.id()));
        assertEquals(liveBefore, pageService.get(live.id()));
        assertEquals(PAGES + 1, legacyPageCount());
        assertEquals(PAGES + 3, jdbc.queryForObject("SELECT count(*) FROM pages", Long.class));   // the mirror and the editor's two
    }

    // ── The cutover ───────────────────────────────────────────────────────────

    @Test
    void afterTheCutover_aRebuildIsRefused_evenWhenForced_andNothingChanges() {
        migration.run(false);
        settings.set(LegacyPagesMigration.CUTOVER_KEY, "true");
        set("content.blog.posts", postsPlus("{\"title\":\"Vierter Beitrag\"}"));
        Mirror before = mirror();

        assertThrows(MigrationRefusedException.class, () -> migration.run(false));
        assertThrows(MigrationRefusedException.class, () -> migration.run(true));

        assertTrue(migration.isCutOver());
        assertEquals(before, mirror());
    }

    // ── Two runs starting together ────────────────────────────────────────────

    @Test
    void twoRunsStartingTogether_endInOneMirror_theSecondFindingItAlreadyThere() throws Exception {
        for (int round = 0; round < 5; round++) {
            wipePages();
            jdbc.update("DELETE FROM settings WHERE setting_key LIKE 'system.pages.%'");

            List<RunResult> results = runConcurrently(() -> migration.run(false), () -> migration.run(false));

            assertEquals(Set.of(Outcome.CREATED, Outcome.UNCHANGED),
                    results.stream().map(RunResult::outcome).collect(Collectors.toSet()), "round " + round);
            assertEquals(PAGES, legacyPageCount(), "round " + round);
            assertEquals(List.of(), migration.verify().deviations(), "round " + round);
        }
    }

    // ── Verify ────────────────────────────────────────────────────────────────

    @Test
    void verify_isCleanRightAfterARun() {
        migration.run(false);

        VerifyResult verified = migration.verify();

        assertEquals(List.of(), verified.deviations());
        assertEquals(List.of(), verified.editedPages());
        assertTrue(verified.sourceHashMatches());
        assertFalse(verified.cutover());
        assertEquals(PAGES, verified.pages());
    }

    @Test
    void verify_namesAnEditedMirrorPage_aNormalRunKeepsIt_andOnlyAnApprovedRunRebuildsIt() {
        migration.run(false);
        PageView home = pageService.get(idOf("home"));
        RevisionView draft = home.draft();
        pageService.saveDraft(home.id(), home.version(), new PageDraft(draft.slug(), "Anderer Titel", draft.home(),
                draft.type(), draft.navVisible(), draft.navOrder(), draft.seo(), draft.content(), draft.translationsSnapshot()));

        VerifyResult edited = migration.verify();
        assertEquals(List.of("home"), edited.editedPages());
        assertEquals(List.of(), edited.deviations(), "an edit differs from the Settings on purpose, it is no deviation");
        assertTrue(edited.sourceHashMatches());

        assertEquals(Outcome.UNCHANGED, migration.run(false).outcome());
        assertEquals(List.of("home"), migration.verify().editedPages());
        assertThrows(MigrationRefusedException.class, () -> migration.run(true));
        assertEquals("Anderer Titel", pageService.get(idOf("home")).draft().title());

        assertEquals(Outcome.REBUILT, migration.run(true, true).outcome());
        assertEquals(List.of(), migration.verify().deviations());
        assertEquals(List.of(), migration.verify().editedPages());
        assertEquals("Startseite", pageService.get(idOf("home")).draft().title());
    }

    @Test
    void verify_reportsContentThatChangedSinceTheLastRun() {
        migration.run(false);

        set("content.hero.title", "Ein ganz neuer Titel");

        VerifyResult stale = migration.verify();
        assertFalse(stale.sourceHashMatches());
        assertEquals(List.of("home: content weicht ab"), stale.deviations());

        migration.run(false);
        assertEquals(List.of(), migration.verify().deviations());
    }

    @Test
    void aMissingMirrorPage_isReported_andRestoredByANormalRun() {
        migration.run(false);
        long id = idOf("blog-post:0");
        jdbc.update("UPDATE pages SET draft_revision_id = NULL, published_revision_id = NULL, active_slug = NULL, "
                + "active_is_home = FALSE WHERE id = ?", id);
        jdbc.update("DELETE FROM page_revisions WHERE page_id = ?", id);
        jdbc.update("DELETE FROM pages WHERE id = ?", id);

        assertEquals(List.of("blog-post:0: Seite fehlt"), migration.verify().deviations());

        assertEquals(Outcome.REBUILT, migration.run(false).outcome());
        assertEquals(List.of(), migration.verify().deviations());
        assertEquals(PAGES, legacyPageCount());
    }

    @Test
    void aPageTheSettingsNoLongerProduce_isReported() {
        migration.run(false);
        set("content.blog.posts", "[]");

        List<String> deviations = migration.verify().deviations();

        assertTrue(deviations.contains("blog-post:0: Seite wird aus den Einstellungen nicht mehr erzeugt"), deviations.toString());
        assertTrue(deviations.contains("blog-post:2: Seite wird aus den Einstellungen nicht mehr erzeugt"), deviations.toString());
    }

    // ── Report and translations ───────────────────────────────────────────────

    @Test
    void whatCannotBeCarriedOverExactly_isInTheReport_andTheLegacyTextStaysAsItWas() {
        set("content.services.items", "{not json");

        RunResult result = migration.run(false);

        assertTrue(result.report().findings().stream()
                .anyMatch(f -> f.code().equals("INVALID_JSON") && f.subject().equals("content.services.items")));
        assertEquals("{not json", settings.getOrNull("content.services.items"));
        assertEquals(result.report(), migration.verify().report());
    }

    @Test
    void translations_reachTheSnapshotOfTheirOwnPageOnly_andADraftPostsStayInItsDraft() {
        translate("content.hero.title", "en", "Hero EN");
        translate("content.blog.posts.0.title", "en", "First EN");
        translate("content.blog.posts.1.title", "en", "Draft EN");

        migration.run(false);

        String hero = "section." + sectionId("home", "hero") + ".title";
        String first = "section." + sectionId("blog-post:0", "blog-post") + ".title";
        String draft = "section." + sectionId("blog-post:1", "blog-post") + ".title";

        assertEquals("Hero EN", pageService.getPublicPage("home").translations().get("en").get(hero).stringValue());
        assertEquals(Set.of(first), Set.copyOf(pageService.getPublicPage("erster-beitrag").translations().get("en").propertyNames()));
        assertEquals("First EN", pageService.getPublicPage("erster-beitrag").translations().get("en").get(first).stringValue());
        // The draft post's text exists in its draft revision only, which no public endpoint serves.
        assertEquals("Draft EN", pageService.get(idOf("blog-post:1")).draft().translationsSnapshot().get("en").get(draft).stringValue());
        assertNull(pageService.get(idOf("blog-post:1")).published());
    }

    // ── helpers ───────────────────────────────────────────────────────────────

    /** The Settings rows of the site, without the migration's own markers. */
    private List<Map<String, Object>> ownSettings() {
        return jdbc.queryForList("SELECT * FROM settings WHERE setting_key NOT LIKE 'system.pages.%' ORDER BY setting_key");
    }
}
