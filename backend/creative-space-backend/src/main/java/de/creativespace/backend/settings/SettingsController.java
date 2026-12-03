package de.creativespace.backend.settings;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.audit.AuditLogService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class SettingsController {

    private static final Logger log = LoggerFactory.getLogger(SettingsController.class);

    private final SettingsService settingsService;
    private final AuditLogService auditLogService;

    public SettingsController(SettingsService settingsService, AuditLogService auditLogService) {
        this.settingsService = settingsService;
        this.auditLogService = auditLogService;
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
        Map<String, String> settings = settingsService.toMap("SYSTEM");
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

    /**
     * Einzelnen Wert aktualisieren. PUT /api/admin/settings/{key}
     * Body kann optional "version" enthalten (zuletzt gelesene Version) für Optimistic-Locking –
     * z. B. der Page Builder, der seinen Block-Blob darüber speichert. Ohne "version" bleibt das
     * Verhalten ein unbedingtes Schreiben wie bisher.
     */
    @PutMapping("/api/admin/settings/{key}")
    public ResponseEntity<ApiResponse<AppSetting>> update(
            @PathVariable String key,
            @RequestBody Map<String, String> body) {
        if (!body.containsKey("value")) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Feld 'value' fehlt im Request-Body"));
        }
        String oldValue = settingsService.getOrNull(key);
        String newValue = body.get("value");
        AppSetting updated;
        try {
            updated = body.containsKey("version")
                    ? settingsService.set(key, newValue, Long.valueOf(body.get("version")))
                    : settingsService.set(key, newValue);
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Feld 'version' muss eine Zahl sein"));
        } catch (OptimisticLockingFailureException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(
                    "Einstellung wurde zwischenzeitlich von einer anderen Sitzung geändert. Bitte neu laden und erneut versuchen."));
        }
        try {
            auditLogService.log("SETTING_UPDATE", "SETTING", key, "Setting aktualisiert", oldValue, newValue);
        } catch (Exception e) {
            log.warn("Audit-Log für SETTING_UPDATE (key={}) fehlgeschlagen, Setting wurde trotzdem gespeichert", key, e);
        }
        return ResponseEntity.ok(ApiResponse.ok("Einstellung aktualisiert", updated));
    }

    @PostMapping("/api/admin/settings/{key}/draft")
    public ResponseEntity<ApiResponse<AppSetting>> saveDraft(
            @PathVariable String key,
            @RequestBody Map<String, String> body) {
        if (!body.containsKey("value")) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Feld 'value' fehlt im Request-Body"));
        }
        AppSetting draft = settingsService.saveDraft(key, body.get("value"));
        auditLogService.log("SETTING_DRAFT_SAVE", "SETTING", key, "Draft gespeichert");
        return ResponseEntity.ok(ApiResponse.ok("Draft gespeichert", draft));
    }

    @GetMapping("/api/admin/settings/{key}/draft")
    public ResponseEntity<ApiResponse<Map<String, String>>> getDraft(@PathVariable String key) {
        String value = settingsService.getDraft(key);
        return ResponseEntity.ok(ApiResponse.ok("OK", Map.of("key", key, "value", value == null ? "" : value)));
    }

    @PostMapping("/api/admin/settings/{key}/publish")
    public ResponseEntity<ApiResponse<AppSetting>> publishDraft(@PathVariable String key) {
        try {
            AppSetting published = settingsService.publishDraft(key);
            auditLogService.log("SETTING_PUBLISH", "SETTING", key, "Draft veröffentlicht");
            return ResponseEntity.ok(ApiResponse.ok("Draft veröffentlicht", published));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(ApiResponse.error(e.getMessage()));
        }
    }
}
