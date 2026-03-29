package de.creativespace.backend.controller;

import de.creativespace.backend.model.Contact;
import de.creativespace.backend.repository.ContactRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;

@RestController
@RequestMapping("/api/contact")
@CrossOrigin(origins = "http://localhost:3000")
public class ContactController {

    private final ContactRepository contactRepository;

    // Upload-Ordner
    private final String UPLOAD_DIR = "uploads/";

    public ContactController(ContactRepository contactRepository) {
        this.contactRepository = contactRepository;
        // Ordner erstellen falls nicht vorhanden
        try {
            Files.createDirectories(Paths.get(UPLOAD_DIR));
        } catch (IOException e) {
            System.err.println("Upload-Ordner konnte nicht erstellt werden: " + e.getMessage());
        }
    }

    @PostMapping(consumes = "multipart/form-data")
    public ResponseEntity<Map<String, Object>> submitContact(
            @RequestParam("name") String name,
            @RequestParam("email") String email,
            @RequestParam(value = "subject", required = false) String subject,
            @RequestParam("message") String message,
            @RequestParam(value = "files", required = false) List<MultipartFile> files
    ) {
        try {
            Contact contact = new Contact();
            contact.setName(name);
            contact.setEmail(email);
            contact.setSubject(subject);
            contact.setMessage(message);

            // Dateien speichern
            if (files != null && !files.isEmpty()) {
                List<String> savedPaths = new ArrayList<>();

                for (MultipartFile file : files) {
                    if (!file.isEmpty()) {
                        // Eindeutiger Dateiname (UUID)
                        String filename = UUID.randomUUID() + "_" + file.getOriginalFilename();
                        Path targetPath = Paths.get(UPLOAD_DIR + filename);
                        Files.copy(file.getInputStream(), targetPath, StandardCopyOption.REPLACE_EXISTING);
                        savedPaths.add(filename);
                        System.out.println("✅ Datei gespeichert: " + filename);
                    }
                }

                contact.setAttachments(String.join(",", savedPaths));
            }

            Contact saved = contactRepository.save(contact);

            Map<String, Object> response = new HashMap<>();
            response.put("success", true);
            response.put("message", "Nachricht gespeichert!");
            response.put("contactId", saved.getId());
            response.put("attachments", files != null ? files.size() : 0);

            return ResponseEntity.ok(response);

        } catch (Exception e) {
            Map<String, Object> error = new HashMap<>();
            error.put("success", false);
            error.put("error", e.getMessage());
            return ResponseEntity.internalServerError().body(error);
        }
    }

    @GetMapping
    public ResponseEntity<List<Contact>> getAllContacts() {
        return ResponseEntity.ok(contactRepository.findAll());
    }
}