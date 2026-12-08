package de.creativespace.backend.pages;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.audit.AuditLog;
import de.creativespace.backend.audit.AuditLogRepository;
import de.creativespace.backend.auth.AuthService;
import de.creativespace.backend.auth.jwt.JwtUtil;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Real MockMvc -> security filter chain -> controllers -> PageService -> PostgreSQL (Issue #32).
 * Tokens are minted with JwtUtil instead of POSTing /api/auth/login: that endpoint is limited to
 * 5 requests/minute per JVM and the other integration classes already spend it.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PageControllerIntegrationTest extends AbstractIntegrationTest {

    private static final String ADMIN_PAGES = "/api/admin/pages";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private AuthService authService;

    @Autowired
    private AuditLogRepository auditLogRepository;

    // Plain instance, not an @Autowired bean - see AuthControllerIntegrationTest for why.
    private final ObjectMapper objectMapper = new ObjectMapper();

    private String adminToken;
    private String userToken;

    @BeforeAll
    void mintTokens() throws Exception {
        adminToken = jwtUtil.generateToken(authService.loadUserByUsername("admin"));

        // A regular (non-admin) account, created through the real admin API.
        String username = "page-editor-" + System.nanoTime();
        send(admin(post("/api/admin/users"), Map.of("username", username, "email", username + "@example.com",
                "password", "a-long-enough-password-1", "role", "USER")), 200);
        userToken = jwtUtil.generateToken(authService.loadUserByUsername(username));
    }

    @BeforeEach
    void cleanPages() {
        jdbc.update("UPDATE pages SET draft_revision_id = NULL, published_revision_id = NULL, "
                + "active_slug = NULL, active_is_home = FALSE");
        jdbc.update("DELETE FROM page_revisions");
        jdbc.update("DELETE FROM pages");
    }

    // ── Authorization ─────────────────────────────────────────────────────────

    @Test
    void adminEndpoints_rejectAnonymousCallers_andNonAdmins() throws Exception {
        String body = "{\"expectedVersion\":0,\"slug\":\"x\",\"title\":\"X\"}";
        List<Map.Entry<HttpMethod, String>> endpoints = List.of(
                Map.entry(HttpMethod.GET, ADMIN_PAGES), Map.entry(HttpMethod.POST, ADMIN_PAGES),
                Map.entry(HttpMethod.GET, ADMIN_PAGES + "/1"), Map.entry(HttpMethod.GET, ADMIN_PAGES + "/1/revisions"),
                Map.entry(HttpMethod.PUT, ADMIN_PAGES + "/1/draft"), Map.entry(HttpMethod.POST, ADMIN_PAGES + "/1/publish"),
                Map.entry(HttpMethod.POST, ADMIN_PAGES + "/1/unpublish"),
                Map.entry(HttpMethod.POST, ADMIN_PAGES + "/1/discard-draft"),
                Map.entry(HttpMethod.POST, ADMIN_PAGES + "/1/revisions/1/restore"));

        // A fresh builder per call: MockHttpServletRequestBuilder#header appends, so reusing one
        // would leave the first Authorization value in place.
        for (Map.Entry<HttpMethod, String> endpoint : endpoints) {
            String label = endpoint.getKey() + " " + endpoint.getValue();

            mockMvc.perform(build(endpoint).contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isUnauthorized());

            int invalidToken = mockMvc.perform(build(endpoint).header("Authorization", "Bearer not-a-real-jwt")
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andReturn().getResponse().getStatus();
            assertEquals(401, invalidToken, label + " with an invalid token");

            // Authenticated, but not an admin: forbidden rather than unauthenticated.
            int nonAdmin = mockMvc.perform(build(endpoint).header("Authorization", "Bearer " + userToken)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andReturn().getResponse().getStatus();
            assertEquals(403, nonAdmin, label + " as a non-admin");
        }
        assertEquals(0, pageCount(), "a rejected call must not create anything");
    }

    private static MockHttpServletRequestBuilder build(Map.Entry<HttpMethod, String> endpoint) {
        return request(endpoint.getKey(), endpoint.getValue());
    }

    @Test
    void publicEndpoint_needsNoToken_butAnAdminOnlyOperationOnItsPathDoesNot() throws Exception {
        // Only GET is public; any other method on /api/pages/** stays behind authentication.
        mockMvc.perform(post("/api/pages/anything")).andExpect(status().isUnauthorized());
    }

    // ── Draft / publish over HTTP ─────────────────────────────────────────────

    @Test
    void create_returns201_withTheDraftState() throws Exception {
        JsonNode created = send(admin(post(ADMIN_PAGES), pageBody("about", "About", false, "[]")), 201);

        assertTrue(created.path("success").asBoolean());
        JsonNode page = created.path("data");
        assertEquals("DRAFT", page.path("state").asText());
        assertEquals("about", page.path("draft").path("slug").asText());
        assertTrue(page.path("published").isNull());
        assertTrue(page.path("publishedAt").isNull());
    }

    @Test
    void publicPage_servesOnlyThePublishedRevision_andNeverLeaksADraft() throws Exception {
        JsonNode page = create("about", "About us", "[\"live\"]");

        // Draft only: indistinguishable from a page that does not exist.
        String draftOnly = send(get("/api/pages/about"), 404).toString();
        assertFalse(draftOnly.contains("About us"), "a 404 must not leak the draft: " + draftOnly);

        JsonNode published = adminPost(page, "publish", 200).path("data");
        JsonNode visible = send(get("/api/pages/about"), 200).path("data");
        assertEquals("About us", visible.path("title").asText());
        assertEquals("[\"live\"]", visible.path("content").asText());
        assertEquals("about", visible.path("slug").asText());

        JsonNode withDraft = send(admin(put(ADMIN_PAGES + "/" + id(published) + "/draft"),
                draftBody(published, "about", "Secret draft", "[\"secret\"]")), 200).path("data");
        assertEquals("PUBLISHED_WITH_DRAFT", withDraft.path("state").asText());
        JsonNode stillLive = send(get("/api/pages/about"), 200);
        assertEquals("About us", stillLive.path("data").path("title").asText());
        assertFalse(stillLive.toString().contains("secret"), "the public view must not contain draft content");

        adminPost(withDraft, "unpublish", 200);
        send(get("/api/pages/about"), 404);
    }

    @Test
    void publishUnpublishChangeSlugRepublish_movesThePublicUrl() throws Exception {
        JsonNode created = create("old-slug", "Page", "[]");
        JsonNode published = adminPost(created, "publish", 200).path("data");
        send(get("/api/pages/old-slug"), 200);

        JsonNode unpublished = adminPost(published, "unpublish", 200).path("data");
        assertEquals("UNPUBLISHED", unpublished.path("state").asText());
        send(get("/api/pages/old-slug"), 404);

        JsonNode renamed = send(admin(put(ADMIN_PAGES + "/" + id(unpublished) + "/draft"),
                draftBody(unpublished, "new-slug", "Page", "[]")), 200).path("data");
        assertEquals("DRAFT", renamed.path("state").asText());
        send(get("/api/pages/new-slug"), 404);

        JsonNode republished = adminPost(renamed, "publish", 200).path("data");
        assertEquals("new-slug", republished.path("activeSlug").asText());
        send(get("/api/pages/new-slug"), 200);
        send(get("/api/pages/old-slug"), 404);
    }

    @Test
    void sameSlugRepublish_succeeds() throws Exception {
        JsonNode published = adminPost(create("about", "v1", "[]"), "publish", 200).path("data");
        JsonNode withDraft = send(admin(put(ADMIN_PAGES + "/" + id(published) + "/draft"),
                draftBody(published, "about", "v2", "[]")), 200).path("data");

        JsonNode republished = adminPost(withDraft, "publish", 200).path("data");

        assertEquals("PUBLISHED", republished.path("state").asText());
        assertEquals("v2", send(get("/api/pages/about"), 200).path("data").path("title").asText());
    }

    // ── Conflicts ─────────────────────────────────────────────────────────────

    @Test
    void staleSave_returns409_carryingTheCurrentState() throws Exception {
        JsonNode created = create("about", "First", "[]");
        JsonNode second = send(admin(put(ADMIN_PAGES + "/" + id(created) + "/draft"),
                draftBody(created, "about", "Second", "[]")), 200).path("data");

        JsonNode conflict = send(admin(put(ADMIN_PAGES + "/" + id(created) + "/draft"),
                draftBody(created, "about", "Stale", "[]")), 409);

        assertFalse(conflict.path("success").asBoolean());
        assertEquals(second.path("version").asLong(), conflict.path("data").path("version").asLong());
        assertEquals("Second", conflict.path("data").path("draft").path("title").asText());
        assertEquals("Second", send(admin(get(ADMIN_PAGES + "/" + id(created))), 200)
                .path("data").path("draft").path("title").asText());
    }

    @Test
    void everyMutation_withAStaleVersion_returns409() throws Exception {
        JsonNode published = adminPost(create("about", "About", "[]"), "publish", 200).path("data");
        Map<String, Object> stale = Map.of("expectedVersion", published.path("version").asLong() - 1);
        String base = ADMIN_PAGES + "/" + id(published);

        send(admin(post(base + "/publish"), stale), 409);
        send(admin(post(base + "/unpublish"), stale), 409);
        send(admin(post(base + "/discard-draft"), stale), 409);
        send(admin(post(base + "/revisions/" + published.path("publishedRevisionId").asLong() + "/restore"), stale), 409);
        assertEquals("PUBLISHED", send(admin(get(base)), 200).path("data").path("state").asText());
    }

    @Test
    void publish_slugOfAnotherPublishedPage_returns409() throws Exception {
        adminPost(create("contact", "Contact", "[]"), "publish", 200);
        JsonNode other = create("contact", "Other contact", "[]");

        JsonNode conflict = adminPost(other, "publish", 409);

        assertEquals("DRAFT", conflict.path("data").path("state").asText());
        send(get("/api/pages/contact"), 200);
        assertEquals("Contact", send(get("/api/pages/contact"), 200).path("data").path("title").asText());
    }

    @Test
    void publish_secondHomePage_returns409() throws Exception {
        adminPost(createHome("start"), "publish", 200);
        JsonNode second = createHome("welcome");

        adminPost(second, "publish", 409);
    }

    @Test
    void concurrentPublishOfTheSameSlug_returnsOne200AndOne409() throws Exception {
        JsonNode a = create("race", "A", "[]");
        JsonNode b = create("race", "B", "[]");

        List<MvcResult> results = runConcurrently(() -> publish(a), () -> publish(b));

        List<Integer> statuses = results.stream().map(r -> r.getResponse().getStatus()).sorted().toList();
        assertEquals(List.of(200, 409), statuses, "statuses: " + statuses);
        send(get("/api/pages/race"), 200);

        // Whichever way the race was lost (early check or unique index), the 409 names the committed state.
        JsonNode loserBody = objectMapper.readTree(results.stream()
                .filter(r -> r.getResponse().getStatus() == 409).findFirst().orElseThrow().getResponse().getContentAsString());
        assertEquals("DRAFT", loserBody.path("data").path("state").asText(), "409 body: " + loserBody);
    }

    @Test
    void concurrentPublishOfTheSamePage_returnsOne200AndOne409WithTheCommittedState() throws Exception {
        JsonNode page = create("same", "Same", "[]");

        List<MvcResult> results = runConcurrently(() -> publish(page), () -> publish(page));

        List<Integer> statuses = results.stream().map(r -> r.getResponse().getStatus()).sorted().toList();
        assertEquals(List.of(200, 409), statuses, "statuses: " + statuses);
        JsonNode loserBody = objectMapper.readTree(results.stream()
                .filter(r -> r.getResponse().getStatus() == 409).findFirst().orElseThrow().getResponse().getContentAsString());
        assertEquals("PUBLISHED", loserBody.path("data").path("state").asText(), "409 body: " + loserBody);
    }

    // ── Validation and unknown ids ────────────────────────────────────────────

    @Test
    void invalidRequests_return400() throws Exception {
        send(admin(post(ADMIN_PAGES), pageBody("Not A Slug", "T", false, "[]")), 400);
        send(admin(post(ADMIN_PAGES), pageBody("ok", "  ", false, "[]")), 400);
        send(admin(post(ADMIN_PAGES), pageBody("ok", "T", false, "{broken")), 400);
        send(admin(post(ADMIN_PAGES), Map.of("title", "no slug")), 400);

        JsonNode page = create("about", "About", "[]");
        String base = ADMIN_PAGES + "/" + id(page);
        send(admin(put(base + "/draft"), Map.of("slug", "about", "title", "T")), 400); // no expectedVersion
        send(admin(post(base + "/publish"), Map.of()), 400);
        send(admin(put(base + "/draft"), draftBody(page, "bad slug", "T", "[]")), 400);

        // Not JSON at all: still a clean 4xx in the ApiResponse shape, never a 500.
        int notJson = mockMvc.perform(post(ADMIN_PAGES).header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content("not json"))
                .andReturn().getResponse().getStatus();
        assertEquals(400, notJson);
        assertEquals(1, pageCount(), "only the one valid page may exist");
    }

    @Test
    void unknownPage_returns404() throws Exception {
        send(admin(get(ADMIN_PAGES + "/999999")), 404);
        send(admin(get(ADMIN_PAGES + "/999999/revisions")), 404);
        send(admin(post(ADMIN_PAGES + "/999999/publish"), Map.of("expectedVersion", 0)), 404);
        send(get("/api/pages/no-such-page"), 404);
    }

    @Test
    void restore_aRevisionOfAnotherPage_returns404() throws Exception {
        JsonNode a = create("a-page", "A", "[]");
        JsonNode b = create("b-page", "B", "[]");

        send(admin(post(ADMIN_PAGES + "/" + id(a) + "/revisions/" + b.path("draftRevisionId").asLong() + "/restore"),
                Map.of("expectedVersion", a.path("version").asLong())), 404);

        assertEquals(a.path("version").asLong(),
                send(admin(get(ADMIN_PAGES + "/" + id(a))), 200).path("data").path("version").asLong());
    }

    // ── Discard, restore, lists ───────────────────────────────────────────────

    @Test
    void discardAndRestore_workOverHttp() throws Exception {
        JsonNode published = adminPost(create("about", "v1", "[\"one\"]"), "publish", 200).path("data");
        JsonNode withDraft = send(admin(put(ADMIN_PAGES + "/" + id(published) + "/draft"),
                draftBody(published, "about", "v2", "[\"two\"]")), 200).path("data");

        JsonNode discarded = adminPost(withDraft, "discard-draft", 200).path("data");
        assertEquals("PUBLISHED", discarded.path("state").asText());

        JsonNode restored = send(admin(post(ADMIN_PAGES + "/" + id(discarded) + "/revisions/"
                        + discarded.path("publishedRevisionId").asLong() + "/restore"),
                Map.of("expectedVersion", discarded.path("version").asLong())), 200).path("data");
        assertEquals("PUBLISHED_WITH_DRAFT", restored.path("state").asText());
        assertNotEquals(restored.path("publishedRevisionId").asLong(), restored.path("draftRevisionId").asLong());
        assertEquals("v1", restored.path("draft").path("title").asText());

        JsonNode revisions = send(admin(get(ADMIN_PAGES + "/" + id(restored) + "/revisions")), 200).path("data");
        assertEquals(2, revisions.size());
        assertEquals(restored.path("draftRevisionId").asLong(), revisions.get(0).path("id").asLong(), "newest first");
    }

    @Test
    void list_returnsEveryPageWithItsState() throws Exception {
        create("l-draft", "Draft only", "[]");
        adminPost(create("l-pub", "Published", "[]"), "publish", 200);

        JsonNode list = send(admin(get(ADMIN_PAGES)), 200).path("data");

        assertEquals(2, list.size());
        assertEquals("DRAFT", list.get(0).path("state").asText());
        assertEquals("PUBLISHED", list.get(1).path("state").asText());
        assertEquals("l-pub", list.get(1).path("activeSlug").asText());
    }

    // ── Audit ─────────────────────────────────────────────────────────────────

    @Test
    void adminOperations_areAuditedWithTheActingUser() throws Exception {
        JsonNode created = create("audited", "Audited", "[]");
        JsonNode published = adminPost(created, "publish", 200).path("data");
        adminPost(published, "unpublish", 200);

        List<AuditLog> entries = auditLogRepository.findTop200ByOrderByCreatedAtDesc().stream()
                .filter(a -> "PAGE".equals(a.getEntityType()) && String.valueOf(id(created)).equals(a.getEntityId()))
                .toList();

        assertEquals(List.of("PAGE_CREATE", "PAGE_PUBLISH", "PAGE_UNPUBLISH"),
                entries.stream().map(AuditLog::getAction).sorted().toList());
        assertTrue(entries.stream().allMatch(a -> "admin".equals(a.getPerformedBy())),
                "entries must name the acting admin");
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private JsonNode send(MockHttpServletRequestBuilder request, int expectedStatus) throws Exception {
        String body = mockMvc.perform(request).andExpect(status().is(expectedStatus))
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    private MockHttpServletRequestBuilder admin(MockHttpServletRequestBuilder request) {
        return request.header("Authorization", "Bearer " + adminToken);
    }

    private MockHttpServletRequestBuilder admin(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return admin(request).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
    }

    private Map<String, Object> pageBody(String slug, String title, boolean home, String content) {
        return Map.of("slug", slug, "title", title, "home", home, "content", content);
    }

    /** A draft-save body carrying the version of {@code page}. */
    private Map<String, Object> draftBody(JsonNode page, String slug, String title, String content) {
        return Map.of("expectedVersion", page.path("version").asLong(), "slug", slug, "title", title,
                "home", false, "content", content);
    }

    /** Creates a page and returns its {@code data} node. */
    private JsonNode create(String slug, String title, String content) throws Exception {
        return send(admin(post(ADMIN_PAGES), pageBody(slug, title, false, content)), 201).path("data");
    }

    private JsonNode createHome(String slug) throws Exception {
        return send(admin(post(ADMIN_PAGES), pageBody(slug, "Home " + slug, true, "[]")), 201).path("data");
    }

    /** POSTs {@code /{id}/{action}} with the page's current version; returns the whole response. */
    private JsonNode adminPost(JsonNode page, String action, int expectedStatus) throws Exception {
        return send(admin(post(ADMIN_PAGES + "/" + id(page) + "/" + action),
                Map.of("expectedVersion", page.path("version").asLong())), expectedStatus);
    }

    private MvcResult publish(JsonNode page) throws Exception {
        return mockMvc.perform(admin(post(ADMIN_PAGES + "/" + id(page) + "/publish"),
                        Map.of("expectedVersion", page.path("version").asLong())))
                .andReturn();
    }

    private static long id(JsonNode page) {
        return page.path("id").asLong();
    }

    private int pageCount() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM pages", Integer.class);
    }

    /** Releases both tasks at the same instant so their transactions genuinely overlap. */
    private static List<MvcResult> runConcurrently(Callable<MvcResult> first, Callable<MvcResult> second) throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<MvcResult> a = executor.submit(() -> {
                ready.countDown();
                go.await();
                return first.call();
            });
            Future<MvcResult> b = executor.submit(() -> {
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
}
