package de.creativespace.backend.settings;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.common.UrlSafety;
import de.creativespace.backend.audit.AuditLogService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

@RestController
public class SettingsController {

    private static final Logger log = LoggerFactory.getLogger(SettingsController.class);

    private final SettingsService settingsService;
    private final AuditLogService auditLogService;
    private final LegacyWriteLock legacyWriteLock;
    private final CutoverGate cutoverGate;
    private final UrlSafetyAudit urlSafetyAudit;

    public SettingsController(SettingsService settingsService, AuditLogService auditLogService,
                              LegacyWriteLock legacyWriteLock, CutoverGate cutoverGate, UrlSafetyAudit urlSafetyAudit) {
        this.settingsService = settingsService;
        this.auditLogService = auditLogService;
        this.legacyWriteLock = legacyWriteLock;
        this.cutoverGate = cutoverGate;
        this.urlSafetyAudit = urlSafetyAudit;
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

    // ── Admin-Endpunkte (ROLE_ADMIN enforced globally via SecurityConfig.java) ──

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
    /**
     * Stored values (settings, drafts, translations) whose URLs the site does not render. Read-only: nothing is
     * changed or deleted. GET /api/admin/settings/url-audit
     */
    @GetMapping("/api/admin/settings/url-audit")
    public ResponseEntity<ApiResponse<List<UrlSafetyAudit.Finding>>> urlAudit() {
        return ResponseEntity.ok(ApiResponse.ok("OK", urlSafetyAudit.scan()));
    }

    @PutMapping("/api/admin/settings/{key}")
    public ResponseEntity<ApiResponse<AppSetting>> update(
            @PathVariable String key,
            @RequestBody Map<String, String> body) {
        if (legacyWriteLock.blocks(key)) {
            return legacyWriteLock.refusal();
        }
        if (!body.containsKey("value")) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Feld 'value' fehlt im Request-Body"));
        }
        String oldValue = settingsService.getOrNull(key);
        String newValue = body.get("value");
        String validationError = validateValue(key, newValue);
        if (validationError != null) {
            return ResponseEntity.badRequest().body(ApiResponse.error(validationError));
        }
        guardCutover(key, newValue);
        AppSetting updated;
        try {
            updated = legacyWriteLock.write(key, () -> body.containsKey("version")
                    ? settingsService.set(key, newValue, Long.valueOf(body.get("version")))
                    : settingsService.set(key, newValue));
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

    private static final Set<String> COLOR_MODE_VALUES = Set.of("light", "dark", "auto");
    private static final Set<String> THEME_MODE_VALUES = Set.of("preset", "custom");
    private static final Set<String> LAYOUT_VARIANT_VALUES = Set.of("comfortable", "compact", "spacious");
    private static final Set<String> SHADOW_STRENGTH_VALUES = Set.of("soft", "medium", "strong");
    private static final Pattern HEX_COLOR = Pattern.compile("^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$");

    /** Validierung an der API-Grenze für bekannte Hex-Farb- und Enum-Keys; andere Keys (Fonts, Spacing, JSON-Blobs) bleiben ungeprüft. Gilt für Einzel- und Bulk-Updates. */
    private String validateValue(String key, String value) {
        if (value == null) {
            return "Wert für '" + key + "' fehlt";
        }
        String urlError = UrlSafety.firstError(key, UrlSafety.inSetting(key, value));
        if (urlError != null) {
            return urlError;
        }
        if (key.endsWith("colorMode")) {
            return COLOR_MODE_VALUES.contains(value) ? null : "Ungültiger Wert für '" + key + "': erwartet light|dark|auto";
        }
        if (key.endsWith("theme.mode")) {
            return THEME_MODE_VALUES.contains(value) ? null : "Ungültiger Wert für '" + key + "': erwartet preset|custom";
        }
        if (key.endsWith("layoutVariant")) {
            return LAYOUT_VARIANT_VALUES.contains(value) ? null : "Ungültiger Wert für '" + key + "': erwartet comfortable|compact|spacious";
        }
        if (key.endsWith("shadowStrength")) {
            return SHADOW_STRENGTH_VALUES.contains(value) ? null : "Ungültiger Wert für '" + key + "': erwartet soft|medium|strong";
        }
        if (key.endsWith("Color") || key.endsWith("ColorDark")) {
            return value.isEmpty() || HEX_COLOR.matcher(value).matches() ? null : "Ungültiger Hex-Farbwert für '" + key + "'";
        }
        return null;
    }

    /**
     * Mehrere Settings atomar aktualisieren (alles oder nichts). PUT /api/admin/settings/bulk
     * Body: { "key1": {"value": "...", "expectedVersion": 3}, "key2": {"value": "..."} }
     * expectedVersion ist optional; wird sie mitgeschickt und ist sie nicht mehr aktuell, rollt
     * die gesamte Transaktion zurück (409, mit Angabe des kollidierten Keys).
     */
    @PutMapping("/api/admin/settings/bulk")
    public ResponseEntity<ApiResponse<Map<String, AppSetting>>> updateBulk(
            @RequestBody Map<String, SettingsService.SettingUpdate> updates) {
        if (updates == null || updates.isEmpty()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Keine Settings zum Aktualisieren übergeben"));
        }
        if (legacyWriteLock.blocksAny(updates.keySet())) {
            return legacyWriteLock.refusal();
        }
        for (Map.Entry<String, SettingsService.SettingUpdate> entry : updates.entrySet()) {
            if (entry.getKey() == null || entry.getKey().isBlank()) {
                return ResponseEntity.badRequest().body(ApiResponse.error("Leerer Key ist nicht erlaubt"));
            }
            String error = validateValue(entry.getKey(), entry.getValue() == null ? null : entry.getValue().value());
            if (error != null) {
                return ResponseEntity.badRequest().body(ApiResponse.error(error));
            }
        }
        updates.forEach((key, update) -> guardCutover(key, update.value()));

        Map<String, AppSetting> updated;
        try {
            updated = legacyWriteLock.writeAll(updates.keySet(), () -> settingsService.setAll(updates));
        } catch (ObjectOptimisticLockingFailureException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(
                    "Einstellung '" + e.getIdentifier() + "' wurde zwischenzeitlich von einer anderen Sitzung geändert. Bitte neu laden und erneut versuchen."));
        }
        try {
            String keysJoined = String.join(",", updates.keySet());
            // entity_id ist VARCHAR(255) - ein vollständiger Preset-Apply überschreitet das leicht.
            String entityId = keysJoined.length() > 255 ? keysJoined.substring(0, 252) + "..." : keysJoined;
            auditLogService.log("SETTING_BULK_UPDATE", "SETTING", entityId,
                    updates.size() + " Settings per Bulk-Update aktualisiert");
        } catch (Exception e) {
            log.warn("Audit-Log für SETTING_BULK_UPDATE fehlgeschlagen, Settings wurden trotzdem gespeichert", e);
        }
        return ResponseEntity.ok(ApiResponse.ok("Settings aktualisiert", updated));
    }

    @PostMapping("/api/admin/settings/{key}/draft")
    public ResponseEntity<ApiResponse<AppSetting>> saveDraft(
            @PathVariable String key,
            @RequestBody Map<String, String> body) {
        if (legacyWriteLock.blocks(key)) {
            return legacyWriteLock.refusal();
        }
        if (!body.containsKey("value")) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Feld 'value' fehlt im Request-Body"));
        }
        String urlError = UrlSafety.firstError(key, UrlSafety.inSetting(key, body.get("value")));
        if (urlError != null) {
            return ResponseEntity.badRequest().body(ApiResponse.error(urlError));
        }
        AppSetting draft = legacyWriteLock.write(key, () -> settingsService.saveDraft(key, body.get("value")));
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
        if (legacyWriteLock.blocks(key)) {
            return legacyWriteLock.refusal();
        }
        guardCutover(key, settingsService.getDraft(key));
        // A draft can have been saved before the URL check existed: publishing is the step that puts it on the site.
        String urlError = UrlSafety.firstError(key, UrlSafety.inSetting(key, settingsService.getDraft(key)));
        if (urlError != null) {
            return ResponseEntity.badRequest().body(ApiResponse.error(urlError));
        }
        try {
            AppSetting published = legacyWriteLock.write(key, () -> settingsService.publishDraft(key));
            auditLogService.log("SETTING_PUBLISH", "SETTING", key, "Draft veröffentlicht");
            return ResponseEntity.ok(ApiResponse.ok("Draft veröffentlicht", published));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(ApiResponse.error(e.getMessage()));
        }
    }

    /**
     * Refuses the write that would switch the cutover on while the gate has objections. Switching it off, and
     * writing "true" again while it is on, pass: the gate protects the way in, not the way back.
     */
    private void guardCutover(String key, String newValue) {
        if (CutoverGate.KEY.equals(key) && LegacyWriteLock.isTrue(newValue) && !LegacyWriteLock.isTrue(settingsService.getOrNull(key))) {
            List<String> blockers = cutoverGate.blockers();
            if (!blockers.isEmpty()) {
                throw new CutoverGate.Blocked(blockers);
            }
        }
    }

    /** The gate said no: {@code data} lists what is missing. */
    @ExceptionHandler(CutoverGate.Blocked.class)
    public ResponseEntity<ApiResponse<List<String>>> cutoverBlocked(CutoverGate.Blocked e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiResponse<>(false, e.getMessage(), e.blockers()));
    }

    /** A guarded write that met the lock inside its own transaction (see {@link LegacyWriteLock#write}). */
    @ExceptionHandler(LegacyWriteLock.Locked.class)
    public ResponseEntity<ApiResponse<Void>> locked() {
        return legacyWriteLock.refusal();
    }
}
