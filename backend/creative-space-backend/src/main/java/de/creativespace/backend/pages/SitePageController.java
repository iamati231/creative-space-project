package de.creativespace.backend.pages;

import de.creativespace.backend.settings.SettingsService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * Answers GET /{slug} with the correct HTTP status so nginx can serve the React SPA shell with
 * the right code: 200 for a published page, 301 for a renamed slug, 404 for an unknown slug. A
 * published page's 200 also carries its SEO meta tags (#43), stamped into the frontend's own built
 * index.html by {@link SeoHtml} using the shell {@link FrontendShell} fetches. When that shell cannot
 * be fetched or has no recognisable &lt;title&gt;, this falls back to the pre-#43 behaviour
 * (X-Accel-Redirect, nginx serves the shell itself with no per-page tags) - the site is never worse
 * off than before this feature existed.
 */
@RestController
public class SitePageController {

    private final PageRepository pages;
    private final PageService pageService;
    private final SettingsService settings;
    private final FrontendShell shell;

    public SitePageController(PageRepository pages, PageService pageService, SettingsService settings, FrontendShell shell) {
        this.pages = pages;
        this.pageService = pageService;
        this.settings = settings;
        this.shell = shell;
    }

    @GetMapping("/{slug}")
    public ResponseEntity<?> handle(@PathVariable String slug) {
        if (pages.existsByActiveSlug(slug)) {
            return pageService.isWithdrawn(slug) ? ResponseEntity.notFound().build() : renderPage(slug);
        }
        var redirectTarget = pages.findByPreviousSlug(slug)
                .filter(p -> p.getActiveSlug() != null && !pageService.isWithdrawn(p.getActiveSlug()))
                .orElse(null);
        if (redirectTarget != null) {
            return ResponseEntity.status(HttpStatus.MOVED_PERMANENTLY)
                    .header("Location", "/" + redirectTarget.getActiveSlug())
                    .header("Cache-Control", "no-cache")
                    .build();
        }
        return ResponseEntity.notFound().build();
    }

    private ResponseEntity<?> renderPage(String slug) {
        String html = shell.get();
        if (html != null) {
            var page = pageService.getPublicPage(slug);
            String canonical = settings.get("site.url", "http://localhost") + "/" + slug;
            String rendered = SeoHtml.render(html, page.title(), page.seo(), canonical);
            if (rendered != null) {
                return ResponseEntity.ok()
                        .contentType(MediaType.TEXT_HTML)
                        .header("Cache-Control", "no-store")
                        .body(rendered);
            }
        }
        return ResponseEntity.ok()
                .header("X-Accel-Redirect", "/index.html")
                .header("Cache-Control", "no-store")
                .build();
    }
}
