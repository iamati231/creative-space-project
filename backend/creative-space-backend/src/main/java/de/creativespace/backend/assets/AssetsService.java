package de.creativespace.backend.assets;

import de.creativespace.backend.config.AppProperties;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import java.util.UUID;

@Service
public class AssetsService {

    // Erlaubte Bild-Endungen; SVG bewusst ausgeschlossen (stored-XSS, da öffentlich & unauthentifiziert als image/svg+xml inline ausgeliefert)
    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico");

    private final Path uploadPath;

    public AssetsService(AppProperties appProperties) {
        this.uploadPath = Paths.get(appProperties.getUploadDir()).toAbsolutePath().normalize();
        try {
            Files.createDirectories(this.uploadPath);
        } catch (IOException e) {
            throw new RuntimeException("Upload-Verzeichnis konnte nicht erstellt werden: " + uploadPath, e);
        }
    }

    /**
     * Speichert eine hochgeladene Datei und gibt den Dateinamen zurück.
     * Der Dateiname wird zufällig generiert, um Kollisionen zu vermeiden.
     */
    public String store(MultipartFile file) throws IOException {
        String originalFilename = StringUtils.cleanPath(file.getOriginalFilename());
        
        // Validierung
        if (originalFilename.contains("..")) {
            throw new IllegalArgumentException("Dateiname enthält ungültige Zeichen: " + originalFilename);
        }
        if (file.isEmpty()) {
            throw new IllegalArgumentException("Datei ist leer");
        }

        // Dateiendung extrahieren
        String extension = "";
        int dotIndex = originalFilename.lastIndexOf('.');
        if (dotIndex > 0) {
            extension = originalFilename.substring(dotIndex);
        }

        if (!ALLOWED_EXTENSIONS.contains(extension.toLowerCase())) {
            throw new IllegalArgumentException("Dateityp nicht erlaubt: " + originalFilename);
        }

        // Eindeutiger Dateiname
        String storedFilename = UUID.randomUUID().toString() + extension;
        Path targetLocation = this.uploadPath.resolve(storedFilename);
        
        Files.copy(file.getInputStream(), targetLocation, StandardCopyOption.REPLACE_EXISTING);
        
        return storedFilename;
    }

    /**
     * Lädt eine Datei als Resource.
     */
    public Resource loadAsResource(String filename) throws IOException {
        try {
            Path file = uploadPath.resolve(filename).normalize();
            if (!file.startsWith(uploadPath)) {
                throw new IOException("Datei nicht gefunden: " + filename);
            }
            Resource resource = new UrlResource(file.toUri());
            
            if (resource.exists() && resource.isReadable()) {
                return resource;
            } else {
                throw new IOException("Datei nicht gefunden oder nicht lesbar: " + filename);
            }
        } catch (MalformedURLException e) {
            throw new IOException("Datei nicht gefunden: " + filename, e);
        }
    }

    /**
     * Löscht eine Datei.
     */
    public void delete(String filename) throws IOException {
        Path file = uploadPath.resolve(filename).normalize();
        if (!file.startsWith(uploadPath)) {
            throw new IOException("Ungültiger Dateiname: " + filename);
        }
        Files.deleteIfExists(file);
    }

    public List<AssetInfo> listAll() throws IOException {
        try (Stream<Path> stream = Files.list(uploadPath)) {
            return stream
                    .filter(Files::isRegularFile)
                    .map(path -> {
                        try {
                            long size = Files.size(path);
                            FileTime modified = Files.getLastModifiedTime(path);
                            return new AssetInfo(path.getFileName().toString(), size, modified.toMillis());
                        } catch (IOException e) {
                            return null;
                        }
                    })
                    .filter(v -> v != null)
                    .sorted(Comparator.comparingLong(AssetInfo::modifiedAt).reversed())
                    .toList();
        }
    }

    public record AssetInfo(String filename, long size, long modifiedAt) {}
}
