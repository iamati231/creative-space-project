package de.creativespace.backend.contact;

import de.creativespace.backend.config.AppProperties;
import de.creativespace.backend.notification.MailService;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.*;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class ContactService {

    private final ContactRepository contactRepository;
    private final AppProperties appProperties;
    private final MailService mailService;

    public ContactService(ContactRepository contactRepository,
                          AppProperties appProperties,
                          MailService mailService) {
        this.contactRepository = contactRepository;
        this.appProperties = appProperties;
        this.mailService = mailService;
        initUploadDir();
    }

    private void initUploadDir() {
        try {
            Files.createDirectories(Paths.get(appProperties.getUploadDir()));
        } catch (IOException e) {
            throw new IllegalStateException("Upload-Verzeichnis konnte nicht erstellt werden: " + appProperties.getUploadDir(), e);
        }
    }

    public Contact save(String name, String email, String subject, String message, List<MultipartFile> files) throws IOException {
        Contact contact = new Contact();
        contact.setName(name);
        contact.setEmail(email);
        contact.setSubject(subject);
        contact.setMessage(message);

        if (files != null && !files.isEmpty()) {
            List<String> savedPaths = new ArrayList<>();
            for (MultipartFile file : files) {
                if (!file.isEmpty()) {
                    String filename = UUID.randomUUID() + "_" + file.getOriginalFilename();
                    Path targetPath = Paths.get(appProperties.getUploadDir()).resolve(filename);
                    Files.copy(file.getInputStream(), targetPath, StandardCopyOption.REPLACE_EXISTING);
                    savedPaths.add(filename);
                }
            }
            contact.setAttachments(String.join(",", savedPaths));
        }

        Contact saved = contactRepository.save(contact);

        // E-Mail-Versand – Fehler blockieren nicht die API-Antwort
        mailService.sendContactNotification(saved);

        return saved;
    }

    public List<Contact> findAll() {
        return contactRepository.findAll();
    }
}
