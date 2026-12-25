package de.creativespace.backend.pages;

import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.audit.AuditLog;
import de.creativespace.backend.audit.AuditLogRepository;
import de.creativespace.backend.pages.PageService.PageConflictException;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageNotFoundException;
import de.creativespace.backend.pages.PageService.PageState;
import de.creativespace.backend.pages.PageService.PageSummary;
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
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.NullNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static de.creativespace.backend.pages.PageTestConcurrency.runConcurrently;
import static de.creativespace.backend.pages.PageTestJson.assertJsonEquals;
import static de.creativespace.backend.pages.PageTestJson.json;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The draft/publish state machine against a real PostgreSQL (Issue #32): every assertion about
 * uniqueness, pointer membership or concurrency is only meaningful if the database constraints
 * and row locks are real, so nothing here is mocked.
 */
class PageServiceTest extends AbstractIntegrationTest {

    @Autowired
    private PageService pageService;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private AuditLogRepository auditLogRepository;

    // The pointers are NULLed first so the (deferred) FKs and CHECKs never see a half-deleted state.
    @BeforeEach
    void cleanPages() {
        jdbc.update("UPDATE pages SET draft_revision_id = NULL, published_revision_id = NULL, "
                + "active_slug = NULL, active_is_home = FALSE");
        jdbc.update("DELETE FROM page_revisions");
        jdbc.update("DELETE FROM pages");
    }

    // ── Creating and editing drafts ───────────────────────────────────────────

    @Test
    void createPage_startsAsDraft_withNothingPublished() {
        PageView created = create("about");

        assertEquals(PageState.DRAFT, created.state());
        assertNotNull(created.draftRevisionId());
        assertNull(created.publishedRevisionId());
        assertNull(created.activeSlug());
        assertNull(created.publishedAt());
        assertNull(created.published());
        assertEquals("about", created.draft().slug());
        assertEquals(1, revisionCount(created.id()));
    }

    @Test
    void saveDraft_onADraft_editsTheSameRevisionInPlace() {
        PageView created = create("about");

        PageView saved = pageService.saveDraft(created.id(), created.version(),
                new PageDraft("about", "New title", false, PageTestJson.sections("hero"), json("{\"de\":{}}")));

        assertEquals(created.draftRevisionId(), saved.draftRevisionId());
        assertEquals("New title", saved.draft().title());
        assertJsonEquals(PageTestJson.sections("hero"), saved.draft().content());
        assertJsonEquals(json("{\"de\":{}}"), saved.draft().translationsSnapshot());
        assertEquals(1, revisionCount(saved.id()));
        assertTrue(saved.version() > created.version());
    }

    @Test
    void saveDraft_withStaleVersion_isConflictCarryingTheCurrentState_andChangesNothing() {
        PageView created = create("about");
        PageView second = pageService.saveDraft(created.id(), created.version(), titled("about", "Second"));
        long auditBefore = auditCount(created.id(), "PAGE_DRAFT_SAVE");

        PageConflictException conflict = assertThrows(PageConflictException.class,
                () -> pageService.saveDraft(created.id(), created.version(), titled("about", "Stale")));

        assertEquals(created.id(), conflict.pageId());
        assertEquals(second.version(), conflict.current().version());
        assertEquals("Second", conflict.current().draft().title());
        assertEquals("Second", pageService.get(created.id()).draft().title());
        assertEquals(auditBefore, auditCount(created.id(), "PAGE_DRAFT_SAVE"), "a rejected save must not be audited");
    }

    @Test
    void everyOperation_checksTheExpectedVersion() {
        PageView pub = publish(create("about"));
        long stale = pub.version() - 1;

        assertThrows(PageConflictException.class, () -> pageService.saveDraft(pub.id(), stale, titled("about", "x")));
        assertThrows(PageConflictException.class, () -> pageService.publish(pub.id(), stale));
        assertThrows(PageConflictException.class, () -> pageService.unpublish(pub.id(), stale));
        assertThrows(PageConflictException.class, () -> pageService.discardDraft(pub.id(), stale));
        assertThrows(PageConflictException.class,
                () -> pageService.restore(pub.id(), pub.publishedRevisionId(), stale));
        assertEquals(PageState.PUBLISHED, pageService.get(pub.id()).state());
    }

    @Test
    void unknownPage_isNotFound() {
        assertThrows(PageNotFoundException.class, () -> pageService.get(-1L));
        assertThrows(PageNotFoundException.class, () -> pageService.publish(-1L, 0));
        assertThrows(PageNotFoundException.class, () -> pageService.revisions(-1L));
    }

    // ── Publishing ────────────────────────────────────────────────────────────

    @Test
    void publish_makesTheDraftThePublishedRevision_andActivatesItsSlug() {
        PageView created = create("about");

        PageView published = pageService.publish(created.id(), created.version());

        assertEquals(PageState.PUBLISHED, published.state());
        assertEquals(created.draftRevisionId(), published.publishedRevisionId());
        assertEquals(published.draftRevisionId(), published.publishedRevisionId());
        assertEquals("about", published.activeSlug());
        assertFalse(published.activeHome());
        assertNotNull(published.publishedAt());
        assertEquals("Title about", pageService.getPublicPage("about").title());
    }

    @Test
    void publish_withoutAnUnpublishedDraft_isConflict() {
        PageView published = publish(create("about"));

        assertThrows(PageConflictException.class, () -> pageService.publish(published.id(), published.version()));
    }

    @Test
    void saveDraft_afterPublish_createsANewRevision_andNeverTouchesThePublishedOne() {
        PageView published = publish(create("about"));

        PageView withDraft = pageService.saveDraft(published.id(), published.version(),
                new PageDraft("about", "Draft title", false, PageTestJson.sections("draft"), null));

        assertEquals(PageState.PUBLISHED_WITH_DRAFT, withDraft.state());
        assertNotEquals(withDraft.draftRevisionId(), withDraft.publishedRevisionId());
        assertEquals(published.publishedRevisionId(), withDraft.publishedRevisionId());
        assertEquals("Title about", withDraft.published().title());
        assertJsonEquals(json("[]"), withDraft.published().content());
        assertEquals(2, revisionCount(withDraft.id()));

        PageView edited = pageService.saveDraft(withDraft.id(), withDraft.version(), titled("about", "Edited again"));
        assertEquals(withDraft.draftRevisionId(), edited.draftRevisionId(), "the unpublished draft is edited in place");
        assertEquals(2, revisionCount(edited.id()));
        assertEquals("Title about", edited.published().title());
    }

    @Test
    void publish_sameSlugAgain_isNotAConflictWithItself() {
        PageView published = publish(create("about"));
        PageView withDraft = pageService.saveDraft(published.id(), published.version(), titled("about", "v2"));

        PageView republished = pageService.publish(withDraft.id(), withDraft.version());

        assertEquals(PageState.PUBLISHED, republished.state());
        assertEquals(withDraft.draftRevisionId(), republished.publishedRevisionId());
        assertEquals("about", republished.activeSlug());
        assertEquals("v2", pageService.getPublicPage("about").title());
    }

    @Test
    void publish_slugOfAnotherPublishedPage_isConflict_andLeavesThePageADraft() {
        publish(create("contact"));
        PageView other = create("contact");

        PageConflictException conflict = assertThrows(PageConflictException.class,
                () -> pageService.publish(other.id(), other.version()));

        assertEquals(PageState.DRAFT, conflict.current().state());
        assertEquals(PageState.DRAFT, pageService.get(other.id()).state());
        assertNull(pageService.get(other.id()).activeSlug());
    }

    @Test
    void publish_secondHomePage_isConflict_untilTheFirstIsUnpublished() {
        PageView firstHome = publish(createHome("start"));
        assertTrue(firstHome.activeHome());
        PageView secondHome = createHome("welcome");

        assertThrows(PageConflictException.class, () -> pageService.publish(secondHome.id(), secondHome.version()));

        pageService.unpublish(firstHome.id(), firstHome.version());
        PageView nowHome = pageService.publish(secondHome.id(), secondHome.version());
        assertTrue(nowHome.activeHome());
        assertEquals("welcome", nowHome.activeSlug());
    }

    @Test
    void publishedAt_isSetByTheFirstPublishOnly() {
        PageView published = publish(create("about"));
        var firstPublishedAt = pageService.get(published.id()).publishedAt();
        PageView withDraft = pageService.saveDraft(published.id(), published.version(), titled("about", "v2"));
        pageService.publish(withDraft.id(), withDraft.version());

        assertEquals(firstPublishedAt, pageService.get(published.id()).publishedAt());
    }

    // ── Unpublishing ──────────────────────────────────────────────────────────

    @Test
    void unpublish_aCleanPublishedPage_leavesNoDraft_freesTheSlug_andKeepsTheHistory() {
        PageView published = publish(create("about"));

        PageView unpublished = pageService.unpublish(published.id(), published.version());

        assertEquals(PageState.UNPUBLISHED, unpublished.state());
        assertNull(unpublished.draftRevisionId());
        assertNull(unpublished.publishedRevisionId());
        assertNull(unpublished.activeSlug());
        assertNotNull(unpublished.publishedAt(), "publishedAt records the first publish and is never cleared");
        assertEquals(1, revisionCount(unpublished.id()));
        assertThrows(PageNotFoundException.class, () -> pageService.getPublicPage("about"));
        assertEquals("about", publish(create("about")).activeSlug(), "the slug is free for another page again");
    }

    @Test
    void unpublish_withASeparateDraft_keepsThatDraft() {
        PageView published = publish(create("about"));
        PageView withDraft = pageService.saveDraft(published.id(), published.version(), titled("about", "Next"));

        PageView unpublished = pageService.unpublish(withDraft.id(), withDraft.version());

        assertEquals(PageState.DRAFT, unpublished.state());
        assertEquals(withDraft.draftRevisionId(), unpublished.draftRevisionId());
        assertNull(unpublished.publishedRevisionId());
        assertEquals("Next", unpublished.draft().title());
        assertThrows(PageNotFoundException.class, () -> pageService.getPublicPage("about"));
    }

    @Test
    void unpublish_aPageThatIsNotPublished_isConflict() {
        PageView created = create("about");

        assertThrows(PageConflictException.class, () -> pageService.unpublish(created.id(), created.version()));
    }

    @Test
    void publish_unpublish_changeSlug_republish_movesThePublicUrl() {
        PageView published = publish(create("old-slug"));
        var firstPublishedAt = pageService.get(published.id()).publishedAt();
        PageView unpublished = pageService.unpublish(published.id(), published.version());

        PageView renamed = pageService.saveDraft(unpublished.id(), unpublished.version(), draft("new-slug"));
        assertEquals(PageState.DRAFT, renamed.state());
        PageView republished = pageService.publish(renamed.id(), renamed.version());

        assertEquals("new-slug", republished.activeSlug());
        assertEquals("Title new-slug", pageService.getPublicPage("new-slug").title());
        assertThrows(PageNotFoundException.class, () -> pageService.getPublicPage("old-slug"));
        assertEquals(firstPublishedAt, pageService.get(published.id()).publishedAt());
    }

    @Test
    void repeatedPublishUnpublishRepublish_keepsEveryInvariant() {
        PageView page = create("cycle");

        for (int i = 0; i < 3; i++) {
            page = pageService.publish(page.id(), page.version());
            assertEquals(PageState.PUBLISHED, page.state());
            assertEquals("cycle", pageService.getPublicPage("cycle").slug());

            page = pageService.unpublish(page.id(), page.version());
            assertEquals(PageState.UNPUBLISHED, page.state());
            assertThrows(PageNotFoundException.class, () -> pageService.getPublicPage("cycle"));

            page = pageService.saveDraft(page.id(), page.version(), draft("cycle"));
            assertEquals(PageState.DRAFT, page.state());
        }

        assertEquals(4, revisionCount(page.id()), "the first revision plus one fresh draft per cycle");
        assertEquals(1, pageService.list().size());
    }

    // ── Discarding a draft ────────────────────────────────────────────────────

    @Test
    void discardDraft_onAPublishedPage_returnsToPublished_andDeletesOnlyTheOrphanRevision() {
        PageView published = publish(create("about"));
        PageView withDraft = pageService.saveDraft(published.id(), published.version(), titled("about", "Next"));

        PageView discarded = pageService.discardDraft(withDraft.id(), withDraft.version());

        assertEquals(PageState.PUBLISHED, discarded.state());
        assertEquals(published.publishedRevisionId(), discarded.draftRevisionId());
        assertEquals(published.publishedRevisionId(), discarded.publishedRevisionId());
        assertEquals(1, revisionCount(discarded.id()));
        assertEquals("Title about", pageService.getPublicPage("about").title());
    }

    @Test
    void discardDraft_onANeverPublishedPage_leavesTheBarePage() {
        PageView created = create("about");

        PageView discarded = pageService.discardDraft(created.id(), created.version());

        assertEquals(PageState.UNPUBLISHED, discarded.state());
        assertNull(discarded.draftRevisionId());
        assertNull(discarded.publishedRevisionId());
        assertEquals(0, revisionCount(discarded.id()));
        assertEquals(PageState.UNPUBLISHED, pageService.get(discarded.id()).state());
    }

    @Test
    void discardDraft_withoutADraftOfItsOwn_isConflict() {
        PageView published = publish(create("about"));

        assertThrows(PageConflictException.class, () -> pageService.discardDraft(published.id(), published.version()));
    }

    // ── Restoring revisions ───────────────────────────────────────────────────

    @Test
    void restore_copiesAnOldRevisionIntoANewDraft_andKeepsTheHistory() {
        PageView v1 = publish(create("about"));
        PageView d2 = pageService.saveDraft(v1.id(), v1.version(), titled("about", "Second"));
        PageView v2 = pageService.publish(d2.id(), d2.version());

        PageView restored = pageService.restore(v2.id(), v1.publishedRevisionId(), v2.version());

        assertEquals(PageState.PUBLISHED_WITH_DRAFT, restored.state());
        assertNotEquals(v1.publishedRevisionId(), restored.draftRevisionId(), "restore copies, it never re-points");
        assertEquals("Title about", restored.draft().title());
        assertEquals("Second", restored.published().title());
        assertEquals(3, revisionCount(restored.id()));
    }

    @Test
    void restore_overwritesAnExistingUnpublishedDraftInPlace() {
        PageView v1 = publish(create("about"));
        PageView withDraft = pageService.saveDraft(v1.id(), v1.version(), titled("about", "Work in progress"));

        PageView restored = pageService.restore(withDraft.id(), v1.publishedRevisionId(), withDraft.version());

        assertEquals(withDraft.draftRevisionId(), restored.draftRevisionId());
        assertEquals("Title about", restored.draft().title());
        assertEquals(2, revisionCount(restored.id()));
    }

    @Test
    void restore_aRevisionOfAnotherPage_isNotFound_andChangesNothing() {
        PageView a = create("a-page");
        PageView b = create("b-page");

        assertThrows(PageNotFoundException.class, () -> pageService.restore(a.id(), b.draftRevisionId(), a.version()));

        PageView unchanged = pageService.get(a.id());
        assertEquals(a.version(), unchanged.version());
        assertEquals(a.draftRevisionId(), unchanged.draftRevisionId());
    }

    // ── Reads ─────────────────────────────────────────────────────────────────

    @Test
    void getPublicPage_neverLeaksTheDraft() {
        PageView published = publish(create("about"));
        pageService.saveDraft(published.id(), published.version(),
                new PageDraft("about", "Secret draft", false, PageTestJson.sections("secret"), json("{\"secret\":true}")));

        PublicPageView visible = pageService.getPublicPage("about");

        assertEquals("Title about", visible.title());
        assertJsonEquals(json("[]"), visible.content());
        assertNull(visible.translations());
    }

    @Test
    void getPublicPage_forADraftOnlyPage_isNotFound() {
        create("hidden");

        assertThrows(PageNotFoundException.class, () -> pageService.getPublicPage("hidden"));
    }

    @Test
    void list_summarisesEveryPageInIdOrder() {
        PageView draftOnly = create("l-draft");
        PageView published = publish(create("l-pub"));
        PageView base = publish(create("l-both"));
        PageView both = pageService.saveDraft(base.id(), base.version(), titled("l-both", "Next"));

        List<PageSummary> summaries = pageService.list();

        assertEquals(List.of(draftOnly.id(), published.id(), both.id()), summaries.stream().map(PageSummary::id).toList());
        assertEquals(List.of(PageState.DRAFT, PageState.PUBLISHED, PageState.PUBLISHED_WITH_DRAFT),
                summaries.stream().map(PageSummary::state).toList());
        PageSummary withDraft = summaries.get(2);
        assertEquals("Next", withDraft.draftTitle());
        assertEquals("Title l-both", withDraft.publishedTitle());
        assertEquals("l-both", withDraft.activeSlug());
        assertNull(summaries.get(0).publishedTitle());
    }

    @Test
    void list_namesARowAfterTheLiveRevision_elseTheDraft_elseTheNewestOne() {
        create("t-draft");
        PageView live = publish(create("t-live"));
        pageService.saveDraft(live.id(), live.version(), titled("t-next", "Next"));
        // Published twice, then withdrawn: neither pointer is left, two revisions are, and the newer one names the row.
        PageView old = publish(create("t-old"));
        PageView renamed = publish(pageService.saveDraft(old.id(), old.version(), titled("t-new", "Renamed")));
        pageService.unpublish(renamed.id(), renamed.version());
        // A draft that was never published: discarding it deletes the page's only revision.
        PageView gone = create("t-gone");
        pageService.discardDraft(gone.id(), gone.version());

        List<PageSummary> summaries = pageService.list();

        assertEquals(Arrays.asList("Title t-draft", "Title t-live", "Renamed", null),
                summaries.stream().map(PageSummary::title).toList());
        assertEquals(Arrays.asList("t-draft", "t-live", "t-new", null),
                summaries.stream().map(PageSummary::slug).toList());
        assertEquals(List.of(PageState.DRAFT, PageState.PUBLISHED_WITH_DRAFT, PageState.UNPUBLISHED, PageState.UNPUBLISHED),
                summaries.stream().map(PageSummary::state).toList());
    }

    @Test
    void revisions_areListedNewestFirst() {
        PageView published = publish(create("about"));
        PageView withDraft = pageService.saveDraft(published.id(), published.version(), titled("about", "Second"));

        List<RevisionView> revisions = pageService.revisions(withDraft.id());

        assertEquals(List.of(withDraft.draftRevisionId(), published.publishedRevisionId()),
                revisions.stream().map(RevisionView::id).toList());
    }

    // ── Validation ────────────────────────────────────────────────────────────

    @Test
    void invalidInput_isRejectedBeforeAnythingIsWritten() {
        List<PageDraft> invalid = new ArrayList<>(List.of(
                new PageDraft(null, "T", false, empty(), null),
                new PageDraft("", "T", false, empty(), null),
                new PageDraft("Has Caps", "T", false, empty(), null),
                new PageDraft("under_score", "T", false, empty(), null),
                new PageDraft("-leading", "T", false, empty(), null),
                new PageDraft("double--dash", "T", false, empty(), null),
                new PageDraft("a".repeat(PageService.MAX_SLUG_LENGTH + 1), "T", false, empty(), null),
                new PageDraft("ok", " ", false, empty(), null),
                new PageDraft("ok", null, false, empty(), null),
                new PageDraft("ok", "t".repeat(PageService.MAX_TITLE_LENGTH + 1), false, empty(), null),
                // what the title column cannot hold: U+0000 (a database error, not a 400) and an unpaired surrogate
                // (no character at all: the driver would store '?')
                new PageDraft("ok", "a\0b", false, empty(), null),
                new PageDraft("ok", "cut in half \uD83C", false, empty(), null),
                new PageDraft("ok", "\uDF89 and the other half", false, empty(), null)));
        invalid.add(null);

        for (PageDraft draft : invalid) {
            assertThrows(PageValidationException.class, () -> pageService.createPage(draft), String.valueOf(draft));
        }
        assertEquals(0, pageCount());
    }

    @Test
    void invalidDraft_onAnExistingPage_changesNothing() {
        PageView created = create("about");

        assertThrows(PageValidationException.class,
                () -> pageService.saveDraft(created.id(), created.version(), draft("NOT VALID")));

        assertEquals(created.version(), pageService.get(created.id()).version());
    }

    @Test
    void absentAndJsonNullDocuments_becomeAnEmptySectionList_andSqlNullTranslations() {
        for (PageDraft draft : List.of(new PageDraft("a", "T", false, null, null),
                new PageDraft("b", "T", false, NullNode.instance, NullNode.instance))) {
            PageView created = pageService.createPage(draft);

            assertJsonEquals(json("[]"), created.draft().content());
            assertNull(created.draft().translationsSnapshot());
            assertNull(jdbc.queryForObject("SELECT translations_snapshot FROM page_revisions WHERE id = ?",
                    String.class, created.draftRevisionId()), "SQL NULL, not the JSON value null");
        }
    }

    // ── Database guarantees (bypassing the service on purpose) ────────────────

    @Test
    void database_rejectsAPointerToAnotherPagesRevision() {
        PageView a = create("a-page");
        PageView b = create("b-page");

        assertThrows(DataIntegrityViolationException.class, () ->
                jdbc.update("UPDATE pages SET draft_revision_id = ? WHERE id = ?", b.draftRevisionId(), a.id()));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE pages SET published_revision_id = ?, active_slug = 'stolen' WHERE id = ?",
                b.draftRevisionId(), a.id()));
    }

    @Test
    void database_rejectsAnActiveSlugWithoutAPublishedRevision() {
        PageView draftOnly = create("about");

        assertThrows(DataIntegrityViolationException.class,
                () -> jdbc.update("UPDATE pages SET active_slug = 'about' WHERE id = ?", draftOnly.id()));
    }

    @Test
    void database_rejectsAPublishedRevisionWithoutADraftPointer() {
        PageView published = publish(create("about"));

        assertThrows(DataIntegrityViolationException.class,
                () -> jdbc.update("UPDATE pages SET draft_revision_id = NULL WHERE id = ?", published.id()));
    }

    @Test
    void database_rejectsTwoPublishedPagesWithTheSameSlug() {
        publish(create("dup"));
        PageView other = create("other");

        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE pages SET published_revision_id = draft_revision_id, active_slug = 'dup' WHERE id = ?",
                other.id()));
    }

    @Test
    void database_rejectsTwoPublishedHomePages() {
        publish(createHome("start"));
        PageView other = create("welcome");

        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE pages SET published_revision_id = draft_revision_id, active_slug = 'welcome', "
                        + "active_is_home = TRUE WHERE id = ?", other.id()));
    }

    @Test
    void database_allowsTheSameSlugInManyHistoricalRevisions() {
        PageView first = publish(create("about"));
        PageView unpublished = pageService.unpublish(first.id(), first.version());
        PageView second = publish(pageService.saveDraft(unpublished.id(), unpublished.version(), draft("about")));

        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM page_revisions WHERE slug = 'about'", Integer.class));
        assertEquals("about", second.activeSlug());
    }

    // ── Audit ─────────────────────────────────────────────────────────────────

    @Test
    void everyAdminOperation_isAudited() {
        PageView created = create("audit");
        PageView saved = pageService.saveDraft(created.id(), created.version(), titled("audit", "Saved"));
        PageView published = pageService.publish(saved.id(), saved.version());
        PageView withDraft = pageService.saveDraft(published.id(), published.version(), titled("audit", "Second"));
        PageView discarded = pageService.discardDraft(withDraft.id(), withDraft.version());
        PageView restored = pageService.restore(discarded.id(), published.publishedRevisionId(), discarded.version());
        pageService.unpublish(restored.id(), restored.version());

        List<String> actions = auditLogRepository.findTop200ByOrderByCreatedAtDesc().stream()
                .filter(a -> "PAGE".equals(a.getEntityType()) && String.valueOf(created.id()).equals(a.getEntityId()))
                .map(AuditLog::getAction)
                .toList();

        assertEquals(List.of("PAGE_CREATE", "PAGE_DRAFT_SAVE", "PAGE_PUBLISH", "PAGE_DRAFT_SAVE",
                        "PAGE_DRAFT_DISCARD", "PAGE_RESTORE", "PAGE_UNPUBLISH").stream().sorted().toList(),
                actions.stream().sorted().toList());
    }

    // ── Concurrency ───────────────────────────────────────────────────────────

    @Test
    void concurrentPublishOfTheSameSlug_exactlyOneWins_andTheOtherIsAConflict() throws Exception {
        PageView a = create("race");
        PageView b = create("race");

        List<Object> outcomes = runConcurrently(
                () -> publishOutcome(a), () -> publishOutcome(b));

        assertEquals(1, outcomes.stream().filter("ok"::equals).count(), "outcomes: " + outcomes);
        assertEquals(1, outcomes.stream().filter(o -> o instanceof PageConflictException).count(), "outcomes: " + outcomes);
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM pages WHERE active_slug = 'race'", Integer.class));
    }

    @Test
    void concurrentPublishOfTheSamePage_withTheSameExpectedVersion_exactlyOneWins() throws Exception {
        PageView page = create("same");

        List<Object> outcomes = runConcurrently(
                () -> publishOutcome(page), () -> publishOutcome(page));

        assertEquals(1, outcomes.stream().filter("ok"::equals).count(), "outcomes: " + outcomes);
        assertEquals(1, outcomes.stream().filter(o -> o instanceof PageConflictException).count(), "outcomes: " + outcomes);
        assertEquals(PageState.PUBLISHED, pageService.get(page.id()).state());
    }

    @Test
    void concurrentDraftSaves_withTheSameExpectedVersion_exactlyOneWins() throws Exception {
        PageView page = create("edit");

        List<Object> outcomes = runConcurrently(
                () -> saveOutcome(page, "Editor A"), () -> saveOutcome(page, "Editor B"));

        assertEquals(1, outcomes.stream().filter("ok"::equals).count(), "outcomes: " + outcomes);
        assertEquals(1, outcomes.stream().filter(o -> o instanceof PageConflictException).count(), "outcomes: " + outcomes);
        assertEquals(1, revisionCount(page.id()));
    }

    @Test
    void concurrentDraftSaveAndPublish_withTheSameExpectedVersion_exactlyOneWins_andNoDocumentIsMixed() throws Exception {
        PageView page = pageService.createPage(
                new PageDraft("race", "Original", false, PageTestJson.sections("original"), json("{\"de\":{\"k\":\"original\"}}")));

        List<Object> outcomes = runConcurrently(
                () -> publishOutcome(page),
                () -> {
                    try {
                        pageService.saveDraft(page.id(), page.version(), new PageDraft("race", "Edited", false,
                                PageTestJson.sections("edited"), json("{\"de\":{\"k\":\"edited\"}}")));
                        return "ok";
                    } catch (PageConflictException e) {
                        return e;
                    }
                });

        assertEquals(1, outcomes.stream().filter("ok"::equals).count(), "outcomes: " + outcomes);
        assertEquals(1, outcomes.stream().filter(o -> o instanceof PageConflictException).count(), "outcomes: " + outcomes);
        PageView after = pageService.get(page.id());
        assertEquals(1, revisionCount(page.id()));
        if (after.state() == PageState.PUBLISHED) {
            // The publish won: what went live is the original, and the lost save left no trace in it.
            assertJsonEquals(PageTestJson.sections("original"), after.published().content());
            assertJsonEquals(json("{\"de\":{\"k\":\"original\"}}"), after.published().translationsSnapshot());
        } else {
            // The save won: nothing is published, and the draft holds the edit, whole.
            assertEquals(PageState.DRAFT, after.state());
            assertNull(after.published());
            assertJsonEquals(PageTestJson.sections("edited"), after.draft().content());
            assertJsonEquals(json("{\"de\":{\"k\":\"edited\"}}"), after.draft().translationsSnapshot());
        }
    }

    // ── JSONB documents ───────────────────────────────────────────────────────

    @Test
    void database_storesTheDocumentsAsJsonb_withTheDocumentedConstraints() {
        for (String column : List.of("content", "translations_snapshot")) {
            assertEquals("jsonb", jdbc.queryForObject("SELECT data_type FROM information_schema.columns "
                    + "WHERE table_name = 'page_revisions' AND column_name = ?", String.class, column), column);
        }
        assertEquals("NO", columnNullable("content"));
        assertEquals("YES", columnNullable("translations_snapshot"));
        assertTrue(jdbc.queryForObject("SELECT column_default FROM information_schema.columns "
                + "WHERE table_name = 'page_revisions' AND column_name = 'content'", String.class)
                .contains("'[]'::jsonb"), "content defaults to an empty array");

        assertTrue(constraintNames("page_revisions", "c")
                .containsAll(List.of("page_revisions_content_is_array", "page_revisions_translations_is_object")));
        // What V11 already guaranteed is still there.
        assertTrue(constraintNames("page_revisions", "u").contains("page_revisions_page_uniq"));
        assertTrue(constraintNames("pages", "f").containsAll(List.of("pages_draft_fk", "pages_pub_fk")));
        assertTrue(constraintNames("pages", "c").containsAll(List.of("pages_published_requires_draft",
                "pages_active_slug_iff_published", "pages_home_requires_published")));
        assertEquals(List.of("pages_active_home_idx", "pages_active_slug_idx"), jdbc.queryForList(
                "SELECT indexname FROM pg_indexes WHERE tablename = 'pages' AND indexname LIKE 'pages_active_%' "
                        + "ORDER BY indexname", String.class));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM pg_indexes WHERE tablename IN ('pages', 'page_revisions') "
                + "AND indexdef ILIKE '% USING gin %'", Integer.class), "no GIN index until a query needs one");
    }

    @Test
    void database_rejectsContentThatIsNotAnArray() {
        PageView page = create("about");

        // "[]" in quotes is a JSON string: what a document that was serialised twice looks like.
        for (String notAnArray : List.of("{}", "{\"sections\":[]}", "\"[]\"", "1", "true", "null")) {
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                    "UPDATE page_revisions SET content = ?::jsonb WHERE id = ?", notAnArray, page.draftRevisionId()),
                    notAnArray);
        }
        assertThrows(DataIntegrityViolationException.class,
                () -> jdbc.update("UPDATE page_revisions SET content = NULL WHERE id = ?", page.draftRevisionId()));
        assertEquals(1, jdbc.update("UPDATE page_revisions SET content = '[1, \"two\", null, [], {}]'::jsonb WHERE id = ?",
                page.draftRevisionId()), "any array is fine; what is inside is the section schema's business");
    }

    @Test
    void database_rejectsATranslationsSnapshotThatIsNotAnObject() {
        PageView page = create("about");

        for (String notAnObject : List.of("[]", "[{\"de\":{}}]", "\"{}\"", "1", "false", "null")) {
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                    "UPDATE page_revisions SET translations_snapshot = ?::jsonb WHERE id = ?",
                    notAnObject, page.draftRevisionId()), notAnObject);
        }
        assertEquals(1, jdbc.update("UPDATE page_revisions SET translations_snapshot = '{}'::jsonb WHERE id = ?",
                page.draftRevisionId()));
        assertEquals(1, jdbc.update("UPDATE page_revisions SET translations_snapshot = NULL WHERE id = ?",
                page.draftRevisionId()), "SQL NULL means no snapshot");
    }

    @Test
    void documents_roundTripThroughJsonb_withNestedSectionsAndAllThreeLanguages() {
        PageView saved = pageService.createPage(
                new PageDraft("about", "About", false, richContent(), richTranslations()));

        PageView read = pageService.get(saved.id()); // a new transaction: loaded from the database, not cached

        assertJsonEquals(richContent(), read.draft().content());
        assertJsonEquals(richTranslations(), read.draft().translationsSnapshot());
        // In the database they are real documents, not JSON text inside a JSON string.
        assertEquals("array", jdbc.queryForObject("SELECT jsonb_typeof(content) FROM page_revisions WHERE id = ?",
                String.class, saved.draftRevisionId()));
        assertEquals("object", jdbc.queryForObject(
                "SELECT jsonb_typeof(translations_snapshot) FROM page_revisions WHERE id = ?", String.class,
                saved.draftRevisionId()));
        assertEquals("İstanbul'da güzel bir gün: şğıİ", jdbc.queryForObject(
                "SELECT content -> 0 -> 'content' ->> 'subtitle' FROM page_revisions WHERE id = ?", String.class,
                saved.draftRevisionId()));
        assertEquals("İletişime geçin", jdbc.queryForObject(
                "SELECT translations_snapshot -> 'tr' ->> 'cta' FROM page_revisions WHERE id = ?", String.class,
                saved.draftRevisionId()));
    }

    @Test
    void documents_comeBackSemanticallyEqual_notByteIdentical() {
        String saved = "[ {\"id\": \"s\",  \"type\": \"custom\", \"variant\": \"text\", \"visible\": true, \"anchor\": \"s\",\n"
                + "  \"content\": {\"zeta\": 1,   \"alpha\": [3, 1, 2], \"n\": 1e2, \"price\": 1.50} } ]";

        PageView created = pageService.createPage(new PageDraft("about", "About", false, json(saved), null));

        String stored = jdbc.queryForObject("SELECT content::text FROM page_revisions WHERE id = ?", String.class,
                created.draftRevisionId());
        assertNotEquals(saved, stored, "jsonb does not keep whitespace, key order or number spelling");
        JsonNode read = pageService.get(created.id()).draft().content();
        assertJsonEquals(json(saved), read);
        assertEquals("[3,1,2]", read.get(0).get("content").get("alpha").toString(), "array order is part of the document");
    }

    @Test
    void sectionOrder_isPreservedThroughSavePublishAndRestore() {
        List<String> descending = new ArrayList<>();
        for (int i = 20; i >= 1; i--) {
            descending.add("section-" + i); // not alphabetical, not by length: nothing the database could sort it back into
        }
        PageView v1 = publish(pageService.createPage(new PageDraft("about", "v1", false, sections(descending), null)));
        assertEquals(descending, sectionIds(pageService.get(v1.id()).published().content()));

        List<String> reversed = new ArrayList<>(descending);
        Collections.reverse(reversed);
        PageView d2 = pageService.saveDraft(v1.id(), v1.version(), new PageDraft("about", "v2", false, sections(reversed), null));
        assertEquals(reversed, sectionIds(d2.draft().content()));
        assertEquals(descending, sectionIds(d2.published().content()), "the published order is untouched by the draft");

        PageView restored = pageService.restore(d2.id(), v1.publishedRevisionId(), d2.version());
        assertEquals(descending, sectionIds(restored.draft().content()));
        assertEquals(descending, sectionIds(pageService.getPublicPage("about").content()));
    }

    @Test
    void publishUnpublishRestore_keepEveryRevisionsDocumentsIntact() {
        PageView v1 = publish(pageService.createPage(new PageDraft("about", "v1", false, richContent(), richTranslations())));
        JsonNode v2Content = PageTestJson.sections("only");
        JsonNode v2Translations = json("{\"de\":{\"a\":\"b\"}}");
        PageView d2 = pageService.saveDraft(v1.id(), v1.version(), new PageDraft("about", "v2", false, v2Content, v2Translations));
        PageView v2 = pageService.publish(d2.id(), d2.version());

        PageView restored = pageService.restore(v2.id(), v1.publishedRevisionId(), v2.version());

        assertJsonEquals(richContent(), restored.draft().content());
        assertJsonEquals(richTranslations(), restored.draft().translationsSnapshot());
        assertJsonEquals(v2Content, restored.published().content());
        assertJsonEquals(v2Translations, restored.published().translationsSnapshot());

        PageView unpublished = pageService.unpublish(restored.id(), restored.version());
        List<RevisionView> history = pageService.revisions(unpublished.id()); // newest first
        assertEquals(3, history.size());
        assertJsonEquals(richContent(), history.get(0).content());       // the restored copy
        assertJsonEquals(richTranslations(), history.get(0).translationsSnapshot());
        assertJsonEquals(v2Content, history.get(1).content());           // v2
        assertJsonEquals(v2Translations, history.get(1).translationsSnapshot());
        assertJsonEquals(richContent(), history.get(2).content());       // v1, as it was published
        assertJsonEquals(richTranslations(), history.get(2).translationsSnapshot());
    }

    @Test
    void aPublishedRevision_isNeverMutatedLater() {
        PageView published = publish(pageService.createPage(
                new PageDraft("about", "Live", false, richContent(), richTranslations())));
        String before = revisionDocuments(published.publishedRevisionId());

        PageView draft = pageService.saveDraft(published.id(), published.version(),
                new PageDraft("about", "Next", false, PageTestJson.sections("next"), json("{\"de\":{}}")));
        draft = pageService.saveDraft(draft.id(), draft.version(), new PageDraft("about", "Next again", false, PageTestJson.sections("again"), null));
        draft = pageService.restore(draft.id(), published.publishedRevisionId(), draft.version());
        draft = pageService.saveDraft(draft.id(), draft.version(), titled("about", "And again"));
        PageView discarded = pageService.discardDraft(draft.id(), draft.version());
        PageView republished = publish(pageService.saveDraft(discarded.id(), discarded.version(), titled("about", "Final")));
        pageService.unpublish(republished.id(), republished.version());

        assertEquals(before, revisionDocuments(published.publishedRevisionId()),
                "the documents of a revision that was published are the same rows as when it was published");
        assertEquals("Live", jdbc.queryForObject("SELECT title FROM page_revisions WHERE id = ?", String.class,
                published.publishedRevisionId()));
    }

    @Test
    void draftAndPublishedDocuments_areStrictlyIsolated_inBothDirections() {
        JsonNode liveContent = PageTestJson.sections("live");
        JsonNode liveTranslations = json("{\"de\":{\"k\":\"live\"}}");
        JsonNode draftContent = PageTestJson.sections("draft");
        JsonNode draftTranslations = json("{\"de\":{\"k\":\"draft\"}}");
        PageView published = publish(pageService.createPage(new PageDraft("about", "Live", false, liveContent, liveTranslations)));

        PageView withDraft = pageService.saveDraft(published.id(), published.version(),
                new PageDraft("about", "Draft", false, draftContent, draftTranslations));

        assertJsonEquals(liveContent, withDraft.published().content());
        assertJsonEquals(liveTranslations, withDraft.published().translationsSnapshot());
        assertJsonEquals(draftContent, withDraft.draft().content());
        assertJsonEquals(draftTranslations, withDraft.draft().translationsSnapshot());
        PublicPageView visible = pageService.getPublicPage("about");
        assertJsonEquals(liveContent, visible.content());
        assertJsonEquals(liveTranslations, visible.translations());

        // And editing the draft once more reaches neither the published revision nor what the public sees.
        PageView edited = pageService.saveDraft(withDraft.id(), withDraft.version(),
                new PageDraft("about", "Draft 2", false, PageTestJson.sections("draft-2"), null));
        assertJsonEquals(liveContent, edited.published().content());
        assertJsonEquals(liveContent, pageService.getPublicPage("about").content());
        assertJsonEquals(liveTranslations, pageService.getPublicPage("about").translations());
    }

    @Test
    void invalidDocuments_areRejectedBeforeAnythingIsWritten() {
        ObjectNode withNulInName = JsonNodeFactory.instance.objectNode();
        withNulInName.put("a\0b", 1);
        ObjectNode withLoneSurrogateInName = JsonNodeFactory.instance.objectNode();
        withLoneSurrogateInName.put("k\uDF89", 1);
        ObjectNode withLoneSurrogateInTranslation = JsonNodeFactory.instance.objectNode();
        withLoneSurrogateInTranslation.putObject("de").put("k", "x\uD83C");
        List<PageDraft> invalid = List.of(
                // content must be an array ...
                documents(json("{}"), null), documents(json("{\"sections\":[]}"), null),
                documents(json("\"[]\""), null), documents(json("1"), null), documents(json("true"), null),
                // ... and translationsSnapshot an object
                documents(empty(), json("[]")), documents(empty(), json("\"{}\"")), documents(empty(), json("1")),
                documents(empty(), json("false")),
                // what jsonb cannot store: U+0000 in a string or a property name, and a number that is no number
                documents(json("[\"a\\u0000b\"]"), null),
                documents(JsonNodeFactory.instance.arrayNode().add(withNulInName), null),
                documents(empty(), json("{\"de\":{\"k\":\"x\\u0000\"}}")),
                documents(JsonNodeFactory.instance.arrayNode().add(Double.POSITIVE_INFINITY), null),
                // an unpaired surrogate is no character: written as '?', the revision would silently differ from what
                // was saved (a valid pair, like the emoji in richContent(), is stored and read back unchanged)
                documents(JsonNodeFactory.instance.arrayNode().add("lone \uD83C high"), null),
                documents(JsonNodeFactory.instance.arrayNode().add("lone \uDF89 low"), null),
                documents(JsonNodeFactory.instance.arrayNode().add(withLoneSurrogateInName), null),
                documents(empty(), withLoneSurrogateInTranslation),
                // over the size limit
                documents(JsonNodeFactory.instance.arrayNode().add("x".repeat(PageService.MAX_JSON_LENGTH)), null),
                documents(empty(), JsonNodeFactory.instance.objectNode().put("de", "x".repeat(PageService.MAX_JSON_LENGTH))));

        for (int i = 0; i < invalid.size(); i++) {
            PageDraft draft = invalid.get(i);
            assertThrows(PageValidationException.class, () -> pageService.createPage(draft), "invalid draft #" + i);
        }
        assertEquals(0, pageCount());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM page_revisions", Integer.class));
    }

    @Test
    void documents_atExactlyTheSizeLimit_areStored() {
        int overhead = PageTestJson.sections("big").toString().length() + "{\"pad\":\"\"}".length() - "{}".length();
        JsonNode atLimit = json("[" + PageTestJson.section("big", "{\"pad\":\"" + "x".repeat(PageService.MAX_JSON_LENGTH - overhead) + "\"}") + "]");
        assertEquals(PageService.MAX_JSON_LENGTH, atLimit.toString().length(), "one section, padded to exactly the limit");

        PageView created = assertDoesNotThrow(
                () -> pageService.createPage(new PageDraft("big", "Big", false, atLimit, null)));

        assertJsonEquals(atLimit, pageService.get(created.id()).draft().content());
    }

    // ── The section schema (#34) ──────────────────────────────────────────────

    /** A section of the given type and variant with {@code content} (JSON text), as the schema wants its envelope. */
    private static String sectionOf(String id, String type, String variant, String content) {
        return "{\"id\":\"" + id + "\",\"type\":\"" + type + "\",\"variant\":\"" + variant
                + "\",\"visible\":true,\"anchor\":\"" + id + "\",\"content\":" + content + "}";
    }

    /** Content the schema refuses, with where the message has to point. */
    private static Map<String, String> contentThatBreaksTheSchema() {
        Map<String, String> broken = new LinkedHashMap<>();
        broken.put("[{\"id\":\"a\"}]", "/0/type");                                                       // no type
        broken.put("[" + sectionOf("a", "carousel", "default", "{}") + "]", "/0/type");                   // unknown type
        broken.put("[" + sectionOf("a", "hero", "text", "{}") + "]", "/0/variant");                       // a variant of another type
        broken.put("[" + sectionOf("a", "services", "default", "{\"items\":[{\"delay\":\"fast\"}]}") + "]",
                "/0/content/items/0/delay");                                                              // the wrong kind of value, deep inside
        broken.put("[" + sectionOf("a", "hero", "default", "[]") + "]", "/0/content");                    // content that is no object
        broken.put("[\"a\"]", "/0");                                                                      // a section that is no object
        broken.put("[" + sectionOf("a", "hero", "default", "{}") + "," + sectionOf("b", "about", "default", "{}") + ","
                + sectionOf("a", "blog", "default", "{}") + "]", "/2/id");                                // an id used twice
        broken.put("[{\"id\":\"a\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"a\",\"content\":{},\"visble\":false}]",
                "visble");                                                                                // a typo in the envelope
        return broken;
    }

    @Test
    void createPageAndSaveDraft_refuseSectionsThatBreakTheSchema_namingWhere_andChangeNothing() {
        PageView page = pageService.createPage(new PageDraft("about", "About", false, PageTestJson.sections("keep"), null));
        long version = pageService.get(page.id()).version();

        contentThatBreaksTheSchema().forEach((content, pointsAt) -> {
            PageValidationException onCreate = assertThrows(PageValidationException.class,
                    () -> pageService.createPage(new PageDraft("other", "Other", false, json(content), null)), content);
            PageValidationException onSave = assertThrows(PageValidationException.class,
                    () -> pageService.saveDraft(page.id(), page.version(), new PageDraft("about", "Changed", false, json(content), null)), content);

            for (PageValidationException e : List.of(onCreate, onSave)) {
                assertTrue(e.getMessage().startsWith("'content' verletzt das Schema der Abschnitte: "), e.getMessage());
                assertTrue(e.getMessage().contains(pointsAt), "'" + e.getMessage() + "' does not point at " + pointsAt);
            }
        });

        assertEquals(1, pageCount(), "a refused create leaves no page");
        assertEquals(1, revisionCount(page.id()), "a refused save leaves no revision");
        PageView unchanged = pageService.get(page.id());
        assertEquals(version, unchanged.version());
        assertEquals("About", unchanged.draft().title());
        assertJsonEquals(PageTestJson.sections("keep"), unchanged.draft().content());
    }

    @Test
    void unknownContentFields_areStoredExactlyAsReceived_atEveryDepth_andComeBackThroughSaveAndPublish() {
        JsonNode withExtras = json("[" + sectionOf("h", "hero", "default", "{\"title\":\"T\",\"mystery\":{\"deep\":[1,{\"x\":null}]},"
                + "\"buttons\":{\"primary\":{\"label\":\"A\",\"rel\":\"nofollow\"},\"tertiary\":{\"label\":\"C\"}}}") + ","
                + sectionOf("s", "services", "default", "{\"items\":[{\"title\":\"T\",\"price\":null,\"badge\":{\"a\":1}}],\"layout\":\"grid\"}") + "]");

        PageView created = pageService.createPage(new PageDraft("about", "About", false, withExtras, null));
        PageView saved = pageService.saveDraft(created.id(), created.version(), new PageDraft("about", "About", false, withExtras, null));
        PageView published = publish(saved);

        assertJsonEquals(withExtras, pageService.get(created.id()).draft().content());
        assertJsonEquals(withExtras, published.published().content());
        assertJsonEquals(withExtras, pageService.getPublicPage("about").content());
        assertTrue(revisionDocuments(published.publishedRevisionId()).contains("mystery"), "the unknown field is in the stored document");
    }

    @Test
    void restore_bringsBackUnknownContentFieldsExactlyAsTheyWereStored() {
        JsonNode withExtras = json("[" + sectionOf("h", "hero", "default", "{\"title\":\"T\",\"mystery\":{\"deep\":[1,{\"x\":null}]},"
                + "\"buttons\":{\"primary\":{\"label\":\"A\",\"rel\":\"nofollow\"},\"tertiary\":{\"label\":\"C\"}}}") + "]");
        PageView v1 = publish(pageService.createPage(new PageDraft("about", "v1", false, withExtras, null)));
        PageView d2 = pageService.saveDraft(v1.id(), v1.version(), new PageDraft("about", "v2", false, PageTestJson.sections("other"), null));

        PageView restored = pageService.restore(d2.id(), v1.publishedRevisionId(), d2.version());

        assertJsonEquals(withExtras, restored.draft().content());
        assertTrue(revisionDocuments(restored.draftRevisionId()).contains("mystery"), "the unknown field is in the stored document");
    }

    @Test
    void publish_refusesADraftThatTheSchemaDoesNotAccept_andChangesNothing() {
        PageView created = create("about");
        // a draft written before the schema existed, or when it was looser
        jdbc.update("UPDATE page_revisions SET content = '[{\"id\":\"legacy\",\"type\":\"carousel\"}]'::jsonb WHERE id = ?",
                created.draftRevisionId());
        PageView before = pageService.get(created.id());

        PageValidationException refused = assertThrows(PageValidationException.class,
                () -> pageService.publish(created.id(), created.version()));

        assertTrue(refused.getMessage().contains("/0/type"), refused.getMessage());
        PageView after = pageService.get(created.id());
        assertEquals(before, after, "version, state, pointers and the draft are as they were");
        assertEquals(PageState.DRAFT, after.state());
        assertNull(after.publishedRevisionId());
        assertNull(after.activeSlug());
        assertNull(after.publishedAt());
        assertEquals(1, revisionCount(created.id()));
        assertThrows(PageNotFoundException.class, () -> pageService.getPublicPage("about"), "nothing is served");
    }

    @Test
    void publish_ofADraftTheSchemaRefuses_leavesThePublishedRevisionServed() {
        PageView v1 = publish(create("about"));
        PageView d2 = pageService.saveDraft(v1.id(), v1.version(), titled("about", "Second"));
        jdbc.update("UPDATE page_revisions SET content = '[{\"id\":\"legacy\",\"type\":\"carousel\"}]'::jsonb WHERE id = ?",
                d2.draftRevisionId());
        PageView before = pageService.get(d2.id());

        assertThrows(PageValidationException.class, () -> pageService.publish(d2.id(), d2.version()));

        assertEquals(before, pageService.get(d2.id()));
        assertEquals(PageState.PUBLISHED_WITH_DRAFT, pageService.get(d2.id()).state());
        assertEquals(v1.publishedRevisionId(), pageService.get(d2.id()).publishedRevisionId());
        assertEquals("Title about", pageService.getPublicPage("about").title(), "the site keeps serving what it served");
    }

    @Test
    void publish_stillPublishesADraftTheSchemaAccepts_evenWhenOtherRevisionsOfThePageDoNot() {
        PageView v1 = publish(create("about"));
        jdbc.update("UPDATE page_revisions SET content = '[{\"id\":\"legacy\",\"type\":\"carousel\"}]'::jsonb WHERE id = ?",
                v1.publishedRevisionId());
        PageView d2 = pageService.saveDraft(v1.id(), v1.version(), titled("about", "Second"));

        PageView published = pageService.publish(d2.id(), d2.version());

        assertEquals(PageState.PUBLISHED, published.state());
        assertEquals("Second", pageService.getPublicPage("about").title());
    }

    @Test
    void restore_refusesARevisionThatTheSchemaNoLongerAccepts_namingWhy_andChangesNothing() {
        PageView v1 = publish(pageService.createPage(new PageDraft("about", "v1", false, PageTestJson.sections("old"), null)));
        PageView d2 = pageService.saveDraft(v1.id(), v1.version(), new PageDraft("about", "v2", false, PageTestJson.sections("new"), null));
        // a revision written before the schema existed, or when it was looser
        jdbc.update("UPDATE page_revisions SET content = '[{\"id\":\"legacy\",\"type\":\"carousel\"}]'::jsonb WHERE id = ?",
                v1.publishedRevisionId());

        PageValidationException refused = assertThrows(PageValidationException.class,
                () -> pageService.restore(d2.id(), v1.publishedRevisionId(), d2.version()));

        assertTrue(refused.getMessage().contains("/0/type"), refused.getMessage());
        PageView unchanged = pageService.get(d2.id());
        assertEquals(d2.version(), unchanged.version());
        assertEquals(2, revisionCount(d2.id()), "no revision was written");
        assertJsonEquals(PageTestJson.sections("new"), unchanged.draft().content());
    }

    @Test
    void restore_stillBringsBackARevisionTheSchemaAccepts() {
        PageView v1 = publish(pageService.createPage(new PageDraft("about", "v1", false, PageTestJson.sections("old"), null)));
        PageView d2 = pageService.saveDraft(v1.id(), v1.version(), new PageDraft("about", "v2", false, PageTestJson.sections("new"), null));

        PageView restored = pageService.restore(d2.id(), v1.publishedRevisionId(), d2.version());

        assertJsonEquals(PageTestJson.sections("old"), restored.draft().content());
    }

    private static PageDraft documents(JsonNode content, JsonNode translations) {
        return new PageDraft("ok", "T", false, content, translations);
    }

    private static JsonNode richContent() {
        return json("""
                [
                  {"id":"hero","type":"hero","variant":"default","visible":true,"anchor":"hero",
                    "content":{"title":"Größe & Maß – Büro","subtitle":"İstanbul'da güzel bir gün: şğıİ",
                    "emoji":"🎨","count":0,"neg":-1,"ratio":1.5,"big":12345678901,"on":true,"off":false,"nothing":null,
                    "tags":["a","b",["nested",{"deep":[1,2,3]}]]}},
                  {"id":"text","type":"custom","variant":"text","visible":true,"anchor":"text",
                    "content":{"html":"<p class=\\"x\\">quote \\" backslash \\\\ newline \\n</p>"}},
                  {"id":"cta","type":"custom","variant":"cards","visible":false,"anchor":"cta","content":{}}
                ]""");
    }

    private static JsonNode richTranslations() {
        return json("""
                {"de":{"hero.title":"Willkommen – schön, dass Sie da sind","cta":"Jetzt anfragen"},
                 "en":{"hero.title":"Welcome – glad you're here","cta":"Get in touch"},
                 "tr":{"hero.title":"Hoş geldiniz – burada olmanız güzel","cta":"İletişime geçin"}}""");
    }

    private static JsonNode sections(List<String> ids) {
        return PageTestJson.sections(ids.toArray(String[]::new));
    }

    private static List<String> sectionIds(JsonNode content) {
        List<String> ids = new ArrayList<>();
        content.values().forEach(section -> ids.add(section.get("id").stringValue()));
        return ids;
    }

    private String columnNullable(String column) {
        return jdbc.queryForObject("SELECT is_nullable FROM information_schema.columns "
                + "WHERE table_name = 'page_revisions' AND column_name = ?", String.class, column);
    }

    private List<String> constraintNames(String table, String type) {
        return jdbc.queryForList("SELECT conname FROM pg_constraint WHERE conrelid = to_regclass(?) AND contype::text = ?",
                String.class, table, type);
    }

    /** The stored text of both documents of a revision, as the database canonicalised it. */
    private String revisionDocuments(Long revisionId) {
        return jdbc.queryForObject("SELECT content::text || ' | ' || COALESCE(translations_snapshot::text, 'NULL') "
                + "FROM page_revisions WHERE id = ?", String.class, revisionId);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /** A fresh empty section list each time: nodes are mutable, so drafts never share one. */
    private static JsonNode empty() {
        return json("[]");
    }

    private static PageDraft draft(String slug) {
        return new PageDraft(slug, "Title " + slug, false, empty(), null);
    }

    private static PageDraft titled(String slug, String title) {
        return new PageDraft(slug, title, false, empty(), null);
    }

    private PageView create(String slug) {
        return pageService.createPage(draft(slug));
    }

    private PageView createHome(String slug) {
        return pageService.createPage(new PageDraft(slug, "Title " + slug, true, empty(), null));
    }

    private PageView publish(PageView page) {
        return pageService.publish(page.id(), page.version());
    }

    private Object publishOutcome(PageView page) {
        try {
            publish(page);
            return "ok";
        } catch (PageConflictException e) {
            return e;
        }
    }

    private Object saveOutcome(PageView page, String title) {
        try {
            pageService.saveDraft(page.id(), page.version(), titled("edit", title));
            return "ok";
        } catch (PageConflictException e) {
            return e;
        }
    }

    private int revisionCount(Long pageId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM page_revisions WHERE page_id = ?", Integer.class, pageId);
    }

    private int pageCount() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM pages", Integer.class);
    }

    private long auditCount(Long pageId, String action) {
        return auditLogRepository.findTop200ByOrderByCreatedAtDesc().stream()
                .filter(a -> "PAGE".equals(a.getEntityType()) && String.valueOf(pageId).equals(a.getEntityId())
                        && action.equals(a.getAction()))
                .count();
    }
}
