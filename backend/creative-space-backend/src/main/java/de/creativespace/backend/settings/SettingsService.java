package de.creativespace.backend.settings;

import de.creativespace.backend.translations.TranslationService;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class SettingsService {

    private final AppSettingRepository repository;
    private final TranslationService translationService;

    public SettingsService(AppSettingRepository repository, TranslationService translationService) {
        this.repository = repository;
        this.translationService = translationService;
    }

    /** Wert lesen – fällt auf defaultValue zurück wenn Key nicht existiert */
    public String get(String key, String defaultValue) {
        return repository.findById(key)
                .map(AppSetting::getValue)
                .orElse(defaultValue);
    }

    /** Wert lesen – liefert null wenn Key nicht existiert */
    public String getOrNull(String key) {
        return repository.findById(key)
                .map(AppSetting::getValue)
                .orElse(null);
    }

    /** Wert setzen oder aktualisieren */
    public AppSetting set(String key, String value) {
        AppSetting setting = repository.findById(key).orElseGet(() -> {
            AppSetting s = new AppSetting();
            s.setKey(key);
            return s;
        });
        setting.setValue(value);
        setting.setUpdatedAt(LocalDateTime.now());
        return repository.save(setting);
    }

    public AppSetting saveDraft(String key, String value) {
        return set(key + ".draft", value);
    }

    public String getDraft(String key) {
        return getOrNull(key + ".draft");
    }

    public AppSetting publishDraft(String key) {
        String draftValue = getDraft(key);
        if (draftValue == null) {
            throw new IllegalArgumentException("Kein Draft für Key vorhanden: " + key);
        }
        return set(key, draftValue);
    }

    /** Nur anlegen wenn Key noch nicht existiert (für Seeding) */
    public void initIfAbsent(String key, String value, String category, String description) {
        if (!repository.existsById(key)) {
            AppSetting s = new AppSetting();
            s.setKey(key);
            s.setValue(value);
            s.setCategory(category);
            s.setDescription(description);
            repository.save(s);
        }
    }

    public List<AppSetting> findAll() {
        return repository.findAll();
    }

    public List<AppSetting> findByCategory(String category) {
        return repository.findByCategory(category);
    }

    /** Kompakte Map: key → value (z. B. für Frontend-Response) */
    public Map<String, String> toMap(String category) {
        return findByCategory(category).stream()
                .collect(Collectors.toMap(AppSetting::getKey, AppSetting::getValue));
    }
    
    /**
     * Content mit Translations für eine bestimmte Sprache
     * Merged CONTENT Settings mit übersetzten Texten aus der Translations-Tabelle
     */
    public Map<String, String> getContentWithTranslations(String lang) {
        Map<String, String> result = new HashMap<>();
        
        // 1. Basis: CONTENT Settings (Default, meist Deutsch)
        Map<String, String> contentSettings = toMap("CONTENT");
        result.putAll(contentSettings);
        
        // 2. Wenn Sprache nicht "de", dann Translations laden
        if (!"de".equalsIgnoreCase(lang)) {
            Map<String, String> translations = translationService.getTranslationsAsMap(lang);
            
            // Überschreibe nur die Keys, die übersetzt sind
            for (String key : contentSettings.keySet()) {
                // Extrahiere den eigentlichen Key aus "content.hero.title" -> "hero.title"
                String translationKey = key.startsWith("content.") ? key.substring(8) : key;
                
                if (translations.containsKey(translationKey)) {
                    result.put(key, translations.get(translationKey));
                }
            }
        }
        
        return result;
    }
}
