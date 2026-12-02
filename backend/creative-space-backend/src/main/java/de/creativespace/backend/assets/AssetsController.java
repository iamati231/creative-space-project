package de.creativespace.backend.assets;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.audit.AuditLogService;
import de.creativespace.backend.settings.SettingsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;

@RestController
public class AssetsController {

    private static final Logger log = LoggerFactory.getLogger(AssetsController.class);

    private final AssetsService assetsService;
    private final SettingsService settingsService;
    private final AuditLogService auditLogService;

    public AssetsController(AssetsService assetsService, SettingsService settingsService, AuditLogService auditLogService) {
        this.assetsService = assetsService;
        this.settingsService = settingsService;
        this.auditLogService = auditLogService;
    }

    /**
     * Öffentlicher Endpunkt zum Abrufen von Assets (Logo, Favicon, etc.).
     * GET /api/public/assets/{filename}
     */
    @GetMapping("/api/public/assets/{filename:.+}")
    public ResponseEntity<Resource> getAsset(@PathVariable String filename) {
        try {
            Resource resource = assetsService.loadAsResource(filename);
            
            // Content-Type bestimmen
            String contentType = determineContentType(filename);
            
            return ResponseEntity.ok()
                    .contentType(MediaType.parseMediaType(contentType))
                    .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + filename + "\"")
                    .body(resource);
        } catch (IOException e) {
            return ResponseEntity.notFound().build();
        }
    }

    /**
     * Admin-Endpunkt zum Hochladen von Assets.
     * POST /api/admin/assets/upload
     * 
     * Request Body: multipart/form-data
     * - file: Die hochzuladende Datei
     * - type: "logo" oder "favicon" (optional, für automatische Settings-Aktualisierung)
     */
    @PostMapping("/api/admin/assets/upload")
    public ResponseEntity<ApiResponse<Map<String, String>>> uploadAsset(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "type", required = false) String type) {
        
        try {
            // Datei speichern
            String filename = assetsService.store(file);
            String url = "/api/public/assets/" + filename;
            
            // Optional: Settings automatisch aktualisieren
            if (type != null) {
                switch (type.toLowerCase()) {
                    case "logo":
                        settingsService.set("branding.logoUrl", url);
                        break;
                    case "favicon":
                        settingsService.set("branding.faviconUrl", url);
                        break;
                }
            }
            try {
                auditLogService.log("ASSET_UPLOAD", "ASSET", filename, "Asset hochgeladen");
            } catch (Exception e) {
                log.warn("Audit-Log für ASSET_UPLOAD (filename={}) fehlgeschlagen, Upload war trotzdem erfolgreich", filename, e);
            }

            return ResponseEntity.ok(ApiResponse.ok(
                "Datei erfolgreich hochgeladen",
                Map.of("filename", filename, "url", url)
            ));
            
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(ApiResponse.error(e.getMessage()));
        } catch (IOException e) {
            return ResponseEntity.internalServerError().body(ApiResponse.error("Upload fehlgeschlagen: " + e.getMessage()));
        }
    }

    /**
     * Admin-Endpunkt zum Löschen von Assets.
     * DELETE /api/admin/assets/{filename}
     */
    @DeleteMapping("/api/admin/assets/{filename}")
    public ResponseEntity<ApiResponse<Void>> deleteAsset(@PathVariable String filename) {
        try {
            assetsService.delete(filename);
            try {
                auditLogService.log("ASSET_DELETE", "ASSET", filename, "Asset gelöscht");
            } catch (Exception e) {
                log.warn("Audit-Log für ASSET_DELETE (filename={}) fehlgeschlagen, Löschung war trotzdem erfolgreich", filename, e);
            }
            return ResponseEntity.ok(ApiResponse.ok("Datei erfolgreich gelöscht", null));
        } catch (IOException e) {
            return ResponseEntity.internalServerError().body(ApiResponse.error("Löschen fehlgeschlagen"));
        }
    }

    @GetMapping("/api/admin/assets")
    public ResponseEntity<ApiResponse<java.util.List<java.util.Map<String, Object>>>> listAssets() {
        try {
            var assets = assetsService.listAll().stream()
                    .map(a -> Map.<String, Object>of(
                            "filename", a.filename(),
                            "size", a.size(),
                            "modifiedAt", a.modifiedAt(),
                            "url", "/api/public/assets/" + a.filename()
                    ))
                    .toList();
            return ResponseEntity.ok(ApiResponse.ok("OK", assets));
        } catch (IOException e) {
            return ResponseEntity.internalServerError().body(ApiResponse.error("Assets konnten nicht geladen werden"));
        }
    }

    /**
     * Admin-Endpunkt zum Löschen nach Asset-Typ inkl. Reset des verknüpften Settings.
     * DELETE /api/admin/assets/by-type/{type}
     */
    @DeleteMapping("/api/admin/assets/by-type/{type}")
    public ResponseEntity<ApiResponse<Void>> deleteAssetByType(@PathVariable String type) {
        String key;
        switch (type.toLowerCase()) {
            case "logo":
                key = "branding.logoUrl";
                break;
            case "favicon":
                key = "branding.faviconUrl";
                break;
            default:
                return ResponseEntity.badRequest().body(ApiResponse.error("Ungültiger Typ. Erlaubt: logo, favicon"));
        }

        String currentUrl = settingsService.getOrNull(key);
        if (currentUrl != null && !currentUrl.isBlank()) {
            String filename = extractFilename(currentUrl);
            if (filename != null && !filename.isBlank()) {
                try {
                    assetsService.delete(filename);
                } catch (IOException ignored) {
                    // Datei könnte bereits fehlen; Setting wird trotzdem zurückgesetzt
                }
            }
        }

        settingsService.set(key, "");
        return ResponseEntity.ok(ApiResponse.ok("Asset entfernt und Setting zurückgesetzt", null));
    }

    // ── Hilfsmethoden ─────────────────────────────────────────────────────────

    private String determineContentType(String filename) {
        String lower = filename.toLowerCase();
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".webp")) return "image/webp";
        return "application/octet-stream";
    }

    private String extractFilename(String url) {
        int queryIndex = url.indexOf('?');
        String normalized = queryIndex >= 0 ? url.substring(0, queryIndex) : url;
        int slashIndex = normalized.lastIndexOf('/');
        if (slashIndex < 0 || slashIndex == normalized.length() - 1) {
            return null;
        }
        return normalized.substring(slashIndex + 1);
    }
}
