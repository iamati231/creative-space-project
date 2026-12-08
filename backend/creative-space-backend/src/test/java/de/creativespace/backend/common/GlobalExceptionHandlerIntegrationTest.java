package de.creativespace.backend.common;

import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.settings.SettingsService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Spring's own routing/dispatch exceptions (no matching route, wrong HTTP method, unsupported
 * media type, ...) must keep their real 4xx status instead of being flattened to a 500, and every
 * error response - including a genuinely unexpected exception - must still come back in this
 * project's ApiResponse shape rather than Spring Boot's default error body. See #65.
 */
class GlobalExceptionHandlerIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoSpyBean
    private SettingsService settingsService;

    @Test
    void noMatchingRoute_returns404NotInternalServerError() throws Exception {
        // /api/public/** is permitAll, so this reaches the dispatcher (not blocked by security)
        // and 404s via NoResourceFoundException since no such route exists.
        mockMvc.perform(get("/api/public/does-not-exist"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test
    void wrongHttpMethodOnExistingRoute_returns405NotInternalServerError() throws Exception {
        // /api/contact only supports POST multipart/form-data.
        mockMvc.perform(get("/api/contact"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test
    void unsupportedMediaTypeOnExistingRoute_returns415NotInternalServerError() throws Exception {
        // /api/contact only accepts multipart/form-data, not JSON.
        mockMvc.perform(post("/api/contact").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test
    void unexpectedException_returns500WithApiResponseShapeNotLeakingInternals() throws Exception {
        // A genuinely unhandled exception (not one of Spring MVC's own routing/binding exceptions)
        // isn't covered by ResponseEntityExceptionHandler's own @ExceptionHandler methods at all,
        // so it must be caught by this class's own catch-all instead of falling through to Spring
        // Boot's default error body.
        doThrow(new RuntimeException("boom - must never reach the client")).when(settingsService).toMap("SYSTEM");

        mockMvc.perform(get("/api/public/settings"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data").doesNotExist())
                .andExpect(jsonPath("$.message").value("Ein interner Fehler ist aufgetreten."));
    }
}
