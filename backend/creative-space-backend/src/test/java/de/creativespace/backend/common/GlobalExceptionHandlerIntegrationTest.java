package de.creativespace.backend.common;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Spring's own routing/dispatch exceptions (no matching route, wrong HTTP method, ...) must keep
 * their real 4xx status instead of being flattened to a 500 by the generic exception handler -
 * see #65.
 */
class GlobalExceptionHandlerIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void noMatchingRoute_returns404NotInternalServerError() throws Exception {
        // /api/public/** is permitAll, so this reaches the dispatcher (not blocked by security)
        // and 404s via NoResourceFoundException since no such route exists.
        mockMvc.perform(get("/api/public/does-not-exist"))
                .andExpect(status().isNotFound());
    }

    @Test
    void wrongHttpMethodOnExistingRoute_returns405NotInternalServerError() throws Exception {
        // /api/contact only supports POST multipart/form-data.
        mockMvc.perform(get("/api/contact"))
                .andExpect(status().isMethodNotAllowed());
    }
}
