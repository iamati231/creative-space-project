package de.creativespace.backend.pages;

import de.creativespace.backend.pages.PageService.PublicPageView;
import de.creativespace.backend.settings.SettingsService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.util.Optional;

import static de.creativespace.backend.pages.PageTestJson.json;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * {@link SitePageController} with its collaborators mocked (#43): no Spring context, no real HTTP call
 * to the frontend container - {@link FrontendShell#get()} is the one seam that would otherwise reach
 * across the network, so it is faked directly.
 */
class SitePageControllerTest {

    private static final String SHELL = "<html><head><title>Creative Space</title></head><body></body></html>";

    private PageRepository pages;
    private PageService pageService;
    private SettingsService settings;
    private FrontendShell shell;
    private SitePageController controller;

    @BeforeEach
    void setUp() {
        pages = mock(PageRepository.class);
        pageService = mock(PageService.class);
        settings = mock(SettingsService.class);
        shell = mock(FrontendShell.class);
        when(settings.get(anyString(), any())).thenReturn("https://example.test");
        controller = new SitePageController(pages, pageService, settings, shell);
    }

    @Test
    void unknownSlugIs404() {
        when(pages.existsByActiveSlug("nope")).thenReturn(false);
        when(pages.findByPreviousSlug("nope")).thenReturn(Optional.empty());

        ResponseEntity<?> response = controller.handle("nope");

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
    }

    @Test
    void renamedSlugRedirectsWithLocationHeader() {
        Page target = new Page();
        target.setActiveSlug("neuer-slug");
        when(pages.existsByActiveSlug("alter-slug")).thenReturn(false);
        when(pages.findByPreviousSlug("alter-slug")).thenReturn(Optional.of(target));

        ResponseEntity<?> response = controller.handle("alter-slug");

        assertEquals(HttpStatus.MOVED_PERMANENTLY, response.getStatusCode());
        assertEquals("/neuer-slug", response.getHeaders().getFirst("Location"));
    }

    @Test
    void publishedSlugWithShellAvailableReturnsStampedHtml() {
        when(pages.existsByActiveSlug("kontakt")).thenReturn(true);
        when(pageService.getPublicPage("kontakt")).thenReturn(new PublicPageView(
                "kontakt", "Kontakt", false, PageType.STANDARD, true, 0,
                json("{\"description\":\"Schreib uns.\"}"), null, null, null));
        when(shell.get()).thenReturn(SHELL);

        ResponseEntity<?> response = controller.handle("kontakt");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getHeaders().getContentType().isCompatibleWith(MediaType.TEXT_HTML));
        assertNull(response.getHeaders().getFirst("X-Accel-Redirect"));
        String body = (String) response.getBody();
        assertTrue(body.contains("<title>Kontakt</title>"), body);
        assertTrue(body.contains("Schreib uns."), body);
    }

    @Test
    void publishedSlugFallsBackToXAccelRedirectWhenShellUnavailable() {
        when(pages.existsByActiveSlug("kontakt")).thenReturn(true);
        when(shell.get()).thenReturn(null);

        ResponseEntity<?> response = controller.handle("kontakt");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("/index.html", response.getHeaders().getFirst("X-Accel-Redirect"));
        assertFalse(response.hasBody());
    }

    @Test
    void publishedSlugFallsBackToXAccelRedirectWhenShellHasNoTitle() {
        when(pages.existsByActiveSlug("kontakt")).thenReturn(true);
        when(pageService.getPublicPage("kontakt")).thenReturn(new PublicPageView(
                "kontakt", "Kontakt", false, PageType.STANDARD, true, 0, null, null, null, null));
        when(shell.get()).thenReturn("<html><head></head><body></body></html>");

        ResponseEntity<?> response = controller.handle("kontakt");

        assertEquals("/index.html", response.getHeaders().getFirst("X-Accel-Redirect"));
    }
}
