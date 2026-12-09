package de.creativespace.backend.pages;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageSummary;
import de.creativespace.backend.pages.PageService.PageValidationException;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PageService.RevisionView;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

import java.util.List;

/**
 * Admin API for the page draft/publish workflow. ROLE_ADMIN is enforced globally for
 * {@code /api/admin/**} in SecurityConfig. Every mutating call carries the {@code expectedVersion}
 * the client last saw; a stale one is answered with 409 and the page's complete current state.
 * (No PATCH/DELETE-with-body: CORS only allows GET/POST/PUT/DELETE, so state changes are POSTs.)
 */
@RestController
@RequestMapping("/api/admin/pages")
public class PageAdminController {

    /**
     * Body for creating a page or saving a draft; {@code expectedVersion} only applies to saves.
     * {@code content} (a JSON array of sections), {@code translationsSnapshot} and {@code seo} (JSON objects)
     * are nested JSON in the body, not JSON inside a string. A save replaces the whole draft, so a field
     * left out takes its default: {@code type} STANDARD, {@code navVisible} true, {@code navOrder} 0, no SEO.
     */
    public record PageRequest(Long expectedVersion, String slug, String title, Boolean home, PageType type,
                              Boolean navVisible, Integer navOrder, JsonNode seo, JsonNode content,
                              JsonNode translationsSnapshot) {
        PageDraft toDraft() {
            return new PageDraft(slug, title, Boolean.TRUE.equals(home), type == null ? PageType.STANDARD : type,
                    navVisible == null || navVisible, navOrder == null ? 0 : navOrder, seo, content,
                    translationsSnapshot);
        }
    }

    public record VersionRequest(Long expectedVersion) {}

    private final PageService pageService;

    public PageAdminController(PageService pageService) {
        this.pageService = pageService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<PageSummary>>> list() {
        return ResponseEntity.ok(ApiResponse.ok("OK", pageService.list()));
    }

    // The two endpoints that carry documents take the raw body and parse it through PageJson (strict,
    // see there); `consumes` keeps the 415 for other content types that a typed @RequestBody gave.
    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<PageView>> create(@RequestBody(required = false) byte[] body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Seite angelegt",
                pageService.createPage(PageJson.read(body, PageRequest.class).toDraft())));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<PageView>> get(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok("OK", pageService.get(id)));
    }

    @GetMapping("/{id}/revisions")
    public ResponseEntity<ApiResponse<List<RevisionView>>> revisions(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok("OK", pageService.revisions(id)));
    }

    @PutMapping(value = "/{id}/draft", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<PageView>> saveDraft(@PathVariable Long id,
                                                           @RequestBody(required = false) byte[] body) {
        PageRequest request = PageJson.read(body, PageRequest.class);
        PageView saved = pageService.saveDraft(id, versionOf(request.expectedVersion()), request.toDraft());
        return ResponseEntity.ok(ApiResponse.ok("Entwurf gespeichert", saved));
    }

    @PostMapping("/{id}/publish")
    public ResponseEntity<ApiResponse<PageView>> publish(@PathVariable Long id, @RequestBody VersionRequest body) {
        return ResponseEntity.ok(ApiResponse.ok("Seite veröffentlicht",
                pageService.publish(id, versionOf(body == null ? null : body.expectedVersion()))));
    }

    @PostMapping("/{id}/unpublish")
    public ResponseEntity<ApiResponse<PageView>> unpublish(@PathVariable Long id, @RequestBody VersionRequest body) {
        return ResponseEntity.ok(ApiResponse.ok("Veröffentlichung zurückgezogen",
                pageService.unpublish(id, versionOf(body == null ? null : body.expectedVersion()))));
    }

    @PostMapping("/{id}/discard-draft")
    public ResponseEntity<ApiResponse<PageView>> discardDraft(@PathVariable Long id, @RequestBody VersionRequest body) {
        return ResponseEntity.ok(ApiResponse.ok("Entwurf verworfen",
                pageService.discardDraft(id, versionOf(body == null ? null : body.expectedVersion()))));
    }

    @PostMapping("/{id}/revisions/{revisionId}/restore")
    public ResponseEntity<ApiResponse<PageView>> restore(@PathVariable Long id, @PathVariable Long revisionId,
                                                         @RequestBody VersionRequest body) {
        return ResponseEntity.ok(ApiResponse.ok("Revision als Entwurf wiederhergestellt",
                pageService.restore(id, revisionId, versionOf(body == null ? null : body.expectedVersion()))));
    }

    private static long versionOf(Long expectedVersion) {
        if (expectedVersion == null) {
            throw new PageValidationException("Feld 'expectedVersion' fehlt im Request-Body.");
        }
        return expectedVersion;
    }
}
