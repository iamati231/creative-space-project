package de.creativespace.backend.pages;

import de.creativespace.backend.auth.AuthService;
import de.creativespace.backend.auth.jwt.JwtUtil;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Export and import of the pages (#33) through the real security filter chain. Tokens are minted with JwtUtil:
 * POST /api/auth/login is limited to 5 requests a minute per JVM.
 */
class PagesTransferControllerTest extends AbstractLegacyMigrationTest {

    private static final String EXPORT = "/api/admin/pages/export";
    private static final String IMPORT = "/api/admin/pages/import";
    private static final String VERIFY = "/api/admin/pages/migration/verify";
    private static final String MEMBER = "transfer-test-member";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private AuthService authService;

    @Autowired
    private LegacyPagesMigration migration;

    private String adminToken;
    private String memberToken;

    @BeforeEach
    void mintTokens() {
        adminToken = "Bearer " + jwtUtil.generateToken(authService.loadUserByUsername("admin"));
        jdbc.update("INSERT INTO app_users (username, email, password, role, enabled) VALUES (?, ?, 'x', 'USER', TRUE)",
                MEMBER, MEMBER + "@example.test");
        memberToken = "Bearer " + jwtUtil.generateToken(authService.loadUserByUsername(MEMBER));
        migration.run(false);
    }

    @AfterEach
    void removeMember() {
        jdbc.update("DELETE FROM app_users WHERE username = ?", MEMBER);
    }

    private String exportBody() throws Exception {
        return mockMvc.perform(get(EXPORT).header("Authorization", adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
    }

    private long pageCount() {
        return jdbc.queryForObject("SELECT count(*) FROM pages", Long.class);
    }

    @Test
    void bothEndpoints_rejectAnonymousCallers_aBogusToken_andAnyoneButAnAdmin() throws Exception {
        String body = exportBody();

        mockMvc.perform(get(EXPORT)).andExpect(status().isUnauthorized());
        mockMvc.perform(post(IMPORT).param("mode", "REPLACE").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get(EXPORT).header("Authorization", "Bearer not-a-real-jwt")).andExpect(status().isUnauthorized());
        mockMvc.perform(get(EXPORT).header("Authorization", memberToken)).andExpect(status().isForbidden());
        mockMvc.perform(post(IMPORT).param("mode", "REPLACE").header("Authorization", memberToken)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());

        assertEquals(PAGES, pageCount());
    }

    @Test
    void export_isAJsonDocumentForDownload() throws Exception {
        mockMvc.perform(get(EXPORT).header("Authorization", adminToken))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("attachment; filename=\"pages-export-")))
                .andExpect(jsonPath("$.formatVersion").value(1))
                .andExpect(jsonPath("$.pages.length()").value(PAGES))
                .andExpect(jsonPath("$.revisions.length()").value(PAGES));
    }

    @Test
    void roundTrip_overHttp_refusesANonEmptyDatabase_thenReplaces() throws Exception {
        String body = exportBody();

        mockMvc.perform(post(IMPORT).header("Authorization", adminToken).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value(containsString("mode=REPLACE")));

        wipePages();
        mockMvc.perform(post(IMPORT).header("Authorization", adminToken).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pages").value(PAGES))
                .andExpect(jsonPath("$.data.revisions").value(PAGES))
                .andExpect(jsonPath("$.data.replaced").value(false));
        assertEquals(JSON.readTree(body), JSON.readTree(exportBody()));

        mockMvc.perform(post(IMPORT).param("mode", "REPLACE").header("Authorization", adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.replaced").value(true));
        assertEquals(JSON.readTree(body), JSON.readTree(exportBody()));
    }

    @Test
    void importedPages_areServedByThePublicEndpoint() throws Exception {
        String body = exportBody();
        wipePages();
        mockMvc.perform(get("/api/pages/home").with(request -> {
            request.setRemoteAddr("10.33.7.1");
            return request;
        })).andExpect(status().isNotFound());

        mockMvc.perform(post(IMPORT).header("Authorization", adminToken).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/pages/home").with(request -> {
            request.setRemoteAddr("10.33.7.1");
            return request;
        })).andExpect(status().isOk()).andExpect(jsonPath("$.data.home").value(true));
    }

    @Test
    void anInconsistentDocument_is422_namingTheProblem_andChangesNothing() throws Exception {
        JsonNode damaged = JSON.readTree(exportBody());
        ((ObjectNode) damaged.get("pages").get(0)).put("activeSlug", "anders");

        mockMvc.perform(post(IMPORT).param("mode", "REPLACE").header("Authorization", adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(damaged.toString()))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value(containsString("pages[0].activeSlug")));

        assertEquals(PAGES, pageCount());
    }

    @Test
    void aBodyThatIsNotAStrictJsonDocument_is400_andChangesNothing() throws Exception {
        String body = exportBody();
        String[] bodies = {
                "",
                "not json",
                body + " {}",
                body.replaceFirst("\\{", "{\"formatVersion\":1,"),
                "{\"formatVersion\":1,\"pages\":[],\"revisions\":[],\"pages\":[]}"
        };

        for (String bad : bodies) {
            MvcResult result = mockMvc.perform(post(IMPORT).param("mode", "REPLACE").header("Authorization", adminToken)
                    .contentType(MediaType.APPLICATION_JSON).content(bad)).andReturn();
            assertEquals(400, result.getResponse().getStatus(), "body: " + bad.substring(0, Math.min(40, bad.length())));
        }
        assertEquals(PAGES, pageCount());
    }

    @Test
    void anUnknownMode_is400_andChangesNothing() throws Exception {
        mockMvc.perform(post(IMPORT).param("mode", "merge").header("Authorization", adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(exportBody()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("REPLACE")));

        assertEquals(PAGES, pageCount());
    }

    @Test
    void aBodyThatIsNotJson_isRefusedByContentType() throws Exception {
        mockMvc.perform(post(IMPORT).param("mode", "REPLACE").header("Authorization", adminToken)
                        .contentType(MediaType.TEXT_PLAIN).content(exportBody()))
                .andExpect(status().isUnsupportedMediaType());

        assertEquals(PAGES, pageCount());
    }

    /**
     * A revision no page points at is history: the import takes it over as it is, even when it predates the URL rules (a backup
     * must not be refused later than it was written), and the report of the migration names it without holding the cutover
     * back. The same revision as the draft of a page is current and refused with 422, and nothing changes.
     */
    @Test
    void aRevisionThatIsOnlyHistory_isTakenOverWithAnUnsafeUrl_asTheDraftOfAPageItIsRefusedWith422() throws Exception {
        ObjectNode document = (ObjectNode) JSON.readTree(exportBody());
        ObjectNode page = (ObjectNode) document.get("pages").get(0);
        long draftId = page.get("draftRevisionId").longValue();
        long highest = 0;
        ObjectNode old = null;
        for (JsonNode revision : document.get("revisions")) {
            highest = Math.max(highest, revision.get("id").longValue());
            if (revision.get("id").longValue() == draftId) {
                old = ((ObjectNode) revision).deepCopy();
            }
        }
        old.put("id", highest + 1);
        old.set("content", JSON.readTree("[{\"id\":\"x\",\"type\":\"custom\",\"variant\":\"text\",\"visible\":true,\"anchor\":\"x\","
                + "\"content\":{\"href\":\"javascript:alert(1)\"}}]"));
        ((ArrayNode) document.get("revisions")).add(old);
        JsonNode asHistory = JSON.readTree(document.toString());

        mockMvc.perform(post(IMPORT).param("mode", "REPLACE").header("Authorization", adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(asHistory.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.revisions").value(PAGES + 1));
        assertEquals(asHistory, JSON.readTree(exportBody()), "taken over as it was");

        JsonNode verified = JSON.readTree(mockMvc.perform(get(VERIFY).header("Authorization", adminToken))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).path("data");
        List<String> codes = new ArrayList<>();
        verified.path("report").path("findings").forEach(finding -> codes.add(finding.path("code").asText()));
        assertEquals(List.of("URL_VIOLATION_IN_HISTORY"), codes);
        verified.path("cutoverBlockers").forEach(blocker -> assertFalse(blocker.asText().contains("URLs"), blocker.asText()));

        ObjectNode asDraft = (ObjectNode) JSON.readTree(asHistory.toString());
        ((ObjectNode) asDraft.get("pages").get(0)).put("draftRevisionId", highest + 1);

        mockMvc.perform(post(IMPORT).param("mode", "REPLACE").header("Authorization", adminToken)
                        .contentType(MediaType.APPLICATION_JSON).content(asDraft.toString()))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value(containsString("Ungültige URL in 'content'")));
        assertEquals(asHistory, JSON.readTree(exportBody()), "a refused import changes nothing");
    }
}
