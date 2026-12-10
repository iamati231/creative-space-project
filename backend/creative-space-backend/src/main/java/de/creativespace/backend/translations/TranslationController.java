package de.creativespace.backend.translations;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.common.UrlSafety;
import de.creativespace.backend.settings.LegacyWriteLock;
import de.creativespace.backend.settings.SettingsService;
import de.creativespace.backend.settings.UnpublishedPosts;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class TranslationController {

    private final TranslationService translationService;
    private final SettingsService settingsService;
    private final LegacyWriteLock legacyWriteLock;

    public TranslationController(TranslationService translationService, SettingsService settingsService,
                                 LegacyWriteLock legacyWriteLock) {
        this.translationService = translationService;
        this.settingsService = settingsService;
        this.legacyWriteLock = legacyWriteLock;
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
     * GET /api/public/translations/{langCode} - Alle Übersetzungen für eine Sprache,
     * ohne die Zeilen unveröffentlichter Blog-Beiträge (siehe {@link UnpublishedPosts})
     */
    @GetMapping("/api/public/translations/{langCode}")
    public ResponseEntity<ApiResponse<Map<String, String>>> getTranslations(@PathVariable String langCode) {
        Map<String, String> translations = translationService.getTranslationsAsMap(langCode);
        String posts = settingsService.getOrNull(UnpublishedPosts.POSTS_KEY);
        return ResponseEntity.ok(ApiResponse.ok("OK", UnpublishedPosts.redactTranslations(translations, posts)));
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
        if (legacyWriteLock.blocks(request.getKey())) {
            return legacyWriteLock.refusal();
        }
        String urlError = UrlSafety.firstError(request.getKey(), UrlSafety.inTranslation(request.getKey(), request.getValue()));
        if (urlError != null) {
            return ResponseEntity.badRequest().body(ApiResponse.error(urlError));
        }

        Translation translation = legacyWriteLock.write(request.getKey(), () -> translationService.createOrUpdateTranslation(
                request.getKey(),
                request.getLangCode(),
                request.getValue(),
                request.getCategory()
        ));

        return ResponseEntity.ok(ApiResponse.ok("Übersetzung gespeichert", translation));
    }

    /**
     * DELETE /api/admin/translations/{key}/{langCode} - Übersetzung löschen
     */
    @DeleteMapping("/api/admin/translations/{key}/{langCode}")
    public ResponseEntity<ApiResponse<Void>> deleteTranslation(
            @PathVariable String key,
            @PathVariable String langCode) {
        if (legacyWriteLock.blocks(key)) {
            return legacyWriteLock.refusal();
        }

        legacyWriteLock.write(key, () -> {
            translationService.deleteTranslation(key, langCode);
            return null;
        });
        return ResponseEntity.ok(ApiResponse.ok("Übersetzung gelöscht", null));
    }

    /**
     * POST /api/admin/translations/auto-translate - Automatische Übersetzung via DeepL
     */
    @PostMapping("/api/admin/translations/auto-translate")
    public ResponseEntity<ApiResponse<Translation>> autoTranslate(
            @RequestBody AutoTranslateRequest request) {
        if (legacyWriteLock.blocks(request.getKey())) {
            return legacyWriteLock.refusal();
        }

        // DeepL can take seconds and runs first, outside any transaction; only the save is guarded, so a lock that
        // was switched on in the meantime still refuses the result (nothing is written).
        String translated = translationService.translateStoredText(
                request.getKey(), request.getSourceLang(), request.getTargetLang());
        String urlError = UrlSafety.firstError(request.getKey(), UrlSafety.inTranslation(request.getKey(), translated));
        if (urlError != null) {
            return ResponseEntity.badRequest().body(ApiResponse.error(urlError));
        }
        Translation translation = legacyWriteLock.write(request.getKey(), () -> translationService.saveAutoTranslation(
                request.getKey(), request.getTargetLang(), translated, request.getCategory()));

        return ResponseEntity.ok(ApiResponse.ok("Automatische Übersetzung erfolgreich", translation));
    }

    /** A guarded write that met the lock inside its own transaction (see {@link LegacyWriteLock#write}). */
    @ExceptionHandler(LegacyWriteLock.Locked.class)
    public ResponseEntity<ApiResponse<Void>> locked() {
        return legacyWriteLock.refusal();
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

    public static class AutoTranslateRequest {
        private String key;
        private String sourceLang;
        private String targetLang;
        private String category;

        public String getKey() { return key; }
        public void setKey(String key) { this.key = key; }
        
        public String getSourceLang() { return sourceLang; }
        public void setSourceLang(String sourceLang) { this.sourceLang = sourceLang; }
        
        public String getTargetLang() { return targetLang; }
        public void setTargetLang(String targetLang) { this.targetLang = targetLang; }
        
        public String getCategory() { return category; }
        public void setCategory(String category) { this.category = category; }
    }
}
