package de.creativespace.backend.pages;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * Answers GET /{slug} with the correct HTTP status so nginx can serve the React SPA shell with
 * the right code: 200 for a published page (nginx picks up X-Accel-Redirect), 301 for a renamed
 * slug, 404 for an unknown slug. This keeps the SPA in nginx and Spring only supplies the status.
 */
@RestController
public class SitePageController {

    private final PageRepository pages;

    public SitePageController(PageRepository pages) {
        this.pages = pages;
    }

    @GetMapping("/{slug}")
    public ResponseEntity<Void> handle(@PathVariable String slug) {
        if (pages.existsByActiveSlug(slug)) {
            return ResponseEntity.ok()
                    .header("X-Accel-Redirect", "/index.html")
                    .header("Cache-Control", "no-store")
                    .build();
        }
        var redirectTarget = pages.findByPreviousSlug(slug)
                .filter(p -> p.getActiveSlug() != null)
                .orElse(null);
        if (redirectTarget != null) {
            return ResponseEntity.<Void>status(HttpStatus.MOVED_PERMANENTLY)
                    .header("Location", "/" + redirectTarget.getActiveSlug())
                    .header("Cache-Control", "no-cache")
                    .build();
        }
        return ResponseEntity.notFound().build();
    }
}
