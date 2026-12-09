package de.creativespace.backend.pages;

import de.creativespace.backend.auth.AuthService;
import de.creativespace.backend.auth.jwt.JwtUtil;
import de.creativespace.backend.settings.LegacyWriteLock;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A legacy write that is already running when the write lock is switched on must not slip through it (#33).
 * The controllers look at the lock first and write afterwards, so without more a write that passed the look
 * (a save that waits for a row, an auto-translation that waits seconds for DeepL) could land after the
 * activation, after the final sync took its copy. The write therefore re-checks the lock inside its own
 * transaction, holding the lock row {@code FOR SHARE} until it commits: the activation, an update of that
 * row, waits for every write in flight, and a write that starts later sees the lock.
 *
 * <p>Both directions, for every endpoint that writes the legacy content. The interleavings are made
 * deterministic with row locks held by the test, and the test waits until PostgreSQL itself reports the
 * request as blocked ({@code pg_stat_activity}) before it moves on.
 */
class LegacyWriteLockInFlightTest extends AbstractLegacyMigrationTest {

    /** A guarded key that only this test touches. */
    private static final String PROBE = "content.race.probe";
    private static final String ACTIVATE = "UPDATE settings SET setting_value = 'true', version = version + 1 "
            + "WHERE setting_key = '" + LegacyWriteLock.KEY + "'";

    /** One endpoint that writes the legacy content, with the row its write has to touch. */
    private enum Write {
        SETTING_PUT("settings", "setting_key = '" + PROBE + "'"),
        SETTING_BULK("settings", "setting_key = '" + PROBE + "'"),
        SETTING_DRAFT("settings", "setting_key = '" + PROBE + ".draft'"),
        SETTING_PUBLISH("settings", "setting_key = '" + PROBE + "'"),
        TRANSLATION_SAVE("translations", "trans_key = '" + PROBE + "' AND lang_code = 'en'"),
        TRANSLATION_DELETE("translations", "trans_key = '" + PROBE + "' AND lang_code = 'en'");

        final String table;
        final String row;

        Write(String table, String row) {
            this.table = table;
            this.row = row;
        }
    }

    /** A connection that holds its transaction open, so the test decides when a row lock or an update lands. */
    private final class Hold implements AutoCloseable {
        private final Connection connection;

        Hold() throws SQLException {
            connection = dataSource.getConnection();
            connection.setAutoCommit(false);
        }

        void execute(String sql) throws SQLException {
            try (Statement statement = connection.createStatement()) {
                statement.execute(sql);
            }
        }

        void commit() throws SQLException {
            connection.commit();
        }

        @Override
        public void close() throws SQLException {
            if (!connection.isClosed()) {
                connection.rollback();
                connection.close();
            }
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private AuthService authService;

    @Autowired
    private DataSource dataSource;

    private final ExecutorService pool = Executors.newCachedThreadPool();
    private String token;

    @BeforeEach
    void fixture() {
        token = "Bearer " + jwtUtil.generateToken(authService.loadUserByUsername("admin"));
        set(LegacyWriteLock.KEY, "false");
        set(PROBE, "before");
        settings.saveDraft(PROBE, "drafted");
        translate(PROBE, "en", "before");
    }

    @AfterEach
    void stopThreads() {
        pool.shutdownNow();
    }

    private MockHttpServletRequestBuilder request(Write write) {
        MockHttpServletRequestBuilder builder = switch (write) {
            case SETTING_PUT -> put("/api/admin/settings/" + PROBE).content("{\"value\":\"late\"}");
            case SETTING_BULK -> put("/api/admin/settings/bulk").content("{\"" + PROBE + "\":{\"value\":\"late\"}}");
            case SETTING_DRAFT -> post("/api/admin/settings/" + PROBE + "/draft").content("{\"value\":\"late\"}");
            case SETTING_PUBLISH -> post("/api/admin/settings/" + PROBE + "/publish").content("{}");
            case TRANSLATION_SAVE -> post("/api/admin/translations")
                    .content("{\"key\":\"" + PROBE + "\",\"langCode\":\"en\",\"value\":\"late\",\"category\":\"CONTENT\"}");
            case TRANSLATION_DELETE -> delete("/api/admin/translations/" + PROBE + "/en");
        };
        return builder.header("Authorization", token).contentType(MediaType.APPLICATION_JSON);
    }

    private Future<Integer> send(MockHttpServletRequestBuilder request) {
        return pool.submit(() -> mockMvc.perform(request).andReturn().getResponse().getStatus());
    }

    private long waiting() {
        return jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() "
                + "AND wait_event_type = 'Lock'", Long.class);
    }

    private void awaitWaiting(long expected, String problem) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (waiting() < expected) {
            assertTrue(System.nanoTime() < deadline, problem);
            Thread.sleep(50);
        }
    }

    private String translation() {
        return jdbc.queryForList("SELECT trans_value FROM translations WHERE trans_key = ? AND lang_code = 'en'", String.class, PROBE)
                .stream().findFirst().orElse(null);
    }

    private void assertUntouched() {
        assertEquals("before", settings.getOrNull(PROBE));
        assertEquals("drafted", settings.getDraft(PROBE));
        assertEquals("before", translation());
    }

    // ── A write already running, then the activation ──────────────────────────

    @ParameterizedTest
    @EnumSource(Write.class)
    void theActivation_waitsForAGuardedWriteThatIsAlreadyRunning_insteadOfOvertakingIt(Write write) throws Exception {
        try (Hold row = new Hold()) {
            row.execute("SELECT 1 FROM " + write.table + " WHERE " + write.row + " FOR UPDATE");

            Future<Integer> inFlight = send(request(write));
            awaitWaiting(1, write + ": the write never reached its row (refused or finished too early)");

            Future<Integer> activation = send(put("/api/admin/settings/" + LegacyWriteLock.KEY)
                    .header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"true\"}"));
            awaitWaiting(2, write + ": the activation does not wait for the write that is already running; "
                    + "that write could land after the final sync");
            assertFalse(inFlight.isDone());
            assertFalse(activation.isDone());

            row.commit();

            assertEquals(200, inFlight.get(30, TimeUnit.SECONDS), "a write that began before the lock is allowed to finish");
            assertEquals(200, activation.get(30, TimeUnit.SECONDS));
        }

        assertEquals("true", settings.getOrNull(LegacyWriteLock.KEY));
        switch (write) {
            case SETTING_PUT, SETTING_BULK -> assertEquals("late", settings.getOrNull(PROBE));
            case SETTING_DRAFT -> assertEquals("late", settings.getDraft(PROBE));
            case SETTING_PUBLISH -> assertEquals("drafted", settings.getOrNull(PROBE));
            case TRANSLATION_SAVE -> assertEquals("late", translation());
            case TRANSLATION_DELETE -> assertNull(translation());
        }

        // from now on the same write is refused
        assertEquals(423, send(request(write)).get(30, TimeUnit.SECONDS));
    }

    // ── Guarded writes do not hold each other up ──────────────────────────────

    @Test
    void aGuardedWriteInFlight_doesNotHoldUpAnotherOne_theyShareTheLockRow() throws Exception {
        try (Hold row = new Hold()) {
            row.execute("SELECT 1 FROM settings WHERE setting_key = '" + PROBE + "' FOR UPDATE");
            Future<Integer> slow = send(request(Write.SETTING_PUT));
            awaitWaiting(1, "the first write never reached its row");

            // another guarded key, another row: nothing but the lock row is shared, and that only for reading
            Future<Integer> other = send(put("/api/admin/settings/content.race.other").header("Authorization", token)
                    .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"free\"}"));
            Integer status;
            try {
                status = other.get(10, TimeUnit.SECONDS);
            } catch (TimeoutException e) {
                throw new AssertionError("a second guarded write queues behind the one already running: "
                        + "the lock row must be held FOR SHARE, not exclusively", e);
            }
            assertEquals(200, status);
            assertFalse(slow.isDone());

            row.commit();
            assertEquals(200, slow.get(30, TimeUnit.SECONDS));
        }
        assertEquals("free", settings.getOrNull("content.race.other"));
    }

    // ── The activation in progress, then a write that already looked ──────────

    @ParameterizedTest
    @EnumSource(Write.class)
    void aWriteThatLookedBeforeTheActivation_isRefusedWith423_whenItMeetsTheActivationInProgress(Write write) throws Exception {
        try (Hold activation = new Hold()) {
            activation.execute(ACTIVATE);   // not committed yet: the write still finds the lock off when it looks

            Future<Integer> late = send(request(write));
            awaitWaiting(1, write + " does not wait at the lock row: a write that looked just before an activation "
                    + "would go through it");
            assertFalse(late.isDone());

            activation.commit();

            assertEquals(423, late.get(30, TimeUnit.SECONDS));
        }

        assertUntouched();
    }
}
