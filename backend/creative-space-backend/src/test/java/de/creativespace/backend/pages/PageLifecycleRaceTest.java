package de.creativespace.backend.pages;

import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.audit.AuditLogRepository;
import de.creativespace.backend.pages.PageService.PageConflictException;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageState;
import de.creativespace.backend.pages.PageService.PageView;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.mockito.stubbing.Answer;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static de.creativespace.backend.pages.PageTestConcurrency.runConcurrently;
import static de.creativespace.backend.pages.PageTestJson.json;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.params.provider.Arguments.arguments;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mockingDetails;

/**
 * Two admins hold the same page at the same version and act at the same moment (Issue #32), against
 * a real PostgreSQL. Whatever the interleaving, exactly one operation wins, the other answers a 409
 * (never a 500), and the page ends up exactly where the winner alone would have left it: no mixed
 * document, no half-moved pointer, no audit entry for the loser.
 *
 * <p>{@link #twoOperationsAtTheSameVersion} covers every pair of operations from both starting
 * states; its assertions hold for every interleaving, so it cannot flake. It relies on chance to
 * hit the narrow windows, so {@link #aDraftDiscardedBetweenThePageReadAndTheRevisionRead} and
 * {@link #aReadDuringADiscardSeesThePageAsItWasBeforeIt} pin the one that matters by construction:
 * they park an operation (a write, a read) between reading the page and reading a revision, and let
 * a discard delete that revision in between.
 */
class PageLifecycleRaceTest extends AbstractIntegrationTest {

    /** Rounds per pair; the assertions do not depend on who wins, so more rounds only widen the net. */
    private static final int ROUNDS = 3;

    private enum Op {
        SAVE, PUBLISH, DISCARD, RESTORE, UNPUBLISH;

        /** A page that was never published has nothing to unpublish; every other operation fits both starts. */
        boolean worksOn(Start start) {
            return !(this == UNPUBLISH && start == Start.DRAFT_ONLY);
        }
    }

    private enum Start { DRAFT_ONLY, PUBLISHED_WITH_DRAFT }

    @Autowired
    private PageService pageService;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private AuditLogRepository auditLogRepository;

    // Delegates to the real repository; only the interleaving test stubs it.
    @MockitoSpyBean
    private PageRevisionRepository revisions;

    private final AtomicInteger slugs = new AtomicInteger();

    // The pointers are NULLed first so the (deferred) FKs and CHECKs never see a half-deleted state.
    @BeforeEach
    void cleanPages() {
        jdbc.update("UPDATE pages SET draft_revision_id = NULL, published_revision_id = NULL, "
                + "active_slug = NULL, active_is_home = FALSE");
        jdbc.update("DELETE FROM page_revisions");
        jdbc.update("DELETE FROM pages");
    }

    static Stream<Arguments> everyPairOfOperations() {
        List<Arguments> pairs = new ArrayList<>();
        for (Start start : Start.values()) {
            for (int i = 0; i < Op.values().length; i++) {
                for (int j = i; j < Op.values().length; j++) {
                    pairs.add(arguments(Op.values()[i], Op.values()[j], start));
                }
            }
        }
        return pairs.stream();
    }

    @ParameterizedTest(name = "{0} against {1} on a page that is {2}")
    @MethodSource("everyPairOfOperations")
    void twoOperationsAtTheSameVersion(Op first, Op second, Start start) throws Exception {
        for (int round = 0; round < ROUNDS; round++) {
            PageView page = pageIn(start);
            long auditBefore = auditCount(page.id());

            List<Object> outcomes = runConcurrently(
                    () -> outcome(() -> run(first, page)), () -> outcome(() -> run(second, page)));

            assertResolvedCleanly(start, page, auditBefore, List.of(first, second), outcomes);
        }
    }

    static Stream<Arguments> operationsThatReadTheDraftRevision() {
        return Stream.of(Start.values()).flatMap(start ->
                Stream.of(Op.SAVE, Op.PUBLISH, Op.DISCARD, Op.RESTORE).map(op -> arguments(op, start)));
    }

    /**
     * A discard is the only operation that deletes a revision, and every operation but unpublish
     * reads the draft revision right after the page. Parked between those two reads, the victim
     * would find the revision gone and fail with an IllegalStateException (a 500) instead of
     * reporting that the page changed underneath it (a 409).
     */
    @ParameterizedTest(name = "{0} while a discard deletes the draft it is about to read, page is {1}")
    @MethodSource("operationsThatReadTheDraftRevision")
    void aDraftDiscardedBetweenThePageReadAndTheRevisionRead(Op victim, Start start) throws Exception {
        PageView page = pageIn(start);
        long auditBefore = auditCount(page.id());

        List<Object> outcomes = interleave(
                () -> outcome(() -> run(victim, page)), () -> outcome(() -> run(Op.DISCARD, page)));

        assertResolvedCleanly(start, page, auditBefore, List.of(victim, Op.DISCARD), outcomes);
    }

    /**
     * A plain read takes no lock, so it cannot queue up behind the discard: its two reads (the page,
     * then the revision the page points at) have to see the same moment instead, which is the page as
     * it was before the discard.
     */
    @ParameterizedTest(name = "a read while a discard deletes the draft it is about to read, page is {0}")
    @EnumSource(Start.class)
    void aReadDuringADiscardSeesThePageAsItWasBeforeIt(Start start) throws Exception {
        PageView page = pageIn(start);

        List<Object> outcomes = interleave(() -> pageService.get(page.id()), () -> outcome(() -> run(Op.DISCARD, page)));

        assertEquals("ok", outcomes.get(1), "a read must not hold the discard up");
        PageView seen = (PageView) outcomes.get(0);
        assertEquals(page.version(), seen.version());
        assertEquals(page.state(), seen.state());
        assertEquals(page.draftRevisionId(), seen.draftRevisionId());
        assertEquals(page.draft().id(), seen.draft().id());
    }

    /**
     * Runs the victim until its first revision read and parks it there, which is after it has read the
     * page; then runs the interferer for up to half a second and only then lets the victim carry on.
     * Without a lock on the page the interferer commits in that window; with one it queues up behind
     * the victim. Returns the victim's and the interferer's outcome, in that order.
     */
    private List<Object> interleave(Callable<Object> victim, Callable<Object> interferer) throws Exception {
        AtomicReference<Thread> victimThread = new AtomicReference<>();
        CountDownLatch victimParked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        // The repository is a JDK proxy: callRealMethod() would hit the abstract interface method, so
        // hand the read on to what Spring set the spy up to do by default, which is the real repository.
        Answer<?> realRead = mockingDetails(revisions).getMockCreationSettings().getDefaultAnswer();
        doAnswer(read -> {
            if (Thread.currentThread() == victimThread.get() && victimParked.getCount() > 0) {
                victimParked.countDown();
                assertTrue(release.await(15, TimeUnit.SECONDS), "the parked operation must be released");
            }
            return realRead.answer(read);
        }).when(revisions).findById(any());

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Object> victimResult = executor.submit(() -> {
                victimThread.set(Thread.currentThread());
                return victim.call();
            });
            assertTrue(victimParked.await(15, TimeUnit.SECONDS), "the victim must reach its revision read");
            Future<Object> interfererResult = executor.submit(interferer);
            try {
                interfererResult.get(500, TimeUnit.MILLISECONDS);
            } catch (TimeoutException queuedBehindTheVictim) {
                // fine: what the callers assert holds either way
            }
            release.countDown();
            return List.of(victimResult.get(15, TimeUnit.SECONDS), interfererResult.get(15, TimeUnit.SECONDS));
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    // ── Oracle ────────────────────────────────────────────────────────────────

    /** What exactly one of the operations winning (or none, if neither can work) has to look like. */
    private void assertResolvedCleanly(Start start, PageView before, long auditBefore, List<Op> ops, List<Object> outcomes) {
        String context = ops + " on a page that is " + start + ", outcomes: " + outcomes;
        List<Op> winners = IntStream.range(0, ops.size()).filter(i -> "ok".equals(outcomes.get(i))).mapToObj(ops::get).toList();
        boolean someoneCanWin = ops.stream().anyMatch(op -> op.worksOn(start));
        assertEquals(someoneCanWin ? 1 : 0, winners.size(), context);

        PageView after = pageService.get(before.id());
        long audited = auditCount(before.id()) - auditBefore;
        if (winners.isEmpty()) {
            assertEquals(before.version(), after.version(), context);
            assertEquals(before.state(), after.state(), context);
            assertEquals(0, audited, context);
        } else {
            Op winner = winners.get(0);
            assertEquals(before.version() + 1, after.version(), context);
            assertEquals(stateAfter(start, winner), after.state(), context);
            assertEquals(revisionsAfter(start, winner), revisionCount(before.id()), context);
            assertEquals(1, audited, context);
        }
        // The published pointer and the slug the database keeps unique move together.
        assertEquals(after.publishedRevisionId() != null, after.activeSlug() != null, context);
        if (after.published() != null) {
            assertEquals(after.published().slug(), after.activeSlug(), context);
        }
    }

    private static PageState stateAfter(Start start, Op winner) {
        return switch (winner) {
            case SAVE, RESTORE -> start == Start.DRAFT_ONLY ? PageState.DRAFT : PageState.PUBLISHED_WITH_DRAFT;
            case PUBLISH -> PageState.PUBLISHED;
            case DISCARD -> start == Start.DRAFT_ONLY ? PageState.UNPUBLISHED : PageState.PUBLISHED;
            case UNPUBLISH -> PageState.DRAFT; // the orphan draft outlives the publication
        };
    }

    private static int revisionsAfter(Start start, Op winner) {
        int before = start == Start.DRAFT_ONLY ? 1 : 2;
        return winner == Op.DISCARD ? before - 1 : before;
    }

    // ── Fixtures ──────────────────────────────────────────────────────────────

    private PageView pageIn(Start start) {
        String slug = "race-" + slugs.incrementAndGet();
        PageView created = pageService.createPage(draft(slug, "Title " + slug));
        if (start == Start.DRAFT_ONLY) {
            return created;
        }
        PageView published = pageService.publish(created.id(), created.version());
        return pageService.saveDraft(published.id(), published.version(), draft(slug, "Draft " + slug));
    }

    private PageView run(Op op, PageView page) {
        return switch (op) {
            case SAVE -> pageService.saveDraft(page.id(), page.version(), draft(page.draft().slug(), "Edited"));
            case PUBLISH -> pageService.publish(page.id(), page.version());
            case DISCARD -> pageService.discardDraft(page.id(), page.version());
            case RESTORE -> pageService.restore(page.id(),
                    page.publishedRevisionId() != null ? page.publishedRevisionId() : page.draftRevisionId(), page.version());
            case UNPUBLISH -> pageService.unpublish(page.id(), page.version());
        };
    }

    /** "ok", or the conflict; any other failure (a 500 in production) propagates and fails the test. */
    private static Object outcome(Supplier<PageView> operation) {
        try {
            operation.get();
            return "ok";
        } catch (PageConflictException e) {
            return e;
        }
    }

    private static PageDraft draft(String slug, String title) {
        return new PageDraft(slug, title, false, json("[]"), null);
    }

    private int revisionCount(Long pageId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM page_revisions WHERE page_id = ?", Integer.class, pageId);
    }

    private long auditCount(Long pageId) {
        return auditLogRepository.findTop200ByOrderByCreatedAtDesc().stream()
                .filter(a -> "PAGE".equals(a.getEntityType()) && String.valueOf(pageId).equals(a.getEntityId()))
                .count();
    }
}
