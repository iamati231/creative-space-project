package de.creativespace.backend.contact;

import de.creativespace.backend.common.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;

@RestController
@RequestMapping("/api/contact")
public class ContactController {

    private final ContactService contactService;

    public ContactController(ContactService contactService) {
        this.contactService = contactService;
    }

    @PostMapping(consumes = "multipart/form-data")
    public ResponseEntity<ApiResponse<Long>> submitContact(
            @RequestParam("name") String name,
            @RequestParam("email") String email,
            @RequestParam(value = "subject", required = false) String subject,
            @RequestParam("message") String message,
            @RequestParam(value = "files", required = false) List<MultipartFile> files
    ) throws IOException {
        try {
            Contact saved = contactService.save(name, email, subject, message, files);
            return ResponseEntity.ok(ApiResponse.ok("Nachricht gespeichert!", saved.getId()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(ApiResponse.error(e.getMessage()));
        }
    }
}
