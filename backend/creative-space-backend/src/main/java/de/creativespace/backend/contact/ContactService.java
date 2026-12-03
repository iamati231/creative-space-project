package de.creativespace.backend.contact;

import de.creativespace.backend.config.AppProperties;
import de.creativespace.backend.notification.MailService;
import de.creativespace.backend.settings.SettingsService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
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
import java.util.stream.Stream;

@Service
public class ContactService {

    private final ContactRepository contactRepository;
    private final AppProperties appProperties;
    private final MailService mailService;
    private final SettingsService settingsService;
    private static final ObjectMapper objectMapper = new ObjectMapper();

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
            contact.setAttachments(writeAttachments(savedPaths));
        }

        Contact saved = contactRepository.save(contact);
        if (!mailService.sendContactNotification(saved)) {
            saved.setNotificationFailed(true);
            contactRepository.save(saved);
        }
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
        List<Contact> contacts = contactRepository.findAll();
        contacts.forEach(this::normalizeAttachmentsForApi);
        return contacts;
    }

    public List<Contact> findAllDesc() {
        List<Contact> contacts = contactRepository.findTop200ByOrderByCreatedAtDesc();
        contacts.forEach(this::normalizeAttachmentsForApi);
        return contacts;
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

    public Resource loadAttachmentForContact(Long contactId, String filename) {
        Contact contact = contactRepository.findById(contactId)
                .orElseThrow(() -> new IllegalArgumentException("Kontakt nicht gefunden"));

        List<String> attachments = parseAttachments(contact.getAttachments(), Paths.get(appProperties.getUploadDir()));
        if (!attachments.contains(filename)) {
            throw new IllegalArgumentException("Anhang gehört nicht zu diesem Kontakt");
        }

        try {
            Path root = Paths.get(appProperties.getUploadDir()).toAbsolutePath().normalize();
            Path filePath = root.resolve(filename).normalize();
            if (!filePath.startsWith(root)) {
                throw new IllegalArgumentException("Ungültiger Dateiname");
            }

            Resource resource = new UrlResource(filePath.toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new IllegalArgumentException("Datei nicht gefunden");
            }
            return resource;
        } catch (Exception e) {
            throw new IllegalArgumentException("Datei nicht gefunden");
        }
    }

    public boolean isAttachmentClean(Resource resource) {
        Path filePath;
        try {
            filePath = Paths.get(resource.getURI());
        } catch (Exception e) {
            throw new IllegalStateException("Datei konnte nicht geprüft werden");
        }

        if (!isCommandAvailable("clamscan")) {
            // Fail closed: ohne Scanner-Engine gilt die Datei NICHT als geprüft/sauber.
            return false;
        }

        ProcessBuilder pb = new ProcessBuilder("clamscan", "--no-summary", filePath.toString());
        pb.redirectErrorStream(true);
        try {
            Process process = pb.start();
            int exit = process.waitFor();
            if (exit == 0) return true;  // clean
            if (exit == 1) return false; // infected
            throw new IllegalStateException("Virenscanner konnte Datei nicht prüfen");
        } catch (Exception e) {
            throw new IllegalStateException("Virenscanner-Fehler");
        }
    }

    private boolean isCommandAvailable(String command) {
        String checker = System.getProperty("os.name", "").toLowerCase().contains("win") ? "where" : "which";
        ProcessBuilder pb = new ProcessBuilder(checker, command);
        try {
            Process process = pb.start();
            return process.waitFor() == 0;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * JSON-aware attachment parsing, shared with MailService so both read the same stored format.
     */
    public static List<String> parseAttachments(String rawAttachments, Path uploadDir) {
        if (rawAttachments == null || rawAttachments.isBlank()) return List.of();
        String trimmed = rawAttachments.trim();

        // Neues Format: JSON-Array
        if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            try {
                List<String> parsed = objectMapper.readValue(trimmed, new TypeReference<>() {});
                return parsed.stream().map(String::trim).filter(s -> !s.isBlank()).toList();
            } catch (Exception ignored) {}
        }

        // Legacy-Format: komma-separiert (ggf. mit Kommas im Dateinamen)
        return parseLegacyCommaSeparated(trimmed, uploadDir);
    }

    private static List<String> parseLegacyCommaSeparated(String rawAttachments, Path uploadDir) {
        Path root = uploadDir.toAbsolutePath().normalize();
        String[] parts = Stream.of(rawAttachments.split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .toArray(String[]::new);

        if (parts.length == 0) return List.of();
        if (parts.length == 1) return List.of(parts[0]);

        List<String> merged = new ArrayList<>();
        String current = parts[0];

        for (int i = 1; i < parts.length; i++) {
            String next = parts[i];
            Path currentPath = root.resolve(current).normalize();
            if (Files.exists(currentPath)) {
                merged.add(current);
                current = next;
            } else {
                current = current + "," + next;
            }
        }
        merged.add(current);
        return merged;
    }

    private void normalizeAttachmentsForApi(Contact contact) {
        List<String> parsed = parseAttachments(contact.getAttachments(), Paths.get(appProperties.getUploadDir()));
        contact.setAttachments(writeAttachments(parsed));
    }

    private String writeAttachments(List<String> attachments) {
        if (attachments == null || attachments.isEmpty()) return "";
        try {
            return objectMapper.writeValueAsString(attachments);
        } catch (Exception e) {
            return String.join(",", attachments);
        }
    }
}
