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

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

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
                new PageDraft("about", "New title", false, "[{\"type\":\"text\"}]", "{\"de\":{}}"));

        assertEquals(created.draftRevisionId(), saved.draftRevisionId());
        assertEquals("New title", saved.draft().title());
        assertEquals("[{\"type\":\"text\"}]", saved.draft().content());
        assertEquals("{\"de\":{}}", saved.draft().translationsSnapshot());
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
                new PageDraft("about", "Draft title", false, "[\"draft\"]", null));

        assertEquals(PageState.PUBLISHED_WITH_DRAFT, withDraft.state());
        assertNotEquals(withDraft.draftRevisionId(), withDraft.publishedRevisionId());
        assertEquals(published.publishedRevisionId(), withDraft.publishedRevisionId());
        assertEquals("Title about", withDraft.published().title());
        assertEquals("[]", withDraft.published().content());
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
                new PageDraft("about", "Secret draft", false, "[\"secret\"]", "{\"secret\":true}"));

        PublicPageView visible = pageService.getPublicPage("about");

        assertEquals("Title about", visible.title());
        assertEquals("[]", visible.content());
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
                new PageDraft(null, "T", false, "[]", null),
                new PageDraft("", "T", false, "[]", null),
                new PageDraft("Has Caps", "T", false, "[]", null),
                new PageDraft("under_score", "T", false, "[]", null),
                new PageDraft("-leading", "T", false, "[]", null),
                new PageDraft("double--dash", "T", false, "[]", null),
                new PageDraft("a".repeat(PageService.MAX_SLUG_LENGTH + 1), "T", false, "[]", null),
                new PageDraft("ok", " ", false, "[]", null),
                new PageDraft("ok", null, false, "[]", null),
                new PageDraft("ok", "t".repeat(PageService.MAX_TITLE_LENGTH + 1), false, "[]", null),
                new PageDraft("ok", "T", false, "{not json", null),
                new PageDraft("ok", "T", false, "[1] trailing", null),
                new PageDraft("ok", "T", false, "[]", "{broken")));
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
    void blankContent_defaultsToAnEmptyBlockList() {
        PageView created = pageService.createPage(new PageDraft("about", "T", false, " ", null));

        assertEquals("[]", created.draft().content());
        assertNull(created.draft().translationsSnapshot());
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

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static PageDraft draft(String slug) {
        return new PageDraft(slug, "Title " + slug, false, "[]", null);
    }

    private static PageDraft titled(String slug, String title) {
        return new PageDraft(slug, title, false, "[]", null);
    }

    private PageView create(String slug) {
        return pageService.createPage(draft(slug));
    }

    private PageView createHome(String slug) {
        return pageService.createPage(new PageDraft(slug, "Title " + slug, true, "[]", null));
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

    /** Releases both tasks at the same instant so their transactions genuinely overlap. */
    private static List<Object> runConcurrently(Callable<Object> first, Callable<Object> second) throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Object> a = executor.submit(() -> {
                ready.countDown();
                go.await();
                return first.call();
            });
            Future<Object> b = executor.submit(() -> {
                ready.countDown();
                go.await();
                return second.call();
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS), "both tasks must reach the starting line");
            go.countDown();
            return List.of(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS));
        } finally {
            executor.shutdownNow();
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
