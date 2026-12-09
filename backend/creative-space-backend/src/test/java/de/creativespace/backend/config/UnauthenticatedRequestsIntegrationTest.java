package de.creativespace.backend.config;

import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.auth.AuthService;
import de.creativespace.backend.auth.jwt.JwtUtil;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A request without a usable JWT is "unauthenticated" (401), distinct from an authenticated caller
 * who lacks the role (403). The frontend ends the session on 401 only (api.js onUnauthorized).
 */
class UnauthenticatedRequestsIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private AuthService authService;

    @Test
    void protectedEndpoint_withoutToken_returns401() throws Exception {
        mockMvc.perform(get("/api/admin/settings")).andExpect(status().isUnauthorized());
    }

    @Test
    void protectedEndpoint_withInvalidToken_returns401() throws Exception {
        mockMvc.perform(get("/api/admin/settings").header("Authorization", "Bearer not-a-real-jwt"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void protectedEndpoint_withValidAdminToken_isServed() throws Exception {
        String token = jwtUtil.generateToken(authService.loadUserByUsername("admin"));

        mockMvc.perform(get("/api/admin/settings").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void publicEndpoint_withoutToken_staysOpen() throws Exception {
        mockMvc.perform(get("/api/public/settings")).andExpect(status().isOk());
    }
}
