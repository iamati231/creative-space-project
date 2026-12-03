package de.creativespace.backend.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.auth.dto.LoginRequest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Covers the login flow end to end: real AuthenticationManager, real BCrypt-hashed password in
 * Postgres (seeded by AdminSeeder on startup - see AbstractIntegrationTest.TEST_ADMIN_PASSWORD),
 * real JwtUtil token generation, and - for the success case - the JwtAuthFilter/SecurityConfig
 * chain that must accept that same token on a protected admin endpoint.
 */
class AuthControllerIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    // Plain instance, not an @Autowired bean: Spring's auto-configured ObjectMapper bean is
    // Jackson 3 (tools.jackson.databind), while this test (like ContactService) uses Jackson 2.
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void login_withCorrectCredentials_returnsUsableJwt() throws Exception {
        String requestBody = objectMapper.writeValueAsString(new LoginRequest("admin", TEST_ADMIN_PASSWORD));

        String responseBody = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        JsonNode json = objectMapper.readTree(responseBody);
        assertFalse(json.path("data").path("token").asText().isBlank(), "response must contain a JWT");
        String token = json.path("data").path("token").asText();

        // "usable": the token alone must grant access to an ADMIN-only endpoint
        mockMvc.perform(get("/api/admin/settings")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void login_withWrongPassword_isRejected() throws Exception {
        String requestBody = objectMapper.writeValueAsString(new LoginRequest("admin", "not-the-real-password"));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody))
                .andExpect(status().isUnauthorized());
    }
}
