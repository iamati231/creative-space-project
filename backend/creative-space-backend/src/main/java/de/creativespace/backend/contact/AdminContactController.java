package de.creativespace.backend.contact;

import de.creativespace.backend.common.ApiResponse;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

import java.util.List;

@RestController
@RequestMapping("/api/admin/contacts")
public class AdminContactController {

    private final ContactService contactService;

    public AdminContactController(ContactService contactService) {
        this.contactService = contactService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<Contact>>> getAll() {
        return ResponseEntity.ok(ApiResponse.ok("OK", contactService.findAllDesc()));
    }

    @PutMapping("/{id}/read")
    public ResponseEntity<ApiResponse<Void>> markRead(@PathVariable Long id) {
        contactService.markAsRead(id);
        return ResponseEntity.ok(ApiResponse.ok("Gelesen markiert", null));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        contactService.deleteById(id);
        return ResponseEntity.ok(ApiResponse.ok("Gelöscht", null));
    }

    @GetMapping("/{id}/attachments/{filename:.+}")
    public ResponseEntity<Resource> downloadAttachment(@PathVariable Long id, @PathVariable String filename) {
        try {
            Resource resource = contactService.loadAttachmentForContact(id, filename);
            boolean clean = contactService.isAttachmentClean(resource);
            if (!clean) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Datei wurde vom Virenscanner blockiert");
            }

            String safeFilename = URLEncoder.encode(filename, StandardCharsets.UTF_8).replace("+", "%20");
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(safeFilename).build().toString())
                    .contentType(MediaType.APPLICATION_OCTET_STREAM)
                    .body(resource);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, e.getMessage());
        } catch (IllegalStateException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, e.getMessage());
        }
    }
}
