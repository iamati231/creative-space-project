package de.creativespace.backend.translations;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class TranslationService {

    private final TranslationRepository translationRepository;
    private final LanguageRepository languageRepository;

    public TranslationService(TranslationRepository translationRepository, 
                             LanguageRepository languageRepository) {
        this.translationRepository = translationRepository;
        this.languageRepository = languageRepository;
    }

    // ── Languages ────────────────────────────────────────────────────────────

    public List<Language> getAllLanguages() {
        return languageRepository.findAll();
    }

    public List<Language> getEnabledLanguages() {
        return languageRepository.findByEnabled(true);
    }

    public Language getDefaultLanguage() {
        return languageRepository.findByIsDefault(true);
    }

    // ── Translations ─────────────────────────────────────────────────────────

    public List<Translation> getAllTranslations() {
        return translationRepository.findAll();
    }

    public List<Translation> getTranslationsByLanguage(String langCode) {
        return translationRepository.findByLangCode(langCode);
    }

    public Map<String, String> getTranslationsAsMap(String langCode) {
        return translationRepository.findByLangCode(langCode)
                .stream()
                .collect(Collectors.toMap(
                        Translation::getKey,
                        t -> t.getValue() != null ? t.getValue() : "",
                        (v1, v2) -> v1
                ));
    }

    public Optional<Translation> getTranslation(String key, String langCode) {
        return translationRepository.findByKeyAndLangCodeEquals(key, langCode);
    }

    @Transactional
    public Translation saveTranslation(Translation translation) {
        translation.setUpdatedAt(LocalDateTime.now());
        return translationRepository.save(translation);
    }

    @Transactional
    public Translation createOrUpdateTranslation(String key, String langCode, String value, String category) {
        Optional<Translation> existing = translationRepository.findByKeyAndLangCodeEquals(key, langCode);
        
        Translation translation;
        if (existing.isPresent()) {
            translation = existing.get();
            translation.setValue(value);
            translation.setUpdatedAt(LocalDateTime.now());
        } else {
            translation = new Translation();
            translation.setKey(key);
            translation.setLangCode(langCode);
            translation.setValue(value);
            translation.setCategory(category);
        }
        
        return translationRepository.save(translation);
    }

    @Transactional
    public void deleteTranslation(String key, String langCode) {
        translationRepository.deleteByKeyAndLangCode(key, langCode);
    }

    // ── Bulk Operations ──────────────────────────────────────────────────────

    public Map<String, Map<String, String>> getAllTranslationsGrouped() {
        List<Translation> all = translationRepository.findAll();
        Map<String, Map<String, String>> grouped = new HashMap<>();
        
        for (Translation t : all) {
            grouped.computeIfAbsent(t.getLangCode(), k -> new HashMap<>())
                   .put(t.getKey(), t.getValue());
        }
        
        return grouped;
    }
}
