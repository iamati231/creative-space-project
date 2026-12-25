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

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static de.creativespace.backend.pages.PageTestConcurrency.runConcurrently;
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
        String live = PageTestJson.sections("live").toString();
        JsonNode page = create("about", "About us", live);

        // Draft only: indistinguishable from a page that does not exist.
        String draftOnly = send(get("/api/pages/about"), 404).toString();
        assertFalse(draftOnly.contains("About us"), "a 404 must not leak the draft: " + draftOnly);

        JsonNode published = adminPost(page, "publish", 200).path("data");
        JsonNode visible = send(get("/api/pages/about"), 200).path("data");
        assertEquals("About us", visible.path("title").asText());
        assertEquals(objectMapper.readTree(live), visible.path("content"));
        assertEquals("about", visible.path("slug").asText());

        JsonNode withDraft = send(admin(put(ADMIN_PAGES + "/" + id(published) + "/draft"),
                draftBody(published, "about", "Secret draft", PageTestJson.sections("secret").toString())), 200).path("data");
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

    // ── JSONB documents over HTTP ─────────────────────────────────────────────

    private static final String SECTIONS = "[{\"id\":\"hero\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"hero\","
            + "\"content\":{\"title\":\"Grüße aus İstanbul – şğ\",\"n\":[1,2,3],\"nested\":{\"a\":{\"b\":[true,false,null]}}}},"
            + "{\"id\":\"cta\",\"type\":\"custom\",\"variant\":\"cards\",\"visible\":false,\"anchor\":\"cta\",\"content\":{}}]";
    private static final String TRANSLATIONS = "{\"de\":{\"k\":\"Größe\"},\"en\":{\"k\":\"Size\"},\"tr\":{\"k\":\"Boyut – ışık\"}}";

    private String documentsBody(String sections, String translations) {
        return "{\"slug\":\"about\",\"title\":\"About\",\"content\":" + sections
                + ",\"translationsSnapshot\":" + translations + "}";
    }

    @Test
    void documents_areNestedJsonInRequestsAndResponses_notJsonInsideAString() throws Exception {
        JsonNode created = sendRaw(post(ADMIN_PAGES), documentsBody(SECTIONS, TRANSLATIONS), 201).path("data");

        JsonNode draft = created.path("draft");
        assertTrue(draft.path("content").isArray(), "content is an array in the response, not a string");
        assertTrue(draft.path("translationsSnapshot").isObject());
        assertEquals(objectMapper.readTree(SECTIONS), draft.path("content"));
        assertEquals(objectMapper.readTree(TRANSLATIONS), draft.path("translationsSnapshot"));

        adminPost(created, "publish", 200);
        JsonNode visible = send(get("/api/pages/about"), 200).path("data");
        assertTrue(visible.path("content").isArray());
        assertTrue(visible.path("translations").isObject());
        assertEquals(objectMapper.readTree(SECTIONS), visible.path("content"));
        assertEquals(objectMapper.readTree(TRANSLATIONS), visible.path("translations"));
    }

    @Test
    void saveRestoreAndUnpublish_overHttp_keepTheDocumentsOfEveryRevision() throws Exception {
        String v2Sections = PageTestJson.sections("v2").toString();
        String v2Translations = "{\"de\":{\"k\":\"zwei\"}}";
        JsonNode v1 = adminPost(sendRaw(post(ADMIN_PAGES), documentsBody(SECTIONS, TRANSLATIONS), 201).path("data"),
                "publish", 200).path("data");
        long v1Revision = v1.path("publishedRevisionId").asLong();

        JsonNode d2 = sendRaw(put(ADMIN_PAGES + "/" + id(v1) + "/draft"),
                "{\"expectedVersion\":" + v1.path("version").asLong() + ",\"slug\":\"about\",\"title\":\"v2\",\"content\":"
                        + v2Sections + ",\"translationsSnapshot\":" + v2Translations + "}", 200).path("data");
        JsonNode v2 = adminPost(d2, "publish", 200).path("data");

        JsonNode restored = send(admin(post(ADMIN_PAGES + "/" + id(v2) + "/revisions/" + v1Revision + "/restore"),
                Map.of("expectedVersion", v2.path("version").asLong())), 200).path("data");

        assertEquals(objectMapper.readTree(SECTIONS), restored.path("draft").path("content"));
        assertEquals(objectMapper.readTree(TRANSLATIONS), restored.path("draft").path("translationsSnapshot"));
        assertEquals(objectMapper.readTree(v2Sections), restored.path("published").path("content"));
        assertEquals(objectMapper.readTree(v2Translations), restored.path("published").path("translationsSnapshot"));
        assertEquals(objectMapper.readTree(v2Sections), send(get("/api/pages/about"), 200).path("data").path("content"),
                "the public page shows the published revision, not the restored draft");

        JsonNode unpublished = adminPost(restored, "unpublish", 200).path("data");
        send(get("/api/pages/about"), 404);
        JsonNode history = send(admin(get(ADMIN_PAGES + "/" + id(unpublished) + "/revisions")), 200).path("data");
        assertEquals(3, history.size());
        assertEquals(objectMapper.readTree(SECTIONS), history.get(0).path("content")); // the restored copy
        assertEquals(objectMapper.readTree(v2Sections), history.get(1).path("content"));
        assertEquals(objectMapper.readTree(SECTIONS), history.get(2).path("content")); // v1 as it was published
        assertEquals(objectMapper.readTree(TRANSLATIONS), history.get(2).path("translationsSnapshot"));
    }

    @Test
    void invalidDocuments_return400_withAControlledMessage_andWriteNothing() throws Exception {
        String head = "{\"slug\":\"about\",\"title\":\"About\"";
        List<String> invalidBodies = List.of(
                head + ",\"content\":{}}",                                   // content is not an array
                head + ",\"content\":\"[]\"}",                               // ... JSON text inside a string
                head + ",\"content\":1}",
                head + ",\"translationsSnapshot\":[]}",                      // translations are not an object
                head + ",\"translationsSnapshot\":\"{}\"}",
                head + ",\"content\":[{\"id\":\"a\",\"id\":\"b\"}]}",        // duplicate key inside a section
                head + ",\"translationsSnapshot\":{\"de\":{},\"de\":{}}}",   // duplicate language
                head + ",\"title\":\"Again\"}",                              // duplicate key at the top level
                head + ",\"content\":[\"a\\u0000b\"]}",                      // U+0000: jsonb cannot store it
                head + ",\"content\":[1e999]}",                              // a number that overflows
                head + ",\"content\":[\"a\\ud83cb\"]}",                      // an unpaired surrogate would be stored as '?'
                head + ",\"translationsSnapshot\":{\"de\":{\"k\\udf89\":1}}}", // ... in a property name as well
                "{\"slug\":\"about\",\"title\":\"a\\u0000b\",\"content\":[]}",  // U+0000 in the title: a database error otherwise
                "{\"slug\":\"about\",\"title\":\"cut \\ud83c\",\"content\":[]}", // an unpaired surrogate in the title
                head + ",\"content\":[]} trailing",                          // anything after the document
                head + ",\"content\":[}",                                    // syntax error
                head + ",\"content\":[\"" + "x".repeat(PageService.MAX_JSON_LENGTH) + "\"]}", // over the size limit
                "{broken", "not json", "[]", "\"text\"", "null", "");

        for (String body : invalidBodies) {
            String label = body.length() > 80 ? body.substring(0, 80) + "..." : body;
            JsonNode error = sendRaw(post(ADMIN_PAGES), body, 400);

            assertFalse(error.path("success").asBoolean(), label);
            assertFalse(error.path("message").asText().isBlank(), "a message, for " + label);
            assertNoInternals(error.toString(), label);
        }
        assertEquals(0, pageCount(), "nothing may have been written");

        // The body is JSON or it is not accepted at all.
        mockMvc.perform(admin(post(ADMIN_PAGES)).contentType(MediaType.TEXT_PLAIN).content("[]"))
                .andExpect(status().isUnsupportedMediaType());
    }

    @Test
    void anInvalidDraft_onAnExistingPage_changesNothing() throws Exception {
        String keep = PageTestJson.sections("keep").toString();
        JsonNode page = create("about", "About", keep);
        String put = ADMIN_PAGES + "/" + id(page) + "/draft";
        String prefix = "{\"expectedVersion\":" + page.path("version").asLong() + ",\"slug\":\"about\",\"title\":\"T\"";

        for (String body : List.of(prefix + ",\"content\":{}}", prefix + ",\"content\":[{\"a\":1,\"a\":2}]}",
                prefix + ",\"translationsSnapshot\":\"x\"}", prefix + ",\"content\":[}")) {
            assertNoInternals(sendRaw(put(put), body, 400).toString(), body);
        }

        JsonNode unchanged = send(admin(get(ADMIN_PAGES + "/" + id(page))), 200).path("data");
        assertEquals(page.path("version").asLong(), unchanged.path("version").asLong());
        assertEquals(objectMapper.readTree(keep), unchanged.path("draft").path("content"));
        assertEquals("About", unchanged.path("draft").path("title").asText());
    }

    @Test
    void aSectionThatBreaksTheSchema_isRefusedWith400_namingWhereAndWhy_andChangesNothing() throws Exception {
        String keep = PageTestJson.sections("keep").toString();
        JsonNode page = create("about", "About", keep);
        long version = page.path("version").asLong();
        String envelope = "\"visible\":true,\"anchor\":\"a\"";
        String[][] broken = {
                {"[{\"id\":\"a\"}]", "/0/type"},
                {"[{\"id\":\"a\",\"type\":\"carousel\",\"variant\":\"default\"," + envelope + ",\"content\":{}}]", "/0/type"},
                {"[{\"id\":\"a\",\"type\":\"hero\",\"variant\":\"text\"," + envelope + ",\"content\":{}}]", "/0/variant"},
                {"[{\"id\":\"a\",\"type\":\"services\",\"variant\":\"default\"," + envelope + ",\"content\":{\"items\":[{\"delay\":\"fast\"}]}}]",
                        "/0/content/items/0/delay"},
        };

        for (String[] content : broken) {
            JsonNode onCreate = sendRaw(post(ADMIN_PAGES), "{\"slug\":\"other\",\"title\":\"Other\",\"content\":" + content[0] + "}", 400);
            JsonNode onSave = sendRaw(put(ADMIN_PAGES + "/" + id(page) + "/draft"), "{\"expectedVersion\":" + version
                    + ",\"slug\":\"about\",\"title\":\"T\",\"content\":" + content[0] + "}", 400);

            for (JsonNode error : List.of(onCreate, onSave)) {
                assertFalse(error.path("success").asBoolean(), content[0]);
                assertTrue(error.path("message").asText().contains(content[1]), error.toString());
                assertNoInternals(error.toString(), content[0]);
            }
        }

        assertEquals(1, pageCount(), "nothing may have been written");
        JsonNode unchanged = send(admin(get(ADMIN_PAGES + "/" + id(page))), 200).path("data");
        assertEquals(version, unchanged.path("version").asLong());
        assertEquals(objectMapper.readTree(keep), unchanged.path("draft").path("content"));
    }

    @Test
    void publishOfADraftTheSchemaRefuses_returns400_namingWhere_andChangesNothing() throws Exception {
        JsonNode page = create("about", "About", PageTestJson.sections("keep").toString());
        // a draft written before the schema existed, or when it was looser
        jdbc.update("UPDATE page_revisions SET content = '[{\"id\":\"legacy\",\"type\":\"carousel\"}]'::jsonb WHERE id = ?",
                page.path("draftRevisionId").asLong());

        JsonNode refused = adminPost(page, "publish", 400);

        assertFalse(refused.path("success").asBoolean(), refused.toString());
        assertTrue(refused.path("message").asText().contains("/0/type"), refused.toString());
        assertNoInternals(refused.toString(), "publish");
        JsonNode unchanged = send(admin(get(ADMIN_PAGES + "/" + id(page))), 200).path("data");
        assertEquals(page.path("version").asLong(), unchanged.path("version").asLong());
        assertEquals("DRAFT", unchanged.path("state").asText());
        assertTrue(unchanged.path("publishedRevisionId").isNull(), unchanged.toString());
        assertTrue(unchanged.path("activeSlug").isNull(), unchanged.toString());
        send(get("/api/pages/about"), 404);
    }

    @Test
    void aUrlThatMayNotBeUsed_isRefusedWith400_inTheSections_theSeoFields_andTheSnapshot_namingWhere_andChangesNothing() throws Exception {
        String keep = PageTestJson.sections("keep").toString();
        JsonNode page = create("about", "About", keep);
        long version = page.path("version").asLong();
        String link = "[" + PageTestJson.section("a", "{\"buttons\":{\"primary\":{\"href\":\"javascript:alert(1)\"}}}") + "]";
        String[][] unsafe = {
                {"\"content\":" + link, "'content' bei /0/content/buttons/primary/href"},
                {"\"content\":[],\"seo\":{\"canonicalUrl\":\"javascript:alert(1)\"}", "'seo' bei /canonicalUrl"},
                {"\"content\":[],\"seo\":{\"ogImage\":\"data:text/html,x\"}", "'seo' bei /ogImage"},
                {"\"content\":[],\"translationsSnapshot\":{\"en\":{\"section.a.buttons.primary.href\":\"vbscript:x\"}}",
                        "'translationsSnapshot' bei /en/section.a.buttons.primary.href"},
        };

        for (String[] body : unsafe) {
            JsonNode onCreate = sendRaw(post(ADMIN_PAGES), "{\"slug\":\"other\",\"title\":\"Other\"," + body[0] + "}", 400);
            JsonNode onSave = sendRaw(put(ADMIN_PAGES + "/" + id(page) + "/draft"), "{\"expectedVersion\":" + version
                    + ",\"slug\":\"about\",\"title\":\"T\"," + body[0] + "}", 400);

            for (JsonNode error : List.of(onCreate, onSave)) {
                assertFalse(error.path("success").asBoolean(), body[0]);
                assertTrue(error.path("message").asText().contains(body[1]), error.toString());
                assertNoInternals(error.toString(), body[0]);
            }
        }

        assertEquals(1, pageCount(), "nothing may have been written");
        JsonNode unchanged = send(admin(get(ADMIN_PAGES + "/" + id(page))), 200).path("data");
        assertEquals(version, unchanged.path("version").asLong());
        assertEquals(objectMapper.readTree(keep), unchanged.path("draft").path("content"));
    }

    @Test
    void publishOfADraftWithAUrlThatMayNotBeUsed_returns400_namingWhere_andChangesNothing() throws Exception {
        JsonNode page = create("about", "About", PageTestJson.sections("keep").toString());
        // a draft written before the rule existed
        jdbc.update("UPDATE page_revisions SET content = ?::jsonb WHERE id = ?",
                "[" + PageTestJson.section("a", "{\"buttons\":{\"primary\":{\"href\":\"javascript:alert(1)\"}}}") + "]",
                page.path("draftRevisionId").asLong());

        JsonNode refused = adminPost(page, "publish", 400);

        assertFalse(refused.path("success").asBoolean(), refused.toString());
        assertTrue(refused.path("message").asText().contains("'content' bei /0/content/buttons/primary/href"), refused.toString());
        assertNoInternals(refused.toString(), "publish");
        JsonNode unchanged = send(admin(get(ADMIN_PAGES + "/" + id(page))), 200).path("data");
        assertEquals(page.path("version").asLong(), unchanged.path("version").asLong());
        assertEquals("DRAFT", unchanged.path("state").asText());
        send(get("/api/pages/about"), 404);
    }

    @Test
    void versionOnlyEndpoints_answerAnUnreadableBodyWithAControlledMessage() throws Exception {
        JsonNode page = create("about", "About", "[]");
        String publish = ADMIN_PAGES + "/" + id(page) + "/publish";

        for (String body : List.of("{broken", "not json", "[1]", "")) {
            JsonNode error = sendRaw(post(publish), body, 400);

            assertFalse(error.path("success").asBoolean(), body);
            assertNoInternals(error.toString(), body);
        }
        assertEquals("DRAFT", send(admin(get(ADMIN_PAGES + "/" + id(page))), 200).path("data").path("state").asText());
    }

    @Test
    void anUnexpectedDatabaseError_isAGenericServerError_withoutDatabaseDetails() throws Exception {
        // A constraint the service knows nothing about, so the insert fails in the database like a real bug would.
        jdbc.execute("ALTER TABLE page_revisions ADD CONSTRAINT zz_error_probe CHECK (title <> 'db-error-probe')");
        try {
            String body = mockMvc.perform(admin(post(ADMIN_PAGES), pageBody("probe", "db-error-probe", false, "[]")))
                    .andExpect(status().isInternalServerError())
                    .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

            JsonNode error = objectMapper.readTree(body);
            assertFalse(error.path("success").asBoolean());
            assertEquals("Ein interner Fehler ist aufgetreten.", error.path("message").asText());
            for (String internal : List.of("zz_error_probe", "page_revisions", "violates", "constraint", "Failing row",
                    "ERROR", "SQL", "Postgre", "Hibernate")) {
                assertFalse(body.contains(internal), "the response must not contain '" + internal + "': " + body);
            }
            assertEquals(0, pageCount(), "the failed request is rolled back completely");
        } finally {
            jdbc.execute("ALTER TABLE page_revisions DROP CONSTRAINT zz_error_probe");
        }
    }

    /** Nothing of the parser, the persistence layer or the database may reach the client. */
    private static void assertNoInternals(String response, String label) {
        for (String internal : List.of("tools.jackson", "com.fasterxml", "java.lang", "de.creativespace", "at [Source",
                "Exception", "page_revisions", "jsonb", "violates", "ERROR:", "SQL")) {
            assertFalse(response.contains(internal), "'" + internal + "' leaked for " + label + ": " + response);
        }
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
        JsonNode published = adminPost(create("about", "v1", PageTestJson.sections("one").toString()), "publish", 200).path("data");
        JsonNode withDraft = send(admin(put(ADMIN_PAGES + "/" + id(published) + "/draft"),
                draftBody(published, "about", "v2", PageTestJson.sections("two").toString())), 200).path("data");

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
        // The field names PagesManager.tsx reads; no shared type ties the two sides together.
        assertEquals("Published", list.get(1).path("title").asText());
        assertEquals("l-pub", list.get(1).path("slug").asText());
        assertTrue(list.get(1).path("updatedAt").isTextual());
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

    // ── Page metadata: type, navigation, SEO (#33) ────────────────────────────

    @Test
    void metadata_isAcceptedOnCreate_andReturnedByTheAdminAndThePublicRead() throws Exception {
        Map<String, Object> body = new HashMap<>(pageBody("first-post", "First post", false, "[]"));
        body.put("type", "BLOG_POST");
        body.put("navVisible", false);
        body.put("navOrder", 4);
        body.put("seo", objectMapper.readTree("{\"title\":\"SEO title\",\"robotsIndex\":false}"));

        JsonNode created = send(admin(post(ADMIN_PAGES), body), 201).path("data");

        JsonNode draft = created.path("draft");
        assertEquals("BLOG_POST", draft.path("type").asText());
        assertFalse(draft.path("navVisible").asBoolean(true));
        assertEquals(4, draft.path("navOrder").asInt());
        assertEquals(objectMapper.readTree("{\"title\":\"SEO title\",\"robotsIndex\":false}"), draft.path("seo"));

        adminPost(created, "publish", 200);
        JsonNode visible = send(get("/api/pages/first-post"), 200).path("data");
        assertEquals("BLOG_POST", visible.path("type").asText());
        assertFalse(visible.path("navVisible").asBoolean(true));
        assertEquals(4, visible.path("navOrder").asInt());
        assertEquals("SEO title", visible.path("seo").path("title").asText());
        assertFalse(visible.path("seo").path("robotsIndex").asBoolean(true));
    }

    @Test
    void omittedMetadata_fallsBackToTheDefaults() throws Exception {
        JsonNode draft = create("about", "About", "[]").path("draft");

        assertEquals("STANDARD", draft.path("type").asText());
        assertTrue(draft.path("navVisible").asBoolean());
        assertEquals(0, draft.path("navOrder").asInt());
        assertTrue(draft.path("seo").isNull(), "no SEO fields: JSON null, not a missing or empty object");
    }

    @Test
    void aDraftSaveReplacesTheMetadata_andThePublicReadKeepsShowingThePublishedOnes() throws Exception {
        Map<String, Object> live = new HashMap<>(pageBody("news", "News", false, "[]"));
        live.put("type", "BLOG_INDEX");
        live.put("navOrder", 5);
        live.put("seo", objectMapper.readTree("{\"title\":\"Live SEO\"}"));
        JsonNode published = adminPost(send(admin(post(ADMIN_PAGES), live), 201).path("data"), "publish", 200).path("data");

        Map<String, Object> next = new HashMap<>(draftBody(published, "news", "News", "[]"));
        next.put("type", "STANDARD");
        next.put("navVisible", false);
        next.put("navOrder", 9);
        next.put("seo", objectMapper.readTree("{\"title\":\"Secret draft SEO\"}"));
        JsonNode withDraft = send(admin(put(ADMIN_PAGES + "/" + id(published) + "/draft"), next), 200).path("data");

        assertEquals("STANDARD", withDraft.path("draft").path("type").asText());
        assertEquals("BLOG_INDEX", withDraft.path("published").path("type").asText());
        String publicView = send(get("/api/pages/news"), 200).toString();
        assertTrue(publicView.contains("Live SEO"), publicView);
        assertFalse(publicView.contains("Secret draft SEO"), "the public view must not contain draft metadata: " + publicView);
        assertEquals("BLOG_INDEX", objectMapper.readTree(publicView).path("data").path("type").asText());
    }

    @Test
    void invalidMetadata_isA400_withoutWritingAnything() throws Exception {
        int before = pageCount();
        for (Map<String, Object> extra : List.of(
                Map.<String, Object>of("type", "WIKI"),
                Map.<String, Object>of("type", ""),
                Map.<String, Object>of("type", 1), // an ordinal would silently select BLOG_POST
                Map.<String, Object>of("navOrder", -1),
                Map.<String, Object>of("navOrder", "first"),
                Map.<String, Object>of("navVisible", "yes"),
                Map.<String, Object>of("seo", List.of("title")),
                Map.<String, Object>of("seo", Map.of("robots", true)),
                Map.<String, Object>of("seo", Map.of("title", 1)))) {
            Map<String, Object> body = new HashMap<>(pageBody("bad-meta", "T", false, "[]"));
            body.putAll(extra);

            String response = send(admin(post(ADMIN_PAGES), body), 400).toString();

            assertNoInternals(response, extra.toString());
        }
        assertEquals(before, pageCount());
    }

    // ── Timestamps ────────────────────────────────────────────────────────────

    /** The admin reads these with {@code new Date(x)}, which takes a string without an offset for the viewer's local time. */
    @Test
    void timestamps_areSentWithAnOffset_andMeanTheMomentTheyWereWritten() throws Exception {
        create("about", "About", "[]");

        String updatedAt = send(admin(get(ADMIN_PAGES)), 200).path("data").path(0).path("updatedAt").asText();

        Duration age = Duration.between(OffsetDateTime.parse(updatedAt).toInstant(), Instant.now());
        assertTrue(age.abs().toSeconds() < 60, updatedAt);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private JsonNode send(MockHttpServletRequestBuilder request, int expectedStatus) throws Exception {
        String body = mockMvc.perform(request).andExpect(status().is(expectedStatus))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body);
    }

    /** Sends {@code rawBody} as it is (no serialising through a Map), for bodies that are not valid JSON on purpose. */
    private JsonNode sendRaw(MockHttpServletRequestBuilder request, String rawBody, int expectedStatus) throws Exception {
        return send(admin(request).contentType(MediaType.APPLICATION_JSON).content(rawBody.getBytes(StandardCharsets.UTF_8)),
                expectedStatus);
    }

    private MockHttpServletRequestBuilder admin(MockHttpServletRequestBuilder request) {
        return request.header("Authorization", "Bearer " + adminToken);
    }

    private MockHttpServletRequestBuilder admin(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return admin(request).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
    }

    /** {@code content} is JSON text; it goes into the body as a nested array, which is what the API takes. */
    private Map<String, Object> pageBody(String slug, String title, boolean home, String content) throws Exception {
        return Map.of("slug", slug, "title", title, "home", home, "content", objectMapper.readTree(content));
    }

    /** A draft-save body carrying the version of {@code page}. */
    private Map<String, Object> draftBody(JsonNode page, String slug, String title, String content) throws Exception {
        return Map.of("expectedVersion", page.path("version").asLong(), "slug", slug, "title", title,
                "home", false, "content", objectMapper.readTree(content));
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

    /**
     * An old revision may predate the section schema or the URL rules. A restore is a write and checks it again: such a revision does
     * not become the draft (400, naming where), and the page, its version and what the site serves stay as they were.
     */
    @Test
    void restoreOfAnOldRevisionThatBreaksTheSchemaOrTheUrlRules_returns400_namingWhere_andChangesNothing() throws Exception {
        JsonNode v1 = adminPost(create("about", "About", PageTestJson.sections("v1").toString()), "publish", 200).path("data");
        long old = v1.path("publishedRevisionId").asLong();
        JsonNode d2 = send(admin(put(ADMIN_PAGES + "/" + id(v1) + "/draft"),
                draftBody(v1, "about", "v2", PageTestJson.sections("v2").toString())), 200).path("data");
        JsonNode v2 = adminPost(d2, "publish", 200).path("data");   // v1 is history now
        JsonNode before = send(admin(get(ADMIN_PAGES + "/" + id(v2))), 200).path("data");
        String[][] stored = {
                {"[{\"id\":\"s\",\"type\":\"carousel\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"s\",\"content\":{}}]",
                        "verletzt das Schema der Abschnitte"},
                {"[" + PageTestJson.section("s", "{\"buttons\":{\"primary\":{\"href\":\"javascript:alert(1)\"}}}") + "]",
                        "'content' bei /0/content/buttons/primary/href"},
        };

        for (String[] content : stored) {
            // written past the API, the way it was before the rules existed
            jdbc.update("UPDATE page_revisions SET content = ?::jsonb WHERE id = ?", content[0], old);

            JsonNode refused = send(admin(post(ADMIN_PAGES + "/" + id(v2) + "/revisions/" + old + "/restore"),
                    Map.of("expectedVersion", v2.path("version").asLong())), 400);

            assertFalse(refused.path("success").asBoolean(), refused.toString());
            assertTrue(refused.path("message").asText().contains(content[1]), refused.toString());
            assertNoInternals(refused.toString(), content[1]);
            assertEquals(before, send(admin(get(ADMIN_PAGES + "/" + id(v2))), 200).path("data"),
                    "version, revision pointers, state and the revisions themselves are as they were");
            assertEquals("v2", send(get("/api/pages/about"), 200).path("data").path("title").asText());
        }
    }
}
