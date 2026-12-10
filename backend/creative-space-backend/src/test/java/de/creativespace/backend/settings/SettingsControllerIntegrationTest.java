package de.creativespace.backend.settings;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.audit.AuditLog;
import de.creativespace.backend.audit.AuditLogRepository;
import de.creativespace.backend.auth.dto.LoginRequest;
import de.creativespace.backend.translations.TranslationService;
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

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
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

    @Autowired
    private AppSettingRepository settingRepository;

    @Autowired
    private TranslationService translationService;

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

    // ── URL safety (#XSS): a javascript: link must not be stored, and what is stored already is reported ──

    private static final String UNSAFE_BUTTONS =
            "{\"primary\":{\"label\":\"A\",\"href\":\"javascript:alert(1)\"},\"secondary\":{\"label\":\"B\",\"href\":\"#portfolio\"}}";
    private static final String SAFE_BUTTONS =
            "{\"primary\":{\"label\":\"A\",\"href\":\"https://example.org/start\"},\"secondary\":{\"label\":\"B\",\"href\":\"mailto:hallo@example.org\"}}";

    private org.springframework.test.web.servlet.ResultActions putValue(String key, String value) throws Exception {
        return mockMvc.perform(put("/api/admin/settings/" + key)
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("value", value))));
    }

    @Test
    void update_refusesAValueWithAnUnsafeLink_namingWhere_andStoresNothing() throws Exception {
        String key = uniqueKey("buttons");

        putValue(key, UNSAFE_BUTTONS)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("bei /primary/href")))
                .andExpect(jsonPath("$.message").value(containsString("'javascript:'")));

        assertNull(settingsService.getOrNull(key), "nothing is stored");
    }

    @Test
    void update_refusesAnUnsafeImageUrl_ofAPlainUrlSetting_andStoresNothing() throws Exception {
        String key = uniqueKey("logoUrl");

        putValue(key, "data:text/html,<script>alert(1)</script>").andExpect(status().isBadRequest());
        putValue(key, "java\tscript:alert(1)").andExpect(status().isBadRequest());

        assertNull(settingsService.getOrNull(key));
    }

    @Test
    void update_storesLinksAndImagesThatAreAllowed_andAnEmptyValueClearsTheField() throws Exception {
        String buttons = uniqueKey("buttons");
        String logo = uniqueKey("logoUrl");

        putValue(buttons, SAFE_BUTTONS).andExpect(status().isOk());
        putValue(logo, "/api/public/assets/logo.png").andExpect(status().isOk());
        assertEquals(SAFE_BUTTONS, settingsService.getOrNull(buttons));
        assertEquals("/api/public/assets/logo.png", settingsService.getOrNull(logo));

        putValue(logo, "").andExpect(status().isOk());
        assertEquals("", settingsService.getOrNull(logo));
    }

    @Test
    void update_refusesAnUnsafeOrMalformedAddress_ofTheSiteAndTheCanonicalLink_andStoresNothing() throws Exception {
        for (String label : List.of("url", "canonicalUrl")) { // the last part of site.url and seo.canonicalUrl
            String key = uniqueKey(label);

            putValue(key, "javascript:alert(1)").andExpect(status().isBadRequest());
            putValue(key, "https://[::1").andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message").value(containsString("Host")));
            putValue(key, "https://example.org:99999/").andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message").value(containsString("Port")));
            putValue(key, "https://example.org/\n").andExpect(status().isBadRequest()); // a control character, not a space to trim

            assertNull(settingsService.getOrNull(key), label);
        }
    }

    @Test
    void update_checksANestedGenericUrlByWhatItBelongsTo_aLogoIsAnImage_aButtonIsALink() throws Exception {
        String header = uniqueKey("header");
        String buttons = uniqueKey("buttons");

        putValue(header, "{\"logo\":{\"url\":\"mailto:hallo@example.org\",\"alt\":\"Logo\"}}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("bei /logo/url")));
        assertNull(settingsService.getOrNull(header));

        putValue(buttons, "{\"primary\":{\"label\":\"A\",\"url\":\"mailto:hallo@example.org\"}}").andExpect(status().isOk());
        assertEquals("{\"primary\":{\"label\":\"A\",\"url\":\"mailto:hallo@example.org\"}}", settingsService.getOrNull(buttons));
    }

    @Test
    void update_storesTheKindsOfAddressTheSeedAndOldContentUse() throws Exception {
        String site = uniqueKey("url");
        String canonical = uniqueKey("canonicalUrl");
        String slides = uniqueKey("slides");
        String untrimmed = uniqueKey("href");

        putValue(site, "http://localhost").andExpect(status().isOk()); // the value of the seed: http stays allowed
        putValue(canonical, "https://www.example.org:8443/de/").andExpect(status().isOk());
        putValue(slides, "[{\"bg\":\"https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80\"}]")
                .andExpect(status().isOk());
        putValue(untrimmed, "  /kontakt  ").andExpect(status().isOk()); // normal spaces around a value are fine

        assertEquals("http://localhost", settingsService.getOrNull(site));
        assertEquals("https://www.example.org:8443/de/", settingsService.getOrNull(canonical));
    }

    @Test
    void updateBulk_refusesAnUnsafeUrl_andStoresNoneOfTheKeys() throws Exception {
        String fine = uniqueKey("fine");
        String buttons = uniqueKey("buttons");
        String body = objectMapper.writeValueAsString(Map.of(
                fine, Map.of("value", "ein Wert"),
                buttons, Map.of("value", UNSAFE_BUTTONS)));

        mockMvc.perform(put("/api/admin/settings/bulk")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString(buttons)));

        assertNull(settingsService.getOrNull(fine));
        assertNull(settingsService.getOrNull(buttons));
    }

    @Test
    void draft_save_refusesAnUnsafeLink() throws Exception {
        String key = uniqueKey("buttons");

        mockMvc.perform(post("/api/admin/settings/" + key + "/draft")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("value", UNSAFE_BUTTONS))))
                .andExpect(status().isBadRequest());

        assertNull(settingsService.getDraft(key));
    }

    @Test
    void draft_publish_refusesADraftThatWasSavedBeforeTheCheck_andKeepsTheLiveValue() throws Exception {
        String key = uniqueKey("buttons");
        settingsService.set(key, SAFE_BUTTONS);
        settingsService.saveDraft(key, UNSAFE_BUTTONS); // the service does not check: this is a draft from before

        mockMvc.perform(post("/api/admin/settings/" + key + "/publish").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("bei /primary/href")));

        assertEquals(SAFE_BUTTONS, settingsService.getOrNull(key), "the live value is untouched");
    }

    @Test
    void translation_refusesAnUnsafeLink_aLeafAndAWholeValue_andStoresNothing() throws Exception {
        String leaf = "test.url." + System.nanoTime() + ".href";
        String whole = "test.url." + System.nanoTime() + ".buttons";

        for (String[] row : new String[][] {{leaf, "javascript:alert(1)"}, {whole, UNSAFE_BUTTONS}}) {
            mockMvc.perform(post("/api/admin/translations")
                            .header("Authorization", "Bearer " + adminToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(
                                    Map.of("key", row[0], "langCode", "en", "value", row[1], "category", "TEST"))))
                    .andExpect(status().isBadRequest());
            assertTrue(translationService.getTranslation(row[0], "en").isEmpty(), "nothing is stored for " + row[0]);
        }
    }

    @Test
    void translation_storesALinkThatIsAllowed() throws Exception {
        String leaf = "test.url." + System.nanoTime() + ".href";
        try {
            mockMvc.perform(post("/api/admin/translations")
                            .header("Authorization", "Bearer " + adminToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(
                                    Map.of("key", leaf, "langCode", "en", "value", "https://example.org/en", "category", "TEST"))))
                    .andExpect(status().isOk());
            assertEquals("https://example.org/en", translationService.getTranslation(leaf, "en").orElseThrow().getValue());
        } finally {
            translationService.deleteTranslation(leaf, "en");
        }
    }

    @Test
    void urlAudit_reportsStoredValuesTheSiteWouldNotRender_andChangesNothing() throws Exception {
        String setting = uniqueKey("report");
        String draftOf = uniqueKey("reportDraft");
        String translation = "test.url." + System.nanoTime() + ".href";
        // Written the way old data got there: past the controller, straight through the services.
        settingsService.set(setting, UNSAFE_BUTTONS);
        settingsService.saveDraft(draftOf, UNSAFE_BUTTONS);
        translationService.createOrUpdateTranslation(translation, "en", "javascript:alert(1)", "TEST");
        try {
            JsonNode findings = objectMapper.readTree(mockMvc.perform(get("/api/admin/settings/url-audit")
                            .header("Authorization", "Bearer " + adminToken))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString()).path("data");

            assertNotNull(find(findings, "SETTING", setting, null), "the setting is reported");
            assertEquals("/primary/href", find(findings, "SETTING", setting, null).path("pointer").asText());
            assertEquals("LINK", find(findings, "SETTING", setting, null).path("context").asText());
            assertEquals("javascript:alert(1)", find(findings, "SETTING", setting, null).path("value").asText());
            assertNotNull(find(findings, "SETTING", draftOf + ".draft", null), "so is a draft");
            JsonNode t = find(findings, "TRANSLATION", translation, "en");
            assertNotNull(t, "and a translation, with its language");
            assertEquals("", t.path("pointer").asText());

            assertEquals(UNSAFE_BUTTONS, settingsService.getOrNull(setting), "reporting deletes and rewrites nothing");
            assertEquals(UNSAFE_BUTTONS, settingsService.getDraft(draftOf));
            assertEquals("javascript:alert(1)", translationService.getTranslation(translation, "en").orElseThrow().getValue());
        } finally {
            settingRepository.deleteById(setting);
            settingRepository.deleteById(draftOf + ".draft");
            translationService.deleteTranslation(translation, "en");
        }
    }

    @Test
    void urlAudit_findsNothingInTheSeededContent_andNeedsTheAdminRole() throws Exception {
        JsonNode findings = objectMapper.readTree(mockMvc.perform(get("/api/admin/settings/url-audit")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).path("data");
        for (JsonNode finding : findings) {
            assertTrue(finding.path("key").asText().startsWith("test."), "a seeded value the site would refuse: " + finding);
        }

        int withoutToken = mockMvc.perform(get("/api/admin/settings/url-audit")).andReturn().getResponse().getStatus();
        assertTrue(withoutToken == 401 || withoutToken == 403, "missing token must be rejected, got " + withoutToken);
    }

    private static JsonNode find(JsonNode findings, String source, String key, String langCode) {
        for (JsonNode finding : findings) {
            if (source.equals(finding.path("source").asText()) && key.equals(finding.path("key").asText())
                    && (langCode == null || langCode.equals(finding.path("langCode").asText()))) {
                return finding;
            }
        }
        return null;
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
