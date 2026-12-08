package de.creativespace.backend.pages;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.pages.PageService.PublicPageView;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * Anonymous read access to published pages (permitAll in SecurityConfig). Resolution goes through
 * the page's active slug, so a draft-only or unpublished page is simply a 404 - the response never
 * distinguishes "does not exist" from "not published".
 */
@RestController
public class PublicPageController {

    private final PageService pageService;

    public PublicPageController(PageService pageService) {
        this.pageService = pageService;
    }

    @GetMapping("/api/pages/{slug}")
    public ResponseEntity<ApiResponse<PublicPageView>> getBySlug(@PathVariable String slug) {
        return ResponseEntity.ok(ApiResponse.ok("OK", pageService.getPublicPage(slug)));
    }
}
