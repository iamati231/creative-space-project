package de.creativespace.backend.pages;

import de.creativespace.backend.pages.LegacyContentMapper.Finding;
import de.creativespace.backend.pages.LegacyPagesMigration.VerifyResult;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageNotFoundException;
import de.creativespace.backend.pages.PageService.PageState;
import de.creativespace.backend.pages.PageService.PageValidationException;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PageService.PublicPageView;
import de.creativespace.backend.pages.PageService.RevisionView;
import de.creativespace.backend.pages.PagesTransfer.ImportRejectedException;
import de.creativespace.backend.pages.PagesTransfer.ImportResult;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import java.util.stream.Stream;

import static de.creativespace.backend.pages.PageTestJson.json;
import static de.creativespace.backend.pages.PageTestJson.section;
import static de.creativespace.backend.pages.PageTestJson.sections;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.params.provider.Arguments.arguments;

/**
 * Revisions that are only history: no page points at them, the site never serves them and an editor never opens them (#33, #34,
 * #83). They may predate the section schema and the URL rules (the migration copies what the Settings hold, a page was written
 * before a rule existed), and a backup must not be refused later than it was written, so an import takes them over as they are.
 * What that exemption is not, and the tests pin it:
 * <ul>
 *   <li>no way in for what is current: the same revision, as soon as a page points at it, is refused like any write;</li>
 *   <li>no way to become current: a restore checks the revision again, and a refused write changes nothing;</li>
 *   <li>no exemption from what the tables guarantee: foreign keys, assignments, shapes, sizes and storability are checked
 *       for every revision;</li>
 *   <li>no silence: the audit reports it (history does not hold the cutover back, what is current does), for every page alike.</li>
 * </ul>
 */
class PageHistoryTest extends AbstractLegacyMigrationTest {

    private static final String UNSAFE = "javascript:alert(1)";

    /** One way a revision can predate the rules: what is stored where, and what a refusal of it says. */
    private record Old(String name, String column, String json, String refusal) {
        @Override
        public String toString() {
            return name;
        }
    }

    private static final Old SCHEMA = new Old("a section the schema does not know", "content",
            "[{\"id\":\"s\",\"type\":\"carousel\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"s\",\"content\":{}}]",
            "verletzt das Schema der Abschnitte");
    private static final Old URL_IN_SECTION = new Old("an unsafe link in a section", "content",
            "[" + section("s", "{\"buttons\":{\"primary\":{\"href\":\"" + UNSAFE + "\"}}}") + "]",
            "Ungültige URL in 'content' bei /0/content/buttons/primary/href");
    private static final Old URL_IN_SEO = new Old("an unsafe canonical URL", "seo",
            "{\"canonicalUrl\":\"" + UNSAFE + "\"}", "Ungültige URL in 'seo' bei /canonicalUrl");
    private static final Old URL_IN_SNAPSHOT = new Old("an unsafe link in the translation snapshot", "translations_snapshot",
            "{\"en\":{\"section.hero.buttons.primary.href\":\"" + UNSAFE + "\"}}",
            "Ungültige URL in 'translationsSnapshot' bei /en/section.hero.buttons.primary.href");
    private static final List<Old> OLD = List.of(SCHEMA, URL_IN_SECTION, URL_IN_SEO, URL_IN_SNAPSHOT);

    @Autowired
    private PageService pageService;

    @Autowired
    private PagesTransfer transfer;

    @Autowired
    private LegacyPagesMigration migration;

    // ── Setup ─────────────────────────────────────────────────────────────────

    private static PageDraft draft(String slug, String sectionId) {
        return new PageDraft(slug, "Titel", false, sections(sectionId), null);
    }

    /** A page published again and again: its first {@code old} revisions are history now, the last one is what it points at. */
    private record Paged(PageView page, List<Long> old) {}

    private Paged publishedAgain(String slug, int old) {
        PageView page = pageService.createPage(draft(slug, "v0"));
        page = pageService.publish(page.id(), page.version());
        List<Long> history = new ArrayList<>();
        for (int i = 1; i <= old; i++) {
            history.add(page.publishedRevisionId());
            page = pageService.saveDraft(page.id(), page.version(), draft(slug, "v" + i));
            page = pageService.publish(page.id(), page.version());
        }
        return new Paged(page, history);
    }

    /** What the service no longer lets in: content stored before the rule existed, written past it. */
    private void store(long revisionId, Old old) {
        assertEquals(1, jdbc.update("UPDATE page_revisions SET " + old.column() + " = ?::jsonb WHERE id = ?", old.json(), revisionId));
    }

    /** Everything the API shows about one page: the admin view, every revision, and what the public sees. */
    private record Observed(PageView page, List<RevisionView> revisions, PublicPageView served) {}

    private Observed observe(Long pageId) {
        PageView page = pageService.get(pageId);
        return new Observed(page, pageService.revisions(pageId), page.activeSlug() == null ? null : pageService.getPublicPage(page.activeSlug()));
    }

    private static ObjectNode rowOf(JsonNode rows, long id) {
        for (JsonNode row : rows) {
            if (row.get("id").longValue() == id) {
                return (ObjectNode) row;
            }
        }
        throw new AssertionError("no row " + id);
    }

    private static List<Finding> findings(VerifyResult verified, String code) {
        return verified.report().findings().stream().filter(finding -> finding.code().equals(code)).toList();
    }

    private static boolean blockedBy(VerifyResult verified, String reason) {
        return verified.cutoverBlockers().stream().anyMatch(blocker -> blocker.contains(reason));
    }

    private static final String SCHEMA_BLOCKER = "Abschnitte verletzen das Schema";
    private static final String URL_BLOCKER = "Seiten enthalten URLs, die nicht verwendet werden dürfen";

    // ── Export and import ─────────────────────────────────────────────────────

    @Test
    void history_thatBreaksTheRules_goesThroughExportAndImportAsItWas_isReported_andDoesNotHoldTheCutoverBack() {
        migration.run(false);
        Paged mine = publishedAgain("mine", OLD.size());
        for (int i = 0; i < OLD.size(); i++) {
            store(mine.old().get(i), OLD.get(i));
        }
        JsonNode exported = transfer.export();
        Observed before = observe(mine.page().id());
        wipePages();

        ImportResult imported = transfer.importDocument(exported, false);

        assertEquals(exported.get("revisions").size(), imported.revisions());
        assertEquals(exported, transfer.export(), "lossless: every revision as it was, the ones that break the rules included");
        assertEquals(before, observe(mine.page().id()));

        // reported, one finding per page and rule ...
        VerifyResult verified = migration.verify();
        String subject = "Seite " + mine.page().id() + " (mine)";
        List<Finding> schema = findings(verified, PageContentAudit.SCHEMA_VIOLATION_IN_HISTORY);
        assertEquals(1, schema.size(), schema.toString());
        assertEquals(subject, schema.get(0).subject());
        assertTrue(schema.get(0).message().startsWith("Revision " + mine.old().get(0) + ": /0/"), schema.get(0).message());
        List<Finding> urls = findings(verified, PageContentAudit.UNSAFE_URL_IN_HISTORY);
        assertEquals(1, urls.size(), urls.toString());
        assertEquals(subject, urls.get(0).subject());
        for (int i = 1; i < OLD.size(); i++) {
            assertTrue(urls.get(0).message().contains("Revision " + mine.old().get(i) + ": Ungültige URL in "), urls.get(0).message());
        }
        // ... and none of it is current
        assertEquals(List.of(), findings(verified, PageContentAudit.SCHEMA_VIOLATION));
        assertEquals(List.of(), findings(verified, PageContentAudit.UNSAFE_URL));
        assertFalse(blockedBy(verified, SCHEMA_BLOCKER), verified.cutoverBlockers().toString());
        assertFalse(blockedBy(verified, URL_BLOCKER), verified.cutoverBlockers().toString());
    }

    static Stream<Arguments> kindsAsACurrentRevision() {
        return OLD.stream().flatMap(kind -> Stream.of("draftRevisionId", "publishedRevisionId").map(pointer -> arguments(kind, pointer)));
    }

    @ParameterizedTest(name = "{0}, as the {1}")
    @MethodSource("kindsAsACurrentRevision")
    void theSameRevision_asTheDraftOrThePublishedRevisionOfItsPage_isRefusedByTheImport(Old kind, String pointer) {
        Paged mine = publishedAgain("mine", 1);
        long old = mine.old().get(0);
        store(old, kind);
        ObjectNode document = (ObjectNode) transfer.export();
        rowOf(document.get("pages"), mine.page().id()).put(pointer, old);   // a page points at it now: it is current
        JsonNode exportBefore = transfer.export();
        Mirror before = mirror();

        ImportRejectedException refused = assertThrows(ImportRejectedException.class, () -> transfer.importDocument(document, true));

        assertTrue(refused.getMessage().contains("revisions[") && refused.getMessage().contains(kind.refusal()), refused.getMessage());
        assertEquals(before, mirror(), "a refused import changes nothing: no row, no pointer, no audit entry");
        assertEquals(exportBefore, transfer.export());
    }

    // ── Restore ───────────────────────────────────────────────────────────────

    static Stream<Arguments> kinds() {
        return OLD.stream().map(kind -> arguments(kind));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("kinds")
    void restore_ofAHistoryRevisionThatBreaksTheRules_isRefused_namingWhy_andChangesNothing(Old kind) {
        Paged mine = publishedAgain("mine", 1);
        long id = mine.page().id();
        long old = mine.old().get(0);
        store(old, kind);
        Mirror before = mirror();
        Observed observed = observe(id);

        PageValidationException refused = assertThrows(PageValidationException.class,
                () -> pageService.restore(id, old, mine.page().version()));

        assertTrue(refused.getMessage().contains(kind.refusal()), refused.getMessage());
        assertEquals(before, mirror(), "version, pointers, revisions and audit entries are as they were");
        assertEquals(observed, observe(id));
        assertEquals(PageState.PUBLISHED, observed.page().state());
    }

    @Test
    void aValidHistoryRevision_staysRestorable_afterAnExportAndImport_whileTheOneBesideItIsRefused() {
        Paged mine = publishedAgain("mine", 3);
        long valid = mine.old().get(0);
        long invalid = mine.old().get(1);
        store(invalid, SCHEMA);
        JsonNode exported = transfer.export();
        wipePages();
        transfer.importDocument(exported, false);
        PageView page = pageService.get(mine.page().id());
        PublicPageView served = pageService.getPublicPage("mine");
        RevisionView wanted = pageService.revisions(page.id()).stream().filter(revision -> revision.id().equals(valid)).findFirst().orElseThrow();

        PageView restored = pageService.restore(page.id(), valid, page.version());

        PageTestJson.assertJsonEquals(wanted.content(), restored.draft().content());
        assertTrue(restored.version() > page.version());
        assertEquals(PageState.PUBLISHED_WITH_DRAFT, restored.state());
        assertEquals(page.publishedRevisionId(), restored.publishedRevisionId(), "the site still serves what it served");
        assertEquals(served, pageService.getPublicPage("mine"));
        PageView stored = pageService.get(page.id());   // as the database keeps it: the view of the write has finer timestamps
        assertThrows(PageValidationException.class, () -> pageService.restore(page.id(), invalid, stored.version()));
        assertEquals(stored, pageService.get(page.id()), "the refusal changed nothing");
    }

    /**
     * Restore, publish, save and import check what they make current; the moves that check nothing (discard the draft, withdraw
     * the publication) only choose among the revisions a page already points at. So no way of moving a page reaches a history
     * revision that breaks the rules, and none of them changes it.
     */
    @Test
    void noOtherWayOfMovingThePage_makesAHistoryRevisionThatBreaksTheRulesCurrent_orChangesIt() {
        migration.run(false);
        Paged mine = publishedAgain("mine", 2);
        long id = mine.page().id();
        List<Long> history = mine.old();
        store(history.get(0), SCHEMA);
        store(history.get(1), URL_IN_SECTION);
        JsonNode exported = transfer.export();
        wipePages();
        transfer.importDocument(exported, false);
        String rows = "SELECT id, seo::text, content::text, translations_snapshot::text FROM page_revisions WHERE id IN ("
                + history.get(0) + ", " + history.get(1) + ") ORDER BY id";
        var storedHistory = jdbc.queryForList(rows);
        assertEquals(2, storedHistory.size());

        List<PageView> moves = new ArrayList<>();
        PageView page = pageService.saveDraft(id, pageService.get(id).version(), draft("mine", "edit"));   // a draft beside the published revision
        moves.add(page);
        page = pageService.discardDraft(id, page.version());                          // back to the published revision
        moves.add(page);
        page = pageService.saveDraft(id, page.version(), draft("mine", "again"));
        page = pageService.publish(id, page.version());                               // the draft is the published revision now
        moves.add(page);
        page = pageService.unpublish(id, page.version());                             // no pointer at all
        moves.add(page);
        page = pageService.saveDraft(id, page.version(), draft("mine", "last"));
        page = pageService.publish(id, page.version());
        moves.add(page);

        for (PageView move : moves) {
            assertFalse(history.contains(move.draftRevisionId()), "the draft is never a revision that breaks the rules: " + move);
            assertFalse(history.contains(move.publishedRevisionId()), "nor is the published one: " + move);
        }
        assertEquals(storedHistory, jdbc.queryForList(rows), "the history is as it was, however the page moved");
        VerifyResult verified = migration.verify();
        assertEquals(List.of(), findings(verified, PageContentAudit.SCHEMA_VIOLATION));
        assertEquals(List.of(), findings(verified, PageContentAudit.UNSAFE_URL));
        assertEquals(1, findings(verified, PageContentAudit.SCHEMA_VIOLATION_IN_HISTORY).size());
        assertEquals(1, findings(verified, PageContentAudit.UNSAFE_URL_IN_HISTORY).size());
    }

    // ── A refused write changes nothing, whatever the way in ──────────────────

    @Test
    void everyRefusedWrite_leavesTheVersion_theRevisionPointers_andThePublicationAsTheyWere() {
        Paged mine = publishedAgain("mine", 1);
        long id = mine.page().id();
        PageView edited = pageService.saveDraft(id, mine.page().version(), draft("mine", "edit"));   // a draft beside the published revision
        store(mine.old().get(0), SCHEMA);               // the history predates the schema ...
        store(edited.draftRevisionId(), URL_IN_SECTION);   // ... and so does the draft
        long version = edited.version();
        JsonNode exportBefore = transfer.export();
        ObjectNode document = (ObjectNode) transfer.export();
        Mirror before = mirror();
        Observed observed = observe(id);
        assertEquals(PageState.PUBLISHED_WITH_DRAFT, observed.page().state());

        List<Executable> writes = List.of(
                () -> pageService.restore(id, mine.old().get(0), version),
                () -> pageService.publish(id, version),
                () -> pageService.saveDraft(id, version, new PageDraft("mine", "Titel", false, json(SCHEMA.json()), null)),
                () -> pageService.saveDraft(id, version, new PageDraft("mine", "Titel", false, json(URL_IN_SECTION.json()), null)),
                () -> transfer.importDocument(document, true));
        for (int i = 0; i < writes.size(); i++) {
            assertThrows(RuntimeException.class, writes.get(i), "write " + i + " is refused");

            assertEquals(before, mirror(), "write " + i + " left rows, versions, pointers and audit entries as they were");
            assertEquals(observed, observe(id), "write " + i + " left what the API shows as it was");
        }
        assertEquals(exportBefore, transfer.export());
        assertEquals(PageState.PUBLISHED_WITH_DRAFT, pageService.get(id).state());
        assertEquals("mine", pageService.getPublicPage("mine").slug(), "still published");
    }

    // ── What the tables guarantee is checked for every revision ───────────────

    /** The document of two pages with a history each, and the rows a damage reaches for. */
    private record Doc(ObjectNode document, ObjectNode page, ObjectNode history, ObjectNode other, ObjectNode otherHistory) {}

    private static String withNul() {
        return "a" + (char) 0 + "b";
    }

    static Stream<Arguments> damagedHistory() {
        JsonNodeFactory nodes = JsonNodeFactory.instance;
        return Stream.of(
                // the foreign key and the assignment of the revision
                arguments("a page that is not in the export", "gibt es im Export nicht", (Consumer<Doc>) d -> d.history().put("pageId", 999_999)),
                arguments("a page id that is no number", "positive ganze Zahl", (Consumer<Doc>) d -> d.history().put("pageId", "7")),
                arguments("no page id", ".pageId", (Consumer<Doc>) d -> d.history().remove("pageId")),
                arguments("a revision id used twice", "kommt doppelt vor",
                        (Consumer<Doc>) d -> d.history().put("id", d.otherHistory().get("id").longValue())),
                arguments("a revision id that is no number", "positive ganze Zahl", (Consumer<Doc>) d -> d.history().put("id", "x")),
                arguments("a page pointing at the history of another page", "gehört zu einer anderen Seite",
                        (Consumer<Doc>) d -> d.page().put("draftRevisionId", d.otherHistory().get("id").longValue())),
                arguments("a page pointing at a revision that is not in the export", "gibt es im Export nicht",
                        (Consumer<Doc>) d -> d.page().put("publishedRevisionId", 999_999)),
                // the shape of the revision
                arguments("a slug that is no slug", "Ungültiger Slug", (Consumer<Doc>) d -> d.history().put("slug", "Not A Slug")),
                arguments("a blank title", "Titel", (Consumer<Doc>) d -> d.history().put("title", "  ")),
                arguments("a page type nobody knows", "unbekannter Seitentyp", (Consumer<Doc>) d -> d.history().put("pageType", "NOPE")),
                arguments("a negative navOrder", "'navOrder' darf nicht negativ", (Consumer<Doc>) d -> d.history().put("navOrder", -1)),
                arguments("content that is no list", ".content: muss ein JSON-Array", (Consumer<Doc>) d -> d.history().set("content", nodes.objectNode())),
                arguments("content that is null", ".content: muss ein JSON-Array", (Consumer<Doc>) d -> d.history().putNull("content")),
                arguments("seo with a key nobody knows", "unbekannten Schlüssel", (Consumer<Doc>) d -> d.history().set("seo", json("{\"colour\":\"red\"}"))),
                arguments("a snapshot that is a list", "muss ein JSON-Objekt sein", (Consumer<Doc>) d -> d.history().set("translationsSnapshot", json("[]"))),
                arguments("a field nobody knows", "unbekanntes Feld", (Consumer<Doc>) d -> d.history().put("colour", "red")),
                arguments("a missing field", "fehlt", (Consumer<Doc>) d -> d.history().remove("seo")),
                arguments("a time that is none", "kein gültiger Zeitpunkt", (Consumer<Doc>) d -> d.history().put("createdAt", "gestern")),
                // what the database could not store, or what is too much of it
                arguments("content over the size limit", "ist zu groß", (Consumer<Doc>) d -> d.history().set("content",
                        nodes.arrayNode().add(nodes.objectNode().put("id", "x".repeat(PageService.MAX_JSON_LENGTH + 1))))),
                arguments("a character the database cannot store", "nicht gespeichert", (Consumer<Doc>) d -> d.history().set("content",
                        nodes.arrayNode().add(nodes.objectNode().put("id", withNul())))));
    }

    /**
     * The rules about what sections say do not apply to a revision that is only history; everything else does. The history in
     * these documents breaks the rules (so a check that stops at "it is history" would let the damage through), and the
     * damage is what the import has to find.
     */
    @ParameterizedTest(name = "{0}")
    @MethodSource("damagedHistory")
    void aHistoryRevisionThatBreaksWhatTheTablesGuarantee_isRefusedLikeAnyOther_andNothingIsWritten(
            String name, String refusal, Consumer<Doc> damage) {
        Paged mine = publishedAgain("mine", 1);
        Paged other = publishedAgain("other", 1);
        store(mine.old().get(0), URL_IN_SECTION);
        ObjectNode document = (ObjectNode) transfer.export();
        JsonNode exportBefore = transfer.export();
        Mirror before = mirror();
        damage.accept(new Doc(document, rowOf(document.get("pages"), mine.page().id()), rowOf(document.get("revisions"), mine.old().get(0)),
                rowOf(document.get("pages"), other.page().id()), rowOf(document.get("revisions"), other.old().get(0))));

        ImportRejectedException refused = assertThrows(ImportRejectedException.class, () -> transfer.importDocument(document, true));

        assertTrue(refused.getMessage().contains(refusal), () -> name + ": '" + refused.getMessage() + "' does not mention '" + refusal + "'");
        assertEquals(before, mirror());
        assertEquals(exportBefore, transfer.export());
    }

    @Test
    void theHistoryOfAnotherPage_isNotRestorable() {
        Paged mine = publishedAgain("mine", 1);
        Paged other = publishedAgain("other", 1);

        assertThrows(PageNotFoundException.class, () -> pageService.restore(mine.page().id(), other.old().get(0), mine.page().version()),
                "the history of another page is not this page's history");
    }

    // ── The audit judges every page by what it holds, not by its legacy_ref ───

    @Test
    void anEditorsPageThatBreaksTheSchemaNow_blocksTheCutover_andOneOfTheMirrorWhoseHistoryDoes_isOnlyReported() {
        migration.run(false);
        PageView mine = pageService.createPage(draft("mine", "x"));
        store(mine.draftRevisionId(), SCHEMA);   // current: it predates the schema, and an editor opens it
        PageView home = pageService.get(idOf("home"));
        RevisionView first = home.draft();
        PageView edited = pageService.saveDraft(home.id(), home.version(), new PageDraft(first.slug(), first.title(), first.home(), first.type(),
                first.navVisible(), first.navOrder(), first.seo(), sections("edit"), first.translationsSnapshot()));
        pageService.publish(edited.id(), edited.version());
        store(first.id(), SCHEMA);   // history now: no page points at it any more

        VerifyResult verified = migration.verify();

        List<Finding> current = findings(verified, PageContentAudit.SCHEMA_VIOLATION);
        assertEquals(1, current.size(), current.toString());
        assertEquals("Seite " + mine.id() + " (mine)", current.get(0).subject());
        assertTrue(blockedBy(verified, SCHEMA_BLOCKER), verified.cutoverBlockers().toString());
        assertTrue(verified.cutoverBlockers().stream().anyMatch(blocker -> blocker.contains("Seite " + mine.id() + " (mine): /0/")),
                verified.cutoverBlockers().toString());
        List<Finding> history = findings(verified, PageContentAudit.SCHEMA_VIOLATION_IN_HISTORY);
        assertEquals(1, history.size(), history.toString());
        assertEquals("home", history.get(0).subject());
        assertTrue(history.get(0).message().startsWith("Revision " + first.id() + ": /0/"), history.get(0).message());

        PageView fixed = pageService.saveDraft(mine.id(), pageService.get(mine.id()).version(), draft("mine", "x"));
        VerifyResult after = migration.verify();
        assertEquals(List.of(), findings(after, PageContentAudit.SCHEMA_VIOLATION), "a fixed draft is enough while nothing is published");
        assertFalse(blockedBy(after, SCHEMA_BLOCKER), after.cutoverBlockers().toString());
        assertEquals(1, findings(after, PageContentAudit.SCHEMA_VIOLATION_IN_HISTORY).size(), "the history is still reported");
        assertEquals(PageState.DRAFT, pageService.get(fixed.id()).state());
    }

    @Test
    void aLongHistoryThatBreaksTheRules_isOneFindingPerPage_namingTheNewestRevisions_andCountingTheRest() {
        migration.run(false);
        Paged mine = publishedAgain("mine", 7);
        mine.old().forEach(revision -> store(revision, SCHEMA));
        List<Long> newestFirst = new ArrayList<>(mine.old().reversed());

        List<Finding> history = findings(migration.verify(), PageContentAudit.SCHEMA_VIOLATION_IN_HISTORY);

        assertEquals(1, history.size(), history.toString());
        String message = history.get(0).message();
        assertTrue(message.startsWith("Revision " + newestFirst.get(0) + ": /0/"), message);
        assertTrue(message.contains("Revision " + newestFirst.get(1) + ": /0/") && message.contains("Revision " + newestFirst.get(2) + ": /0/"), message);
        assertFalse(message.contains("Revision " + newestFirst.get(3) + ":"), "only the newest three are named: " + message);
        assertTrue(message.endsWith("4 weitere Revisionen"), "the other four are counted: " + message);
    }
}
