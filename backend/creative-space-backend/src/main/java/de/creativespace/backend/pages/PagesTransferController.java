package de.creativespace.backend.pages;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.pages.PageService.PageValidationException;
import de.creativespace.backend.pages.PagesTransfer.ImportResult;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

import java.time.LocalDate;

/**
 * Export and import of all pages (#33), for the rollback after the cutover and for moving content between
 * environments. ROLE_ADMIN is enforced globally for {@code /api/admin/**} in SecurityConfig. The export is the
 * bare document (what a file should hold), the import takes that same document as its body.
 */
@RestController
@RequestMapping("/api/admin/pages")
public class PagesTransferController {

    private final PagesTransfer transfer;

    public PagesTransferController(PagesTransfer transfer) {
        this.transfer = transfer;
    }

    @GetMapping("/export")
    public ResponseEntity<JsonNode> export() {
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("pages-export-" + LocalDate.now() + ".json").build().toString())
                .body(transfer.export());
    }

    /**
     * Without {@code mode} the page tables must be empty (409 otherwise); {@code mode=REPLACE} empties them
     * first. A document that is not a consistent export is answered with 422 and changes nothing.
     */
    @PostMapping(value = "/import", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<ImportResult>> importPages(@RequestParam(required = false) String mode,
                                                                 @RequestBody(required = false) byte[] body) {
        if (mode != null && !"REPLACE".equals(mode)) {
            throw new PageValidationException("'mode' darf nur REPLACE sein (oder fehlen).");
        }
        ImportResult result = transfer.importDocument(PageJson.readTree(body), mode != null);
        return ResponseEntity.ok(ApiResponse.ok("Seiten importiert", result));
    }
}
