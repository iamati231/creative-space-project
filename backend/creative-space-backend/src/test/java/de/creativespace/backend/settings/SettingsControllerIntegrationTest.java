package de.creativespace.backend.settings;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.audit.AuditLog;
import de.creativespace.backend.audit.AuditLogRepository;
import de.creativespace.backend.auth.dto.LoginRequest;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * PUT /api/admin/settings/bulk: all-or-nothing multi-key save backing the theme preset picker
 * (Issue #20). Real MockMvc -> SettingsController -> SettingsService -> Postgres, not mocks, so
 * a version conflict actually has to roll back the real transaction for these tests to pass.
 */
// PER_CLASS + a single @BeforeAll login: /api/auth/login is rate-limited to 5/minute per IP
// (see RateLimitFilter) and that bucket is shared by every test in this JVM, so logging in once
// per test method here would starve it.
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SettingsControllerIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private SettingsService settingsService;

    @Autowired
    private AuditLogRepository auditLogRepository;

    // Plain instance, not an @Autowired bean - see AuthControllerIntegrationTest for why.
    private final ObjectMapper objectMapper = new ObjectMapper();

    private String adminToken;

    @BeforeAll
    void loginOnceAsAdmin() throws Exception {
        adminToken = loginAsAdmin();
    }

    @Test
    void updateBulk_withValidKeys_persistsAllAndReturnsThem() throws Exception {
        String keyA = uniqueKey("a");
        String keyB = uniqueKey("b");
        String token = adminToken;
        String body = objectMapper.writeValueAsString(Map.of(
                keyA, Map.of("value", "value-a"),
                keyB, Map.of("value", "value-b")));

        mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk());

        assertEquals("value-a", settingsService.getOrNull(keyA));
        assertEquals("value-b", settingsService.getOrNull(keyB));
    }

    @Test
    void updateBulk_withStaleExpectedVersion_rollsBackEveryKey_andReturns409() throws Exception {
        String keyA = uniqueKey("stale-a");
        String keyB = uniqueKey("stale-b");
        String token = adminToken;
        long staleVersion = settingsService.set(keyA, "v1").getVersion();
        settingsService.set(keyA, "v2"); // moves keyA's real version past staleVersion

        String body = objectMapper.writeValueAsString(Map.of(
                keyA, Map.of("value", "v3", "expectedVersion", staleVersion),
                keyB, Map.of("value", "should-not-be-persisted")));

        mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict());

        assertEquals("v2", settingsService.getOrNull(keyA), "conflicting key must keep its pre-conflict value");
        assertEquals(null, settingsService.getOrNull(keyB), "the whole transaction must roll back, including the non-conflicting key");
    }

    @Test
    void updateBulk_withEmptyMap_returns400() throws Exception {
        String token = adminToken;

        mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updateBulk_withBlankKey_returns400() throws Exception {
        String token = adminToken;
        String body = objectMapper.writeValueAsString(Map.of(" ", Map.of("value", "x")));

        mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updateBulk_withInvalidHexColorValue_returns400() throws Exception {
        String token = adminToken;
        String body = objectMapper.writeValueAsString(Map.of(
                uniqueKey("primaryColor"), Map.of("value", "not-a-hex-color")));

        mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updateBulk_withManyKeys_truncatesAuditEntityId_andStillLogsIt() throws Exception {
        String token = adminToken;
        Map<String, Object> body = new java.util.HashMap<>();
        for (int i = 0; i < 12; i++) {
            body.put(uniqueKey("manykeys" + i), Map.of("value", "v" + i));
        }

        mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk());

        AuditLog entry = auditLogRepository.findTop200ByOrderByCreatedAtDesc().stream()
                .filter(a -> "SETTING_BULK_UPDATE".equals(a.getAction()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected a SETTING_BULK_UPDATE audit entry"));
        assertTrue(entry.getEntityId().length() <= 255,
                "entity_id must fit its VARCHAR(255) column, was " + entry.getEntityId().length());
    }

    @Test
    void update_singleKey_withInvalidHexColorValue_returns400() throws Exception {
        String token = adminToken;
        String key = uniqueKey("primaryColor");
        String body = objectMapper.writeValueAsString(Map.of("value", "not-a-hex-color"));

        mockMvc.perform(put("/api/admin/settings/" + key)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updateBulk_withoutOrWithInvalidToken_isRejected() throws Exception {
        String body = objectMapper.writeValueAsString(Map.of(uniqueKey("noauth"), Map.of("value", "x")));

        int withoutToken = mockMvc.perform(put("/api/admin/settings/bulk")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn().getResponse().getStatus();
        assertTrue(withoutToken == 401 || withoutToken == 403, "missing token must be rejected, got " + withoutToken);

        int invalidToken = mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer not-a-real-jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn().getResponse().getStatus();
        assertTrue(invalidToken == 401 || invalidToken == 403, "invalid token must be rejected, got " + invalidToken);
    }

    @Test
    void updateBulk_concurrentWritesOnSameKey_exactlyOneSucceeds() throws Exception {
        String key = uniqueKey("concurrent");
        String token = adminToken;
        long startVersion = settingsService.set(key, "initial").getVersion();

        CountDownLatch started = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> threadA = () -> putBulkValue(key, "thread-a", startVersion, token, started, go);
            Callable<Integer> threadB = () -> putBulkValue(key, "thread-b", startVersion, token, started, go);
            Future<Integer> resultA = executor.submit(threadA);
            Future<Integer> resultB = executor.submit(threadB);

            assertTrue(started.await(5, TimeUnit.SECONDS), "both threads must reach the starting line");
            go.countDown();

            List<Integer> statuses = List.of(resultA.get(10, TimeUnit.SECONDS), resultB.get(10, TimeUnit.SECONDS));
            assertEquals(1, statuses.stream().filter(s -> s == 200).count(), "exactly one concurrent write must succeed: " + statuses);
            assertEquals(1, statuses.stream().filter(s -> s == 409).count(), "the other must be rejected as a version conflict: " + statuses);
        } finally {
            executor.shutdownNow();
        }
    }

    private int putBulkValue(String key, String value, long expectedVersion, String token,
                              CountDownLatch started, CountDownLatch go) throws Exception {
        started.countDown();
        go.await();
        String body = objectMapper.writeValueAsString(Map.of(key, Map.of("value", value, "expectedVersion", expectedVersion)));
        return mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn().getResponse().getStatus();
    }

    // nanoTime sits BEFORE the label, not after, so a label like "primaryColor" keeps the exact
    // suffix the controller's hex-color validation keys off of (see validateBulkValue).
    private String uniqueKey(String label) {
        return "test.bulk." + System.nanoTime() + "." + label;
    }

    private String loginAsAdmin() throws Exception {
        String requestBody = objectMapper.writeValueAsString(new LoginRequest("admin", TEST_ADMIN_PASSWORD));
        String responseBody = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode json = objectMapper.readTree(responseBody);
        return json.path("data").path("token").asText();
    }
}
