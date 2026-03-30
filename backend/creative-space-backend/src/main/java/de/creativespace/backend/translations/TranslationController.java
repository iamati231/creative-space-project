package de.creativespace.backend.translations;

import de.creativespace.backend.common.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class TranslationController {

    private final TranslationService translationService;

    public TranslationController(TranslationService translationService) {
        this.translationService = translationService;
    }

    // ── Public Endpoints ─────────────────────────────────────────────────────

    /**
     * GET /api/public/languages - Alle aktiven Sprachen
     */
    @GetMapping("/api/public/languages")
    public ResponseEntity<ApiResponse<List<Language>>> getLanguages() {
        List<Language> languages = translationService.getEnabledLanguages();
        return ResponseEntity.ok(ApiResponse.ok("OK", languages));
    }

    /**
     * GET /api/public/translations/{langCode} - Alle Übersetzungen für eine Sprache
     */
    @GetMapping("/api/public/translations/{langCode}")
    public ResponseEntity<ApiResponse<Map<String, String>>> getTranslations(@PathVariable String langCode) {
        Map<String, String> translations = translationService.getTranslationsAsMap(langCode);
        return ResponseEntity.ok(ApiResponse.ok("OK", translations));
    }

    // ── Admin Endpoints ──────────────────────────────────────────────────────

    /**
     * GET /api/admin/translations - Alle Übersetzungen (gruppiert nach Sprache)
     */
    @GetMapping("/api/admin/translations")
    public ResponseEntity<ApiResponse<Map<String, Map<String, String>>>> getAllTranslations() {
        Map<String, Map<String, String>> grouped = translationService.getAllTranslationsGrouped();
        return ResponseEntity.ok(ApiResponse.ok("OK", grouped));
    }

    /**
     * GET /api/admin/translations/list - Alle Übersetzungen als Liste
     */
    @GetMapping("/api/admin/translations/list")
    public ResponseEntity<ApiResponse<List<Translation>>> getTranslationsList() {
        List<Translation> translations = translationService.getAllTranslations();
        return ResponseEntity.ok(ApiResponse.ok("OK", translations));
    }

    /**
     * POST /api/admin/translations - Neue Übersetzung erstellen/aktualisieren
     */
    @PostMapping("/api/admin/translations")
    public ResponseEntity<ApiResponse<Translation>> createOrUpdateTranslation(
            @RequestBody TranslationRequest request) {
        
        Translation translation = translationService.createOrUpdateTranslation(
                request.getKey(),
                request.getLangCode(),
                request.getValue(),
                request.getCategory()
        );
        
        return ResponseEntity.ok(ApiResponse.ok("Übersetzung gespeichert", translation));
    }

    /**
     * DELETE /api/admin/translations/{key}/{langCode} - Übersetzung löschen
     */
    @DeleteMapping("/api/admin/translations/{key}/{langCode}")
    public ResponseEntity<ApiResponse<Void>> deleteTranslation(
            @PathVariable String key,
            @PathVariable String langCode) {
        
        translationService.deleteTranslation(key, langCode);
        return ResponseEntity.ok(ApiResponse.ok("Übersetzung gelöscht", null));
    }

    // ── Request DTOs ─────────────────────────────────────────────────────────

    public static class TranslationRequest {
        private String key;
        private String langCode;
        private String value;
        private String category;

        public String getKey() { return key; }
        public void setKey(String key) { this.key = key; }
        
        public String getLangCode() { return langCode; }
        public void setLangCode(String langCode) { this.langCode = langCode; }
        
        public String getValue() { return value; }
        public void setValue(String value) { this.value = value; }
        
        public String getCategory() { return category; }
        public void setCategory(String category) { this.category = category; }
    }
}
