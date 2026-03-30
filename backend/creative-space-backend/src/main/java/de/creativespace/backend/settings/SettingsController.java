package de.creativespace.backend.settings;

import de.creativespace.backend.common.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class SettingsController {

    private final SettingsService settingsService;

    public SettingsController(SettingsService settingsService) {
        this.settingsService = settingsService;
    }

    /**
     * Öffentliche UI-Settings für das Frontend (nur nicht-sensitive Kategorien).
     * GET /api/public/settings/ui
     */
    @GetMapping("/api/public/settings/ui")
    public ResponseEntity<ApiResponse<Map<String, Map<String, String>>>> getUiSettings() {
        Map<String, Map<String, String>> result = Map.of(
                "system",   settingsService.toMap("SYSTEM"),
                "feature",  settingsService.toMap("FEATURE"),
                "contact",  settingsService.toMap("CONTACT"),
                "branding", settingsService.toMap("BRANDING")
        );
        return ResponseEntity.ok(ApiResponse.ok("OK", result));
    }

    /**
     * Alle Content-Texte für das Frontend (flache Key→Value-Map).
     * GET /api/public/content?lang=de
     * 
     * Lädt Content aus CONTENT Settings, merged mit Translations für die gewählte Sprache
     */
    @GetMapping("/api/public/content")
    public ResponseEntity<ApiResponse<Map<String, String>>> getContent(
            @RequestParam(defaultValue = "de") String lang) {
        Map<String, String> content = settingsService.getContentWithTranslations(lang);
        return ResponseEntity.ok(ApiResponse.ok("OK", content));
    }
    
    /**
     * Branding Settings (Logo, Favicon, Colors) für das Frontend.
     * GET /api/public/branding
     */
    @GetMapping("/api/public/branding")
    public ResponseEntity<ApiResponse<Map<String, String>>> getBranding() {
        Map<String, String> branding = settingsService.toMap("BRANDING");
        return ResponseEntity.ok(ApiResponse.ok("OK", branding));
    }
    
    /**
     * General Settings (Site Title, Description, Email) für das Frontend.
     * GET /api/public/settings
     */
    @GetMapping("/api/public/settings")
    public ResponseEntity<ApiResponse<Map<String, String>>> getSettings() {
        Map<String, String> settings = settingsService.toMap("SETTINGS");
        return ResponseEntity.ok(ApiResponse.ok("OK", settings));
    }

    // ── Admin-Endpunkte (TODO: Spring Security – Zugriff auf ROLE_ADMIN beschränken) ──

    /** Alle Settings lesen. GET /api/admin/settings */
    @GetMapping("/api/admin/settings")
    public ResponseEntity<ApiResponse<List<AppSetting>>> getAll() {
        return ResponseEntity.ok(ApiResponse.ok("OK", settingsService.findAll()));
    }

    /** Settings nach Kategorie filtern. GET /api/admin/settings/category/MAIL */
    @GetMapping("/api/admin/settings/category/{category}")
    public ResponseEntity<ApiResponse<List<AppSetting>>> getByCategory(@PathVariable String category) {
        return ResponseEntity.ok(ApiResponse.ok("OK", settingsService.findByCategory(category.toUpperCase())));
    }

    /** Einzelnen Wert aktualisieren. PUT /api/admin/settings/{key} */
    @PutMapping("/api/admin/settings/{key}")
    public ResponseEntity<ApiResponse<AppSetting>> update(
            @PathVariable String key,
            @RequestBody Map<String, String> body) {
        if (!body.containsKey("value")) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Feld 'value' fehlt im Request-Body"));
        }
        AppSetting updated = settingsService.set(key, body.get("value"));
        return ResponseEntity.ok(ApiResponse.ok("Einstellung aktualisiert", updated));
    }
}
