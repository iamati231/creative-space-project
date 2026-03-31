package de.creativespace.backend.contact;

import de.creativespace.backend.config.AppProperties;
import de.creativespace.backend.notification.MailService;
import de.creativespace.backend.settings.SettingsService;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.*;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ContactService {

    private final ContactRepository contactRepository;
    private final AppProperties appProperties;
    private final MailService mailService;
    private final SettingsService settingsService;

    public ContactService(ContactRepository contactRepository,
                          AppProperties appProperties,
                          MailService mailService,
                          SettingsService settingsService) {
        this.contactRepository = contactRepository;
        this.appProperties = appProperties;
        this.mailService = mailService;
        this.settingsService = settingsService;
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
            validateAttachments(files);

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
        mailService.sendContactNotification(saved);
        return saved;
    }

    private void validateAttachments(List<MultipartFile> files) {
        boolean uploadEnabled = getBoolean("feature.contact.upload.enabled", true);
        if (!uploadEnabled && files.stream().anyMatch(f -> f != null && !f.isEmpty())) {
            throw new IllegalArgumentException("Datei-Upload ist derzeit deaktiviert.");
        }

        int maxFiles = getInt("contact.max.files", 5);
        int maxFileSizeMb = getInt("contact.max.file.size.mb", 10);
        long maxBytes = maxFileSizeMb * 1024L * 1024L;

        Set<String> allowedTypes = Arrays.stream(settingsService.get("contact.allowed.types", "pdf,doc,docx,png,jpg,jpeg,zip").split(","))
                .map(String::trim)
                .map(String::toLowerCase)
                .filter(s -> !s.isBlank())
                .collect(Collectors.toSet());

        long nonEmptyCount = files.stream().filter(f -> f != null && !f.isEmpty()).count();
        if (nonEmptyCount > maxFiles) {
            throw new IllegalArgumentException("Maximal " + maxFiles + " Dateien erlaubt.");
        }

        for (MultipartFile file : files) {
            if (file == null || file.isEmpty()) continue;

            if (file.getSize() > maxBytes) {
                throw new IllegalArgumentException("Datei \"" + file.getOriginalFilename() + "\" überschreitet das Limit von " + maxFileSizeMb + " MB.");
            }

            String ext = extractExtension(file.getOriginalFilename());
            if (ext == null || !allowedTypes.contains(ext.toLowerCase())) {
                throw new IllegalArgumentException("Dateityp nicht erlaubt: " + file.getOriginalFilename());
            }
        }
    }

    private String extractExtension(String filename) {
        if (filename == null) return null;
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) return null;
        return filename.substring(dot + 1);
    }

    private int getInt(String key, int fallback) {
        try {
            return Integer.parseInt(settingsService.get(key, String.valueOf(fallback)));
        } catch (Exception e) {
            return fallback;
        }
    }

    private boolean getBoolean(String key, boolean fallback) {
        String value = settingsService.get(key, String.valueOf(fallback));
        return "true".equalsIgnoreCase(value);
    }

    public List<Contact> findAll() {
        return contactRepository.findAll();
    }

    public List<Contact> findAllDesc() {
        return contactRepository.findAllByOrderByCreatedAtDesc();
    }

    public void markAsRead(Long id) {
        contactRepository.findById(id).ifPresent(c -> {
            c.setRead(true);
            contactRepository.save(c);
        });
    }

    public void deleteById(Long id) {
        contactRepository.deleteById(id);
    }
}
