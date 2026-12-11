package de.creativespace.backend.pages;

import de.creativespace.backend.pages.LegacyContentMapper.Finding;
import de.creativespace.backend.pages.LegacyContentMapper.Report;
import de.creativespace.backend.pages.LegacyPagesMigration.RunResult;
import de.creativespace.backend.pages.LegacyPagesMigration.VerifyResult;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageNotFoundException;
import de.creativespace.backend.pages.PageService.PageState;
import de.creativespace.backend.pages.PageService.PageValidationException;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PagesTransfer.ImportRejectedException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;

import java.util.List;

import static de.creativespace.backend.pages.PageTestJson.assertJsonEquals;
import static de.creativespace.backend.pages.PageTestJson.json;
import static de.creativespace.backend.pages.PageTestJson.section;
import static de.creativespace.backend.pages.PageTestJson.sections;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * A {@code javascript:} link in a page would run in the site's origin when a visitor clicks it (#83). Every way a page
 * gets content (create, save a draft, publish, restore, import) refuses such a URL in the sections, the SEO fields
 * and the translation snapshot, naming where it is; values that were stored before are reported, hold the cutover
 * back, and are never deleted or rewritten. What a URL may be is UrlSafetyTest's and the shared vectors' business.
 */
class PageUrlSafetyTest extends AbstractLegacyMigrationTest {

    private static final String UNSAFE = "javascript:alert(1)";
    private static final String UNSAFE_MESSAGE = "das Schema 'javascript:' ist hier nicht erlaubt (erlaubt: http, https, mailto, tel oder ein relativer Link)";

    @Autowired
    private PageService pageService;

    @Autowired
    private LegacyPagesMigration migration;

    @Autowired
    private PagesTransfer transfer;

    private static JsonNode contentWithHref(String href) {
        return json("[" + section("hero", "{\"buttons\":{\"primary\":{\"label\":\"A\",\"href\":\"" + href + "\"}}}") + "]");
    }

    private static PageDraft draft(String slug, JsonNode seo, JsonNode content, JsonNode snapshot) {
        return new PageDraft(slug, "Titel", false, PageType.STANDARD, true, 0, seo, content, snapshot);
    }

    private long pageCount() {
        return jdbc.queryForObject("SELECT count(*) FROM pages", Long.class);
    }

    /** What the service no longer lets in: content stored before the rule existed, written past it. */
    private void storeOldContent(Long revisionId, String column, String json) {
        assertEquals(1, jdbc.update("UPDATE page_revisions SET " + column + " = ?::jsonb WHERE id = ?", json, revisionId));
    }

    private String contentOf(Long revisionId) {
        return jdbc.queryForObject("SELECT content::text FROM page_revisions WHERE id = ?", String.class, revisionId);
    }

    /** A page that was published twice: its first revision is history now. */
    private record Published(PageView page, Long history) {}

    private Published publishedTwice(String slug) {
        PageView created = pageService.createPage(draft(slug, null, sections("x"), null));
        PageView first = pageService.publish(created.id(), created.version());
        PageView edited = pageService.saveDraft(first.id(), first.version(), draft(slug, null, sections("y"), null));
        return new Published(pageService.publish(edited.id(), edited.version()), created.draftRevisionId());
    }

    // ── Create and save a draft ───────────────────────────────────────────────

    @Test
    void createPage_refusesAnUnsafeLinkInASection_namingTheDocumentAndTheJsonPointer_andStoresNothing() {
        PageValidationException refused = assertThrows(PageValidationException.class,
                () -> pageService.createPage(draft("a", null, contentWithHref(UNSAFE), null)));

        assertEquals("Ungültige URL in 'content' bei /0/content/buttons/primary/href: " + UNSAFE_MESSAGE, refused.getMessage());
        assertEquals(0, pageCount());
    }

    @Test
    void createPage_refusesAnUnsafeImage_aMalformedHost_andAControlCharacter_inASection() {
        for (String content : List.of("{\"image\":{\"src\":\"data:text/html,x\",\"alt\":\"A\"}}", "{\"bg\":\"https://[::1\"}",
                "{\"buttons\":{\"primary\":{\"href\":\"/kontakt\\n\"}}}", "{\"cards\":[{\"image\":\"vbscript:x\"}]}")) {
            assertThrows(PageValidationException.class,
                    () -> pageService.createPage(draft("a", null, json("[" + section("hero", content) + "]"), null)), content);
        }
        assertEquals(0, pageCount());
    }

    @Test
    void createPage_refusesAnUnsafeHeroPicture_inEveryVariantThatDrawsOne_andAcceptsASafeOne() {
        for (String variant : List.of("split", "editorial", "bento")) {
            JsonNode safe = heroWithPicture(variant, "/uploads/hero.jpg");
            assertJsonEquals(safe, pageService.createPage(draft("safe-" + variant, null, safe, null)).draft().content());

            for (String src : List.of(UNSAFE, "data:text/html,x", "https://[::1")) {
                PageValidationException refused = assertThrows(PageValidationException.class,
                        () -> pageService.createPage(draft("bad-" + variant, null, heroWithPicture(variant, src), null)), variant + " " + src);

                assertTrue(refused.getMessage().startsWith("Ungültige URL in 'content' bei /0/content/image/src: "), refused.getMessage());
            }
        }
        assertEquals(3, pageCount());
    }

    private static JsonNode heroWithPicture(String variant, String src) {
        return json("[{\"id\":\"h\",\"type\":\"hero\",\"variant\":\"" + variant + "\",\"visible\":true,\"anchor\":\"h\",\"content\":"
                + "{\"title\":\"T\",\"image\":{\"src\":\"" + src + "\",\"alt\":\"A\"}}}]");
    }

    @Test
    void createPage_refusesAnUnsafeUrlInTheSeoFields() {
        for (String[] bad : new String[][] {{"ogImage", "data:text/html,x"}, {"canonicalUrl", UNSAFE}, {"canonicalUrl", "https://[::1"}}) {
            JsonNode seo = json("{\"title\":\"T\",\"" + bad[0] + "\":\"" + bad[1] + "\"}");

            PageValidationException refused = assertThrows(PageValidationException.class,
                    () -> pageService.createPage(draft("a", seo, sections("x"), null)), bad[0] + " " + bad[1]);

            assertTrue(refused.getMessage().startsWith("Ungültige URL in 'seo' bei /" + bad[0] + ": "), refused.getMessage());
        }
        assertEquals(0, pageCount());
    }

    @Test
    void createPage_refusesAnUnsafeLinkInTheTranslationSnapshot_whereTheKeyIsAPathToTheField() {
        JsonNode snapshot = json("{\"en\":{\"section.hero.title\":\"Hello\",\"section.hero.buttons.primary.href\":\"" + UNSAFE + "\"}}");

        PageValidationException refused = assertThrows(PageValidationException.class,
                () -> pageService.createPage(draft("a", null, sections("x"), snapshot)));

        assertEquals("Ungültige URL in 'translationsSnapshot' bei /en/section.hero.buttons.primary.href: " + UNSAFE_MESSAGE, refused.getMessage());
        assertEquals(0, pageCount());
    }

    @Test
    void createPage_checksAGenericUrlOfTheSnapshotByWhatItBelongsTo_aLogoIsAnImage() {
        // mailto: is fine for a link and not for an image, so only the owner of the key tells the two apart
        JsonNode link = json("{\"en\":{\"section.hero.buttons.primary.url\":\"mailto:hallo@example.org\"}}");
        JsonNode logo = json("{\"en\":{\"section.hero.logo.url\":\"mailto:hallo@example.org\"}}");

        assertEquals(PageState.DRAFT, pageService.createPage(draft("a", null, sections("x"), link)).state());
        assertThrows(PageValidationException.class, () -> pageService.createPage(draft("b", null, sections("x"), logo)));
    }

    @Test
    void createPage_storesEveryKindOfAddressTheSiteAllows() {
        JsonNode content = json("[" + section("hero", "{\"buttons\":{\"primary\":{\"href\":\"#contact\"},\"secondary\":{\"href\":\"mailto:hallo@example.org\"}},"
                + "\"image\":{\"src\":\"/api/public/assets/a.png\",\"alt\":\"A\"}}") + ","
                + section("links", "{\"items\":[{\"href\":\"https://example.org/x?y=1#z\"},{\"href\":\"tel:+4930123456\"},{\"href\":\"/kontakt\"},"
                + "{\"href\":\"  /mit-leerzeichen  \"},{\"href\":\"\"},{\"label\":\"" + UNSAFE + "\"}]}") + "]");
        JsonNode seo = json("{\"ogImage\":\"https://images.unsplash.com/photo-1?w=800\",\"canonicalUrl\":\"https://www.example.org:8443/de/\"}");
        JsonNode snapshot = json("{\"en\":{\"section.hero.buttons.primary.href\":\"https://example.org/en\",\"section.hero.title\":\"" + UNSAFE + " is only text here\"}}");

        PageView created = pageService.createPage(draft("ok", seo, content, snapshot));

        PageTestJson.assertJsonEquals(content, created.draft().content());
        PageTestJson.assertJsonEquals(seo, created.draft().seo());
        PageTestJson.assertJsonEquals(snapshot, created.draft().translationsSnapshot());
    }

    @Test
    void saveDraft_refusesAnUnsafeUrl_andLeavesThePageAsItWas() {
        PageView created = pageService.createPage(draft("a", null, sections("x"), null));
        PageView before = pageService.get(created.id());   // as the database keeps it: jsonb does not keep the order of the keys

        assertThrows(PageValidationException.class,
                () -> pageService.saveDraft(before.id(), before.version(), draft("a", null, contentWithHref(UNSAFE), null)));

        assertEquals(before, pageService.get(before.id()));
    }

    // ── Publish and restore: what was stored before the rule ──────────────────

    @Test
    void publish_refusesADraftThatWasStoredBeforeTheRule_inTheSections_theSeoFields_andTheSnapshot() {
        for (String[] old : new String[][] {
                {"content", contentWithHref(UNSAFE).toString(), "'content' bei /0/content/buttons/primary/href"},
                {"seo", "{\"canonicalUrl\":\"" + UNSAFE + "\"}", "'seo' bei /canonicalUrl"},
                {"translations_snapshot", "{\"en\":{\"section.hero.buttons.primary.href\":\"" + UNSAFE + "\"}}",
                        "'translationsSnapshot' bei /en/section.hero.buttons.primary.href"}}) {
            PageView created = pageService.createPage(draft("a", null, sections("x"), null));
            storeOldContent(created.draftRevisionId(), old[0], old[1]);
            PageView before = pageService.get(created.id());

            PageValidationException refused = assertThrows(PageValidationException.class,
                    () -> pageService.publish(before.id(), before.version()), old[0]);

            assertTrue(refused.getMessage().contains(old[2]), refused.getMessage());
            assertEquals(before, pageService.get(created.id()), "the page stays as it was");
            assertEquals(PageState.DRAFT, pageService.get(created.id()).state());
            assertThrows(PageNotFoundException.class, () -> pageService.getPublicPage("a"));
            wipePages();
        }
    }

    @Test
    void restore_refusesAnOldRevisionWithAnUnsafeUrl_andChangesNothing() {
        Published twice = publishedTwice("a");
        storeOldContent(twice.history(), "content", contentWithHref(UNSAFE).toString());
        PageView before = pageService.get(twice.page().id());

        PageValidationException refused = assertThrows(PageValidationException.class,
                () -> pageService.restore(before.id(), twice.history(), before.version()));

        assertTrue(refused.getMessage().contains("/0/content/buttons/primary/href"), refused.getMessage());
        assertEquals(before, pageService.get(before.id()));
    }

    // ── Import ────────────────────────────────────────────────────────────────

    @Test
    void import_refusesAnUnsafeUrlInACurrentRevision_butTakesOneFromTheHistoryAsItIs() {
        Published twice = publishedTwice("a");
        storeOldContent(twice.history(), "content", contentWithHref(UNSAFE).toString());   // stored before the rule, and not served: it is history
        String oldText = contentOf(twice.history());

        // a history revision is taken over: a backup must not be refused later than it was written ...
        assertEquals(2, transfer.importDocument(transfer.export(), true).revisions());
        assertEquals(oldText, contentOf(twice.history()), "taken over as it was");

        // ... but what the site serves has to be safe
        storeOldContent(twice.page().publishedRevisionId(), "content", contentWithHref(UNSAFE).toString());
        JsonNode export = transfer.export();
        Mirror before = mirror();

        ImportRejectedException refused = assertThrows(ImportRejectedException.class, () -> transfer.importDocument(export, true));

        assertTrue(refused.getMessage().contains("revisions[") && refused.getMessage().contains("Ungültige URL in 'content'"), refused.getMessage());
        assertEquals(before, mirror(), "a refused import changes nothing");
    }

    // ── What is already stored: reported, blocks the cutover, never changed ───

    private static List<Finding> findings(Report report, String code) {
        return report.findings().stream().filter(finding -> finding.code().equals(code)).toList();
    }

    private static boolean blockedByUrls(VerifyResult verified) {
        return verified.cutoverBlockers().stream().anyMatch(blocker -> blocker.contains("URL"));
    }

    @Test
    void settingsThatHoldAnUnsafeUrl_areCopiedAsTheyAre_reportedByRunAndVerify_andBlockTheCutover() {
        // written past the controller, as the values from before the check were
        set("content.hero.buttons", "{\"primary\":{\"label\":\"A\",\"href\":\"" + UNSAFE + "\"}}");
        set("seo.canonicalUrl", UNSAFE);

        RunResult result = migration.run(false);   // no exception: the migration copies what the Settings hold, it does not judge it

        String copied = pageService.get(idOf("home")).draft().content().toString();
        assertTrue(copied.contains(UNSAFE), "carried over as it was, nothing repaired or dropped: " + copied);
        List<Finding> found = findings(result.report(), PageContentAudit.UNSAFE_URL);
        assertEquals(1, found.size(), found.toString());
        assertEquals("home", found.get(0).subject());
        assertTrue(found.get(0).message().contains("Ungültige URL in 'content' bei /") && found.get(0).message().contains("/href: "), found.get(0).message());
        assertTrue(found.get(0).message().contains("Ungültige URL in 'seo' bei /canonicalUrl: "), found.get(0).message());

        VerifyResult verified = migration.verify();
        assertEquals(result.report(), verified.report(), "a run and verify say the same");
        assertTrue(verified.cutoverBlockers().stream().anyMatch(blocker -> blocker.contains("URL") && blocker.contains("home: ")),
                verified.cutoverBlockers().toString());
    }

    @Test
    void afterTheSettingsAreFixed_aRunRebuildsTheMirror_andNoUrlBlockerIsLeft() {
        set("content.hero.buttons", "{\"primary\":{\"label\":\"A\",\"href\":\"" + UNSAFE + "\"}}");
        migration.run(false);
        set("content.hero.buttons", "{\"primary\":{\"label\":\"A\",\"href\":\"#contact\"}}");

        RunResult fixed = migration.run(false);

        assertEquals(List.of(), findings(fixed.report(), PageContentAudit.UNSAFE_URL));
        assertFalse(blockedByUrls(migration.verify()));
    }

    @Test
    void anEditorsPageWithAnUnsafeCurrentRevision_blocksTheCutoverToo_untilTheFixIsPublished() {
        migration.run(false);
        PageView mine = pageService.createPage(draft("mine", null, sections("x"), null));
        storeOldContent(mine.draftRevisionId(), "content", contentWithHref(UNSAFE).toString());   // stored before the rule

        VerifyResult verified = migration.verify();

        List<Finding> found = findings(verified.report(), PageContentAudit.UNSAFE_URL);
        assertEquals(1, found.size(), found.toString());
        assertEquals("Seite " + mine.id() + " (mine)", found.get(0).subject());
        assertTrue(blockedByUrls(verified), verified.cutoverBlockers().toString());

        PageView fixed = pageService.saveDraft(mine.id(), pageService.get(mine.id()).version(), draft("mine", null, sections("x"), null));
        assertFalse(blockedByUrls(migration.verify()), "a draft that is fixed is enough while nothing is published");
        pageService.publish(fixed.id(), fixed.version());
        assertEquals(List.of(), findings(migration.verify().report(), PageContentAudit.UNSAFE_URL));
    }

    @Test
    void anUnsafeUrlInAPublishedRevisionThatAnEditorHasEditedSince_isToldApartFromTheDraft() {
        migration.run(false);
        PageView page = publishedTwice("mine").page();
        PageView editing = pageService.saveDraft(page.id(), page.version(), draft("mine", null, sections("z"), null));
        storeOldContent(editing.publishedRevisionId(), "content", contentWithHref(UNSAFE).toString());

        List<Finding> found = findings(migration.verify().report(), PageContentAudit.UNSAFE_URL);

        assertEquals(1, found.size(), found.toString());
        assertEquals("Seite " + page.id() + " (mine) (veröffentlicht)", found.get(0).subject());
    }

    @Test
    void anUnsafeUrlInAnOldRevision_isReported_doesNotBlock_andIsNeverChanged() {
        migration.run(false);
        Published twice = publishedTwice("mine");
        storeOldContent(twice.history(), "content", contentWithHref(UNSAFE).toString());
        String before = contentOf(twice.history());
        long revisions = jdbc.queryForObject("SELECT count(*) FROM page_revisions WHERE page_id = ?", Long.class, twice.page().id());

        VerifyResult verified = migration.verify();
        migration.run(true);   // a rebuild of the mirror: the pages of the editors are not part of it

        List<Finding> old = findings(verified.report(), PageContentAudit.UNSAFE_URL_IN_HISTORY);
        assertEquals(1, old.size(), old.toString());
        assertEquals("Seite " + twice.page().id() + " (mine)", old.get(0).subject());
        assertTrue(old.get(0).message().contains("Revision " + twice.history() + ": Ungültige URL in 'content' bei /0/content/"), old.get(0).message());
        assertEquals(List.of(), findings(verified.report(), PageContentAudit.UNSAFE_URL));
        assertFalse(blockedByUrls(verified), "history is never served, and a restore refuses it: it does not hold the cutover back");
        assertEquals(before, contentOf(twice.history()), "nothing rewritten");
        assertEquals(revisions, jdbc.queryForObject("SELECT count(*) FROM page_revisions WHERE page_id = ?", Long.class, twice.page().id()),
                "nothing deleted");
    }
}
