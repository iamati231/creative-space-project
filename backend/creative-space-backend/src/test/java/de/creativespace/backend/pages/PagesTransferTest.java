package de.creativespace.backend.pages;

import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageState;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PagesTransfer.ImportRefusedException;
import de.creativespace.backend.pages.PagesTransfer.ImportRejectedException;
import de.creativespace.backend.pages.PagesTransfer.ImportResult;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.params.provider.Arguments.arguments;

/**
 * Export and import of the page tables (#33), against PostgreSQL. The proof that matters for a rollback: export,
 * wipe, import, export again, and the two documents, every page's state and what the public site serves are equal.
 */
class PagesTransferTest extends AbstractLegacyMigrationTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    private PagesTransfer transfer;

    @Autowired
    private PageService pages;

    @Autowired
    private LegacyPagesMigration migration;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Autowired
    private DataSource dataSource;

    private static JsonNode json(String text) {
        return JSON.readTree(text);
    }

    /** An export of empty tables. */
    private static ObjectNode emptyExport() {
        ObjectNode empty = JsonNodeFactory.instance.objectNode();
        empty.put("formatVersion", 1);
        empty.putArray("pages");
        empty.putArray("revisions");
        return empty;
    }

    private static Set<String> fieldNames(JsonNode node) {
        Set<String> names = new HashSet<>();
        node.propertyNames().forEach(names::add);
        return names;
    }

    /**
     * Five pages from the migration (home, blog index, three posts, one of them a draft) and four an editor made:
     * one published and edited again, one published and unpublished again (no pointers left, history kept),
     * one draft only, one with an older revision restored. Unicode, nested arrays, a number jsonb rewrites, SEO,
     * navigation and translation snapshots are in there.
     */
    private void richState() {
        migration.run(false);

        PageView kontakt = pages.createPage(new PageDraft("kontakt", "Kontakt", false, PageType.STANDARD, true, 3,
                json("{\"title\":\"Kontakt\",\"description\":\"So erreichen Sie uns\",\"robotsIndex\":true}"),
                json("[" + PageTestJson.section("c1", "{\"body\":\"Schöne Grüße 日本語 🎉\",\"n\":1e2,\"list\":[1,2,{\"x\":null}]}") + "]"),
                json("{\"en\":{\"title\":\"Contact\"}}")));
        kontakt = pages.publish(kontakt.id(), kontakt.version());
        pages.saveDraft(kontakt.id(), kontakt.version(), new PageDraft("kontakt", "Kontakt neu", false, PageType.STANDARD,
                false, 4, null, json("[" + PageTestJson.section("c1", "{\"body\":\"Neuer Text\"}") + "]"), null));

        PageView alt = pages.createPage(new PageDraft("alt", "Alt", false, json("[]"), null));
        alt = pages.publish(alt.id(), alt.version());
        pages.unpublish(alt.id(), alt.version());

        pages.createPage(new PageDraft("entwurf", "Entwurf", false, json("[" + PageTestJson.section("e1") + "]"), null));

        PageView agb = pages.createPage(new PageDraft("agb", "AGB", false, json("[" + PageTestJson.section("a1", "{\"v\":1}") + "]"), null));
        agb = pages.publish(agb.id(), agb.version());
        agb = pages.saveDraft(agb.id(), agb.version(), new PageDraft("agb", "AGB 2", false, json("[" + PageTestJson.section("a1", "{\"v\":2}") + "]"), null));
        pages.restore(agb.id(), agb.publishedRevisionId(), agb.version());
    }

    private record Observed(List<PageView> views, List<List<PageService.RevisionView>> revisions, Map<String, PageService.PublicPageView> publicPages) {}

    /** Everything the API shows about the pages: the admin views, every revision, the public pages. */
    private Observed observe() {
        List<PageView> views = jdbc.queryForList("SELECT id FROM pages ORDER BY id", Long.class).stream().map(pages::get).toList();
        List<List<PageService.RevisionView>> revisions = views.stream().map(view -> pages.revisions(view.id())).toList();
        Map<String, PageService.PublicPageView> publicPages = new TreeMap<>();
        for (PageView view : views) {
            if (view.activeSlug() != null) {
                publicPages.put(view.activeSlug(), pages.getPublicPage(view.activeSlug()));
            }
        }
        return new Observed(views, revisions, publicPages);
    }

    private long importAudits() {
        return jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'PAGES_IMPORT'", Long.class);
    }

    private static ObjectNode page(JsonNode document, String legacyRef) {
        for (JsonNode page : document.get("pages")) {
            if (legacyRef.equals(page.get("legacyRef").stringValue())) {
                return (ObjectNode) page;
            }
        }
        throw new AssertionError("no page " + legacyRef);
    }

    private static ObjectNode revision(JsonNode document, long id) {
        for (JsonNode revision : document.get("revisions")) {
            if (revision.get("id").longValue() == id) {
                return (ObjectNode) revision;
            }
        }
        throw new AssertionError("no revision " + id);
    }

    private static ObjectNode publishedRevisionOf(JsonNode document, String legacyRef) {
        return revision(document, page(document, legacyRef).get("publishedRevisionId").longValue());
    }

    // ── The proof ─────────────────────────────────────────────────────────────

    @Test
    void exportWipeImportExport_givesTheSameDocument_theSameStates_andTheSamePublicSite() {
        richState();
        JsonNode before = transfer.export();
        Observed observedBefore = observe();
        assertEquals(Set.of(PageState.PUBLISHED, PageState.PUBLISHED_WITH_DRAFT, PageState.DRAFT, PageState.UNPUBLISHED),
                observedBefore.views().stream().map(PageView::state).collect(Collectors.toSet()));
        wipePages();
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM page_revisions", Long.class));
        long audits = importAudits();

        ImportResult result = transfer.importDocument(before, false);

        assertEquals(audits + 1, importAudits());

        assertEquals(before.get("pages").size(), result.pages());
        assertEquals(before.get("revisions").size(), result.revisions());
        assertEquals(before, transfer.export());
        assertEquals(observedBefore, observe());
    }

    @Test
    void import_keepsUnknownContentFields_atEveryDepth_inEveryRevision() {
        JsonNode withExtras = json("[" + PageTestJson.section("h", "{\"title\":\"T\",\"mystery\":{\"deep\":[1,{\"x\":null}]},\"rel\":\"nofollow\"}") + "]");
        PageView page = pages.createPage(new PageDraft("extras", "Extras", false, withExtras, null));
        page = pages.publish(page.id(), page.version());
        JsonNode document = transfer.export();
        assertTrue(document.toString().contains("mystery"), "the unknown field is in the exported document");
        wipePages();

        transfer.importDocument(document, false);

        PageTestJson.assertJsonEquals(withExtras, pages.get(page.id()).published().content());
        PageTestJson.assertJsonEquals(withExtras, pages.getPublicPage("extras").content());
        assertEquals(document, transfer.export());
    }

    @Test
    void afterTheImport_idsContinueBehindTheHighestOne_andTheImportedPagesAreEditableWithTheirExportedVersion() {
        richState();
        JsonNode document = transfer.export();
        long highestPage = jdbc.queryForObject("SELECT max(id) FROM pages", Long.class);
        long highestRevision = jdbc.queryForObject("SELECT max(id) FROM page_revisions", Long.class);
        wipePages();
        // the sequences are far ahead of the document's ids by now; a restore must not depend on that either way
        transfer.importDocument(document, false);

        PageView created = pages.createPage(new PageDraft("neu", "Neu", false, json("[]"), null));
        assertEquals(highestPage + 1, created.id());
        assertEquals(highestRevision + 1, created.draftRevisionId());

        PageView home = pages.get(page(document, "home").get("id").longValue());
        PageView saved = pages.saveDraft(home.id(), home.version(), new PageDraft("home", "Startseite neu", true,
                json("[]"), null));
        assertEquals(home.version() + 1, saved.version());
        assertEquals(PageState.PUBLISHED_WITH_DRAFT, saved.state());
    }

    @Test
    void theMigrationsMirror_isStillCleanAfterARoundTrip_soTheCutoverCanBeUndone() {
        richState();
        List<String> editedBefore = migration.verify().editedPages();
        JsonNode document = transfer.export();
        wipePages();

        transfer.importDocument(document, false);

        LegacyPagesMigration.VerifyResult verify = migration.verify();
        assertEquals(List.of(), verify.deviations());
        assertEquals(editedBefore, verify.editedPages(), "ids and versions survive the import, so the reference point of the last run still fits");
        assertEquals(PAGES, legacyPageCount());
        assertEquals(LegacyPagesMigration.Outcome.UNCHANGED, migration.run(false).outcome());
    }

    @Test
    void theExport_describesEveryPageAndRevision_withTheirPointersAndDocuments() {
        richState();

        JsonNode document = transfer.export();

        assertEquals(1, document.get("formatVersion").intValue());
        assertEquals(jdbc.queryForObject("SELECT count(*) FROM pages", Long.class), (long) document.get("pages").size());
        assertEquals(jdbc.queryForObject("SELECT count(*) FROM page_revisions", Long.class), (long) document.get("revisions").size());
        ObjectNode home = page(document, "home");
        assertEquals(home.get("publishedRevisionId"), home.get("draftRevisionId"));
        assertTrue(home.get("activeIsHome").booleanValue());
        assertEquals("home", home.get("activeSlug").stringValue());
        assertEquals("home", publishedRevisionOf(document, "home").get("slug").stringValue());
        assertEquals("BLOG_POST", publishedRevisionOf(document, "blog-post:0").get("pageType").stringValue());
        // a page an editor made has no legacy ref, and an unpublished one no pointers
        ObjectNode alt = null;
        for (JsonNode page : document.get("pages")) {
            if (page.get("legacyRef").isNull() && page.get("draftRevisionId").isNull()) {
                alt = (ObjectNode) page;
            }
        }
        assertTrue(alt != null && alt.get("publishedRevisionId").isNull() && alt.get("activeSlug").isNull());
        // jsonb has rewritten 1e2: the export shows what is stored
        assertTrue(document.toString().contains("\"n\":100"));
        assertTrue(document.toString().contains("Schöne Grüße 日本語 🎉"));
    }

    // ── Import modes ──────────────────────────────────────────────────────────

    @Test
    void withoutReplace_aNonEmptyDatabaseIsRefused_andNothingChanges() {
        richState();
        JsonNode document = transfer.export();
        pages.createPage(new PageDraft("extra", "Extra", false, json("[]"), null));
        JsonNode before = transfer.export();
        long audits = importAudits();

        ImportRefusedException refused = assertThrows(ImportRefusedException.class, () -> transfer.importDocument(document, false));

        assertTrue(refused.getMessage().contains("mode=REPLACE"));
        assertEquals(before, transfer.export());
        assertEquals(audits, importAudits());
    }

    @Test
    void withReplace_theTablesBecomeTheExport_whateverIsThereNow() {
        richState();
        JsonNode document = transfer.export();
        long kontaktId = idOfSlug("kontakt");
        pages.createPage(new PageDraft("extra", "Extra", false, json("[]"), null));
        PageView kontakt = pages.get(kontaktId);
        pages.saveDraft(kontaktId, kontakt.version(), new PageDraft("kontakt", "Geändert", false, json("[]"), null));
        pages.unpublish(pages.get(idOfSlug("agb")).id(), pages.get(idOfSlug("agb")).version());
        assertNotEquals(document, transfer.export());

        ImportResult result = transfer.importDocument(document, true);

        assertTrue(result.replaced());
        assertEquals(document, transfer.export());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM pages p JOIN page_revisions r ON r.id = p.draft_revision_id WHERE r.slug = 'extra'", Long.class));
    }

    /** One page is enough: the check is "not empty", not "more than one". */
    @Test
    void aSingleExistingPage_isEnoughToRefuseAnImportWithoutReplace_andReplaceRemovesIt() {
        richState();
        JsonNode document = transfer.export();
        wipePages();
        pages.createPage(new PageDraft("einzig", "Einzig", false, json("[]"), null));
        JsonNode before = transfer.export();
        long audits = importAudits();

        ImportRefusedException refused = assertThrows(ImportRefusedException.class, () -> transfer.importDocument(document, false));

        assertTrue(refused.getMessage().contains("(1 Seiten)") && refused.getMessage().contains("mode=REPLACE"), refused.getMessage());
        assertEquals(before, transfer.export());
        assertEquals(audits, importAudits());

        transfer.importDocument(document, true);

        assertEquals(document, transfer.export());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM page_revisions WHERE slug = 'einzig'", Long.class));
    }

    @Test
    void withReplace_anEmptyDatabaseIsFine_andAnEmptyExportEmptiesEverything() {
        richState();
        ObjectNode empty = emptyExport();

        ImportResult result = transfer.importDocument(empty, true);

        assertEquals(new ImportResult(0, 0, true), result);
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM pages", Long.class));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM page_revisions", Long.class));
        // and the tables work again from a clean start: both id sequences were put behind the highest id (none: they start again)
        PageView created = pages.createPage(new PageDraft("neu", "Neu", false, json("[]"), null));
        assertEquals(1, created.id());
        assertEquals(1, created.draftRevisionId());

        assertEquals(new ImportResult(0, 0, true), transfer.importDocument(empty, true));
    }

    /**
     * An export restored into a database whose sequences have not got that far (a fresh staging database): the
     * ids of the document are far above anything the sequences handed out, so the next page and the next revision
     * only get unused ids if both sequences were moved up behind the highest imported id.
     */
    @Test
    void idsFarAboveTheSequences_arePassedOn_theNextPageAndTheNextRevisionContinueBehindThem() {
        richState();
        ObjectNode document = (ObjectNode) transfer.export();
        long shift = 1_000_000_000L;
        long highestPage = 0;
        long highestRevision = 0;
        for (JsonNode node : document.get("pages")) {
            ObjectNode page = (ObjectNode) node;
            page.put("id", page.get("id").longValue() + shift);
            shiftPointer(page, "draftRevisionId", shift);
            shiftPointer(page, "publishedRevisionId", shift);
            highestPage = Math.max(highestPage, page.get("id").longValue());
        }
        for (JsonNode node : document.get("revisions")) {
            ObjectNode revision = (ObjectNode) node;
            revision.put("id", revision.get("id").longValue() + shift);
            revision.put("pageId", revision.get("pageId").longValue() + shift);
            highestRevision = Math.max(highestRevision, revision.get("id").longValue());
        }

        try {
            transfer.importDocument(document, true);

            PageView created = pages.createPage(new PageDraft("neu", "Neu", false, json("[]"), null));

            assertEquals(highestPage + 1, created.id());
            assertEquals(highestRevision + 1, created.draftRevisionId());
            assertEquals(document.get("pages").size() + 1L, (long) jdbc.queryForObject("SELECT count(*) FROM pages", Long.class));
        } finally {
            // the sequences are shared with every other test: put them back to the start
            transfer.importDocument(emptyExport(), true);
        }
    }

    private static void shiftPointer(ObjectNode page, String field, long shift) {
        if (!page.get(field).isNull()) {
            page.put(field, page.get(field).longValue() + shift);
        }
    }

    private long idOfSlug(String slug) {
        return jdbc.queryForObject("SELECT p.id FROM pages p JOIN page_revisions r ON r.id = p.draft_revision_id WHERE r.slug = ?", Long.class, slug);
    }

    // ── Documents that are not consistent exports ─────────────────────────────

    static Stream<org.junit.jupiter.params.provider.Arguments> rejectedDocuments() {
        return Stream.of(
                // the document
                arguments("formatVersion 2", "formatVersion", (Consumer<ObjectNode>) d -> d.put("formatVersion", 2)),
                arguments("formatVersion as text", "formatVersion", (Consumer<ObjectNode>) d -> d.put("formatVersion", "1")),
                arguments("no formatVersion", "formatVersion", (Consumer<ObjectNode>) d -> d.remove("formatVersion")),
                arguments("an unknown top-level field", "unbekanntes Feld", (Consumer<ObjectNode>) d -> d.put("extra", 1)),
                arguments("pages that are not an array", "JSON-Arrays", (Consumer<ObjectNode>) d -> d.put("pages", "x")),
                arguments("no revisions", "JSON-Arrays", (Consumer<ObjectNode>) d -> d.remove("revisions")),
                arguments("a page that is not an object", "JSON-Objekt", (Consumer<ObjectNode>) d -> ((ArrayNode) d.get("pages")).add("x")),
                // pages
                arguments("a duplicate page id", "kommt doppelt vor", (Consumer<ObjectNode>) d -> page(d, "blog-index").put("id", page(d, "home").get("id").longValue())),
                arguments("page id 0", "positive ganze Zahl", (Consumer<ObjectNode>) d -> page(d, "home").put("id", 0)),
                arguments("page id as text", "positive ganze Zahl", (Consumer<ObjectNode>) d -> page(d, "home").put("id", "1")),
                arguments("a page id the sequence cannot continue behind", "positive ganze Zahl", (Consumer<ObjectNode>) d -> {
                    long home = page(d, "home").get("id").longValue();
                    page(d, "home").put("id", Long.MAX_VALUE);
                    for (JsonNode revision : d.get("revisions")) {
                        if (revision.get("pageId").longValue() == home) {
                            ((ObjectNode) revision).put("pageId", Long.MAX_VALUE);
                        }
                    }
                }),
                arguments("a negative version", "ab 0", (Consumer<ObjectNode>) d -> page(d, "home").put("version", -1)),
                arguments("a blank legacyRef", "darf nicht leer sein", (Consumer<ObjectNode>) d -> page(d, "home").put("legacyRef", " ")),
                arguments("a duplicate legacyRef", "legacyRef: 'home' kommt doppelt vor", (Consumer<ObjectNode>) d -> page(d, "blog-index").put("legacyRef", "home")),
                arguments("an unknown page field", "unbekanntes Feld", (Consumer<ObjectNode>) d -> page(d, "home").put("colour", "red")),
                arguments("a missing page field", "fehlt", (Consumer<ObjectNode>) d -> page(d, "home").remove("activeSlug")),
                arguments("a draft pointer to nowhere", "gibt es im Export nicht", (Consumer<ObjectNode>) d -> page(d, "home").put("draftRevisionId", 999_999)),
                arguments("a pointer to another page's revision", "gehört zu einer anderen Seite",
                        (Consumer<ObjectNode>) d -> page(d, "home").put("draftRevisionId", page(d, "blog-index").get("draftRevisionId").longValue())),
                arguments("published without a draft", "braucht eine Entwurfs-Revision", (Consumer<ObjectNode>) d -> page(d, "home").putNull("draftRevisionId")),
                arguments("published without an activeSlug", "genau dann gesetzt", (Consumer<ObjectNode>) d -> page(d, "home").putNull("activeSlug")),
                arguments("an activeSlug on an unpublished page", "genau dann gesetzt", (Consumer<ObjectNode>) d -> page(d, "blog-post:1").put("activeSlug", "x")),
                arguments("the home flag on an unpublished page", "nur eine veröffentlichte Seite kann die Startseite",
                        (Consumer<ObjectNode>) d -> page(d, "blog-post:1").put("activeIsHome", true)),
                arguments("an activeSlug that is not the published slug", "Slug der veröffentlichten Revision", (Consumer<ObjectNode>) d -> page(d, "home").put("activeSlug", "anders")),
                arguments("an activeIsHome that differs from the revision", "entsprechen", (Consumer<ObjectNode>) d -> page(d, "blog-index").put("activeIsHome", true)),
                arguments("two pages publishing one slug", "schon von einer anderen Seite veröffentlicht", (Consumer<ObjectNode>) d -> {
                    publishedRevisionOf(d, "blog-index").put("slug", "home");
                    page(d, "blog-index").put("activeSlug", "home");
                }),
                arguments("two published home pages", "nur eine Startseite", (Consumer<ObjectNode>) d -> {
                    publishedRevisionOf(d, "blog-index").put("home", true);
                    page(d, "blog-index").put("activeIsHome", true);
                }),
                arguments("published without a publishedAt", "Veröffentlichungszeitpunkt", (Consumer<ObjectNode>) d -> page(d, "home").putNull("publishedAt")),
                arguments("a timestamp that is none", "kein gültiger Zeitpunkt", (Consumer<ObjectNode>) d -> page(d, "home").put("createdAt", "gestern")),
                // revisions
                arguments("a duplicate revision id", "kommt doppelt vor", (Consumer<ObjectNode>) d -> {
                    ArrayNode revisions = (ArrayNode) d.get("revisions");
                    ((ObjectNode) revisions.get(1)).put("id", revisions.get(0).get("id").longValue());
                }),
                arguments("a revision of an unknown page", "gibt es im Export nicht", (Consumer<ObjectNode>) d -> ((ObjectNode) d.get("revisions").get(0)).put("pageId", 999_999)),
                arguments("an invalid slug", "Ungültiger Slug", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("slug", "Not A Slug")),
                arguments("a slug that is too long", "Ungültiger Slug", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("slug", "a".repeat(101))),
                arguments("a blank title", "Titel", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("title", "  ")),
                arguments("an unknown page type", "unbekannter Seitentyp", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("pageType", "NOPE")),
                arguments("a page type as a number", "ein Text wird erwartet", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("pageType", 1)),
                arguments("a negative navOrder", "'navOrder' darf nicht negativ", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("navOrder", -1)),
                arguments("a fractional navOrder", "ganze Zahl", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("navOrder", 1.5)),
                // a number that is a whole number but not written as one is not what an export writes either
                arguments("a navOrder written as 2.0", "ganze Zahl", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("navOrder", 2.0)),
                arguments("a navOrder in exponent notation", "ganze Zahl", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).set("navOrder", json("1e2"))),
                arguments("a navOrder that does not fit an int", "ganze Zahl", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("navOrder", 3_000_000_000L)),
                arguments("content that is an object", ".content: muss ein JSON-Array", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).set("content", JsonNodeFactory.instance.objectNode())),
                arguments("content that is null", ".content: muss ein JSON-Array", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).putNull("content")),
                arguments("seo with an unknown key", "unbekannten Schlüssel", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).set("seo", json("{\"colour\":\"red\"}"))),
                arguments("an seo text that is too long", "zu lang", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).set("seo", json("{\"title\":\"" + "x".repeat(256) + "\"}"))),
                arguments("a translation snapshot that is an array", "muss ein JSON-Objekt sein", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).set("translationsSnapshot", json("[]"))),
                arguments("a NUL character in the content", "nicht gespeichert", (Consumer<ObjectNode>) d -> ((ObjectNode) revision(d, page(d, "home").get("draftRevisionId").longValue()).get("content").get(0)).put("id", "a\u0000b")),
                // the section schema (#34): the import is a write like any other
                arguments("a section of an unknown type", "verletzt das Schema der Abschnitte", (Consumer<ObjectNode>) d ->
                        ((ObjectNode) revision(d, page(d, "home").get("draftRevisionId").longValue()).get("content").get(0)).put("type", "carousel")),
                arguments("a section that is no object", "muss ein JSON-Objekt sein", (Consumer<ObjectNode>) d ->
                        ((ArrayNode) revision(d, page(d, "home").get("draftRevisionId").longValue()).get("content")).add("text")),
                arguments("a section id used twice", "kommt schon in", (Consumer<ObjectNode>) d -> {
                    ArrayNode content = (ArrayNode) revision(d, page(d, "home").get("draftRevisionId").longValue()).get("content");
                    content.add(content.get(0).deepCopy());
                }),
                arguments("a missing seo field", "fehlt", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).remove("seo")),
                arguments("an unknown revision field", "unbekanntes Feld", (Consumer<ObjectNode>) d -> revision(d, page(d, "home").get("draftRevisionId").longValue()).put("colour", "red")));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("rejectedDocuments")
    void aDocumentThatIsNotAConsistentExport_isRejected_namingTheProblem_andReplaceDeletesNothing(
            String name, String message, Consumer<ObjectNode> damage) {
        richState();
        ObjectNode document = (ObjectNode) transfer.export();
        JsonNode before = transfer.export();
        long audits = importAudits();
        damage.accept(document);

        ImportRejectedException rejected = assertThrows(ImportRejectedException.class, () -> transfer.importDocument(document, true));

        assertTrue(rejected.getMessage().contains(message), () -> name + ": '" + rejected.getMessage() + "' does not mention '" + message + "'");
        assertEquals(before, transfer.export());
        assertEquals(audits, importAudits());
    }

    /** A revision no page points at: only history is left of it. */
    private static ObjectNode aRevisionOnlyHistoryIsLeftOf(JsonNode document) {
        Set<Long> current = new HashSet<>();
        for (JsonNode page : document.get("pages")) {
            for (String pointer : List.of("draftRevisionId", "publishedRevisionId")) {
                if (!page.get(pointer).isNull()) {
                    current.add(page.get(pointer).longValue());
                }
            }
        }
        for (JsonNode revision : document.get("revisions")) {
            if (!current.contains(revision.get("id").longValue())) {
                return (ObjectNode) revision;
            }
        }
        throw new AssertionError("the rich state has a revision that is only history");
    }

    /**
     * What a page points at is checked like any write; a revision that is only history is taken over as it is. It may predate the
     * section schema and the URL rules (the migration copies what the Settings hold and reports it), and a backup must not be
     * refused later than it was written. A restore checks such a revision again before it becomes the draft.
     */
    @Test
    void aRevisionThatIsOnlyHistory_isImportedAsItWas_evenWhenItBreaksTheSchemaOrHoldsAnUnsafeUrl_aCurrentOneIsRefused() {
        richState();
        ObjectNode document = (ObjectNode) transfer.export();
        JsonNode oldContent = json("[{\"id\":\"old\"},{\"id\":\"x\",\"type\":\"custom\",\"variant\":\"text\",\"visible\":true,"
                + "\"anchor\":\"x\",\"content\":{\"href\":\"javascript:alert(1)\"}}]");
        ObjectNode history = aRevisionOnlyHistoryIsLeftOf(document);
        history.set("content", oldContent);
        long id = history.get("id").longValue();

        // the same content in a revision a page points at is refused ...
        ObjectNode current = (ObjectNode) transfer.export();
        revision(current, page(current, "home").get("draftRevisionId").longValue()).set("content", oldContent);
        assertThrows(ImportRejectedException.class, () -> transfer.importDocument(current, true));

        // ... and as history it is taken over, unchanged
        transfer.importDocument(document, true);

        assertEquals(oldContent, revision(transfer.export(), id).get("content"));
    }

    private static final Set<String> PAGE_FIELDS = Set.of("id", "legacyRef", "version", "draftRevisionId", "publishedRevisionId",
            "publishedAt", "activeSlug", "activeIsHome", "createdAt", "updatedAt");
    private static final Set<String> REVISION_FIELDS = Set.of("id", "pageId", "slug", "title", "home", "pageType", "navVisible",
            "navOrder", "seo", "content", "translationsSnapshot", "createdAt");

    /**
     * An export always writes every field (JSON null is a value). A document that leaves one out is damaged and is
     * refused naming the field; it is never completed with a default, which would restore something else than was
     * exported. The field lists are pinned against the export itself, so a field added to the format cannot go
     * untested.
     */
    @Test
    void everyFieldOfAPageAndOfARevision_isRequired_andNamedWhenItIsMissing() {
        richState();
        JsonNode exported = transfer.export();
        assertEquals(PAGE_FIELDS, fieldNames(exported.get("pages").get(0)), "the export writes fields this test does not know");
        assertEquals(REVISION_FIELDS, fieldNames(exported.get("revisions").get(0)), "the export writes fields this test does not know");
        long audits = importAudits();

        for (String field : PAGE_FIELDS) {
            ObjectNode document = (ObjectNode) transfer.export();
            page(document, "home").remove(field);
            assertRejectedNaming(document, "pages[", "." + field);
        }
        for (String field : REVISION_FIELDS) {
            ObjectNode document = (ObjectNode) transfer.export();
            revision(document, page(document, "home").get("draftRevisionId").longValue()).remove(field);
            assertRejectedNaming(document, "revisions[", "." + field);
        }

        assertEquals(exported, transfer.export());
        assertEquals(audits, importAudits());
    }

    private void assertRejectedNaming(ObjectNode document, String... expected) {
        ImportRejectedException rejected = assertThrows(ImportRejectedException.class, () -> transfer.importDocument(document, true));
        for (String part : expected) {
            assertTrue(rejected.getMessage().contains(part), () -> "'" + rejected.getMessage() + "' does not contain '" + part + "'");
        }
    }

    @Test
    void aDocumentThatIsNotAnObject_isRejected() {
        richState();
        JsonNode before = transfer.export();

        assertThrows(ImportRejectedException.class, () -> transfer.importDocument(JsonNodeFactory.instance.arrayNode(), true));
        assertThrows(ImportRejectedException.class, () -> transfer.importDocument(JsonNodeFactory.instance.nullNode(), true));
        assertThrows(ImportRejectedException.class, () -> transfer.importDocument(null, true));

        assertEquals(before, transfer.export());
    }

    // ── Concurrency ───────────────────────────────────────────────────────────

    /**
     * An editor's save locks the page row first and writes to the table afterwards. An import that took a weaker
     * table lock would be granted at once, then wait for that row while the save waits for the table: a deadlock.
     * EXCLUSIVE makes the import wait for the save, which is finished first.
     */
    @Test
    void anImportWaitsForAnEditorsSave_insteadOfDeadlockingWithIt() throws Exception {
        richState();
        JsonNode document = transfer.export();
        long pageId = page(document, "home").get("id").longValue();
        CountDownLatch editorHoldsTheRow = new CountDownLatch(1);
        CountDownLatch importIsWaiting = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> editor = pool.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
                jdbc.queryForObject("SELECT id FROM pages WHERE id = ? FOR UPDATE", Long.class, pageId);
                editorHoldsTheRow.countDown();
                try {
                    assertTrue(importIsWaiting.await(30, TimeUnit.SECONDS), "the import never started waiting for the table");
                } catch (InterruptedException e) {
                    throw new IllegalStateException(e);
                }
                jdbc.update("UPDATE pages SET updated_at = now() WHERE id = ?", pageId);
            }));
            assertTrue(editorHoldsTheRow.await(30, TimeUnit.SECONDS));

            Future<ImportResult> importing = pool.submit(() -> transfer.importDocument(document, true));
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
            while (jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'LOCK TABLE pages%'", Long.class) == 0) {
                assertTrue(System.nanoTime() < deadline, "the import does not wait for the editor's save at the table lock");
                Thread.sleep(50);
            }
            importIsWaiting.countDown();

            editor.get(30, TimeUnit.SECONDS);
            assertEquals(document.get("pages").size(), importing.get(30, TimeUnit.SECONDS).pages());
            assertEquals(document, transfer.export());
        } finally {
            importIsWaiting.countDown();
            pool.shutdownNow();
        }
    }

    /**
     * Both tables are read from one snapshot: a save that commits between the two reads must not show up in the
     * one table and not in the other. The test locks the revisions table, so that the export has read the pages
     * and waits for the revisions; the change is committed together with the release of that lock. Read statement
     * by statement, the export would then carry the old pages and the new revisions.
     */
    @Test
    void anExportIsOneSnapshot_evenWhenASaveCommitsBetweenItsTwoReads() throws Exception {
        richState();
        JsonNode before = transfer.export();
        ExecutorService pool = Executors.newSingleThreadExecutor();
        try (Connection editor = dataSource.getConnection()) {
            editor.setAutoCommit(false);
            try (Statement statement = editor.createStatement()) {
                statement.execute("LOCK TABLE page_revisions IN ACCESS EXCLUSIVE MODE");
            }
            Future<JsonNode> exporting = pool.submit(() -> transfer.export());
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
            while (jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'SELECT id, page_id%'", Long.class) == 0) {
                assertTrue(System.nanoTime() < deadline, "the export never waited for the revisions table");
                Thread.sleep(50);
            }
            try (Statement statement = editor.createStatement()) {
                statement.execute("UPDATE page_revisions SET title = 'Zwischen den Lesevorgängen geändert' "
                        + "WHERE id = (SELECT draft_revision_id FROM pages WHERE legacy_ref = 'home')");
            }
            editor.commit();

            assertEquals(before, exporting.get(30, TimeUnit.SECONDS), "the export shows two states of the tables");
        } finally {
            pool.shutdownNow();
        }
        assertNotEquals(before, transfer.export(), "the change committed during the export is real");
    }

    /**
     * The import is one transaction: when its last statement fails (here the audit entry, refused by a trigger),
     * the tables are what they were, not emptied and half filled.
     */
    @Test
    void anImportThatFailsAtItsLastStep_leavesTheTablesAsTheyWere() {
        richState();
        JsonNode document = transfer.export();
        pages.createPage(new PageDraft("extra", "Extra", false, json("[]"), null));
        JsonNode before = transfer.export();
        jdbc.execute("CREATE FUNCTION zz_refuse_import_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN "
                + "IF NEW.action = 'PAGES_IMPORT' THEN RAISE EXCEPTION 'audit refused'; END IF; RETURN NEW; END $$");
        jdbc.execute("CREATE TRIGGER zz_refuse_import_audit BEFORE INSERT ON audit_logs "
                + "FOR EACH ROW EXECUTE FUNCTION zz_refuse_import_audit()");
        try {
            assertThrows(RuntimeException.class, () -> transfer.importDocument(document, true));
        } finally {
            jdbc.execute("DROP TRIGGER zz_refuse_import_audit ON audit_logs");
            jdbc.execute("DROP FUNCTION zz_refuse_import_audit()");
        }

        assertEquals(before, transfer.export());
    }
}
