package de.creativespace.backend.pages;

import de.creativespace.backend.auth.AuthService;
import de.creativespace.backend.auth.jwt.JwtUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The operator endpoints of the Settings-to-Pages migration (#33) through the real security filter chain.
 * Tokens are minted with JwtUtil: POST /api/auth/login is limited to 5 requests a minute per JVM.
 */
class LegacyMigrationControllerTest extends AbstractLegacyMigrationTest {

    private static final String RUN = "/api/admin/pages/migration/run";
    private static final String VERIFY = "/api/admin/pages/migration/verify";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private AuthService authService;

    private String adminToken;

    @BeforeEach
    void mintToken() {
        adminToken = "Bearer " + jwtUtil.generateToken(authService.loadUserByUsername("admin"));
    }

    @Test
    void bothEndpoints_rejectAnonymousCallers_andABogusToken() throws Exception {
        mockMvc.perform(post(RUN)).andExpect(status().isUnauthorized());
        mockMvc.perform(get(VERIFY)).andExpect(status().isUnauthorized());
        mockMvc.perform(post(RUN).header("Authorization", "Bearer not-a-real-jwt")).andExpect(status().isUnauthorized());
        mockMvc.perform(get(VERIFY).header("Authorization", "Bearer not-a-real-jwt")).andExpect(status().isUnauthorized());
        assertNoMirror();
    }

    @Test
    void run_thenVerify_overHttp() throws Exception {
        mockMvc.perform(post(RUN).header("Authorization", adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.outcome").value("CREATED"))
                .andExpect(jsonPath("$.data.pages").value(PAGES))
                .andExpect(jsonPath("$.data.published").value(4))
                .andExpect(jsonPath("$.data.drafts").value(1));

        mockMvc.perform(post(RUN).header("Authorization", adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.outcome").value("UNCHANGED"));

        mockMvc.perform(get(VERIFY).header("Authorization", adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.deviations").isEmpty())
                .andExpect(jsonPath("$.data.sourceHashMatches").value(true))
                .andExpect(jsonPath("$.data.cutover").value(false));
    }

    @Test
    void run_withForce_rebuildsAnUpToDateMirror() throws Exception {
        mockMvc.perform(post(RUN).header("Authorization", adminToken)).andExpect(status().isOk());

        mockMvc.perform(post(RUN).param("force", "true").header("Authorization", adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.outcome").value("REBUILT"));
    }

    @Test
    void run_afterTheCutover_isAConflict() throws Exception {
        mockMvc.perform(post(RUN).header("Authorization", adminToken)).andExpect(status().isOk());
        settings.set(LegacyPagesMigration.CUTOVER_KEY, "true");

        mockMvc.perform(post(RUN).header("Authorization", adminToken))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void run_withAPageThatCannotBeStored_is422_andChangesNothing() throws Exception {
        set("content.blog.posts", postsPlus(oversizedPost()));

        mockMvc.perform(post(RUN).header("Authorization", adminToken))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("blog-post:3")));

        assertNoMirror();
    }

    private void assertNoMirror() {
        org.junit.jupiter.api.Assertions.assertEquals(0, legacyPageCount());
    }
}
