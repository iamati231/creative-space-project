package de.creativespace.backend.pages;

import de.creativespace.backend.pages.LegacyPagesMigration.Outcome;
import de.creativespace.backend.pages.LegacyPagesMigration.RunResult;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * A rebuild of the mirror meeting an editor's save of a mirror page (#33). The save locks the page row first and writes
 * to the table afterwards. A rebuild that took a table lock which does not conflict with that first lock would be granted
 * it at once, delete the mirror pages, wait for the editor's row lock, while the editor waits for the table lock at its
 * write: a deadlock that the database resolves by failing one of the two. With EXCLUSIVE the rebuild waits for the
 * save to finish before it starts, as the page import does.
 */
class LegacyMigrationEditorRaceTest extends AbstractLegacyMigrationTest {

    @Autowired
    private LegacyPagesMigration migration;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Test
    void aRebuildWaitsForAnEditorsSaveOfAMirrorPage_insteadOfDeadlockingWithIt() throws Exception {
        migration.run(false);
        long home = idOf("home");
        CountDownLatch editorHoldsTheRow = new CountDownLatch(1);
        CountDownLatch rebuildIsWaiting = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> editor = pool.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
                jdbc.queryForObject("SELECT id FROM pages WHERE id = ? FOR UPDATE", Long.class, home);
                editorHoldsTheRow.countDown();
                try {
                    assertTrue(rebuildIsWaiting.await(30, TimeUnit.SECONDS), "the rebuild never started waiting");
                } catch (InterruptedException e) {
                    throw new IllegalStateException(e);
                }
                jdbc.update("UPDATE pages SET updated_at = now() WHERE id = ?", home);
            }));
            assertTrue(editorHoldsTheRow.await(30, TimeUnit.SECONDS));

            // force: the mirror is rebuilt although it is up to date; the editor's save leaves the page's version alone
            // (a raw UPDATE), so this is not an edit that the run would refuse
            Future<RunResult> rebuilding = pool.submit(() -> migration.run(true));
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
            while (jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'", Long.class) == 0) {
                assertTrue(System.nanoTime() < deadline, "the rebuild waits for nothing: it neither queues behind the editor's save nor on its row");
                Thread.sleep(50);
            }
            rebuildIsWaiting.countDown();

            editor.get(30, TimeUnit.SECONDS);
            assertEquals(Outcome.REBUILT, rebuilding.get(30, TimeUnit.SECONDS).outcome());
            assertEquals(List.of(), migration.verify().deviations());
        } finally {
            rebuildIsWaiting.countDown();
            pool.shutdownNow();
        }
    }
}
