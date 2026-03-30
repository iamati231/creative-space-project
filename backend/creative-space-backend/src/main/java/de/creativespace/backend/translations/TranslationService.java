package de.creativespace.backend.translations;

import com.deepl.api.DeepLException;
import com.deepl.api.TextResult;
import com.deepl.api.Translator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class TranslationService {

    private static final Logger logger = LoggerFactory.getLogger(TranslationService.class);
    
    private final TranslationRepository translationRepository;
    private final LanguageRepository languageRepository;
    private final Translator translator;
    private final boolean deeplEnabled;

    public TranslationService(TranslationRepository translationRepository, 
                             LanguageRepository languageRepository,
                             @Value("${deepl.api.key:}") String deeplApiKey) {
        this.translationRepository = translationRepository;
        this.languageRepository = languageRepository;
        
        // DeepL ist optional - wenn kein Key, dann kein Auto-Translate
        Translator tempTranslator = null;
        boolean tempEnabled = false;
        
        if (deeplApiKey != null && !deeplApiKey.trim().isEmpty()) {
            try {
                tempTranslator = new Translator(deeplApiKey);
                tempEnabled = true;
                logger.info("✅ DeepL Translator initialized successfully");
            } catch (Exception e) {
                logger.warn("⚠️ DeepL API Key invalid, auto-translate disabled: {}", e.getMessage());
            }
        } else {
            logger.info("ℹ️ No DeepL API Key configured, auto-translate disabled");
        }
        
        this.translator = tempTranslator;
        this.deeplEnabled = tempEnabled;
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

    // ── DeepL Auto-Translation ───────────────────────────────────────────────
    
    /**
     * Automatically translates a text using DeepL API
     * @param text The text to translate
     * @param sourceLang Source language code (e.g., "DE", "EN")
     * @param targetLang Target language code (e.g., "DE", "EN")
     * @return Translated text
     */
    public String autoTranslate(String text, String sourceLang, String targetLang) {
        // Check if DeepL is enabled
        if (!deeplEnabled || translator == null) {
            throw new RuntimeException("DeepL auto-translate is not available. Please configure DEEPL_API_KEY.");
        }
        
        try {
            logger.info("Auto-translating from {} to {}: {}", sourceLang, targetLang, text);
            
            // Map language codes: "de" -> "DE", "en" -> "EN-US"
            String deeplSourceLang = mapToDeepLLangCode(sourceLang);
            String deeplTargetLang = mapToDeepLLangCode(targetLang);
            
            // Call DeepL API
            TextResult result = translator.translateText(
                text, 
                deeplSourceLang, 
                deeplTargetLang
            );
            
            String translatedText = result.getText();
            logger.info("Translation successful: {}", translatedText);
            
            return translatedText;
            
        } catch (DeepLException e) {
            logger.error("DeepL API error during translation", e);
            throw new RuntimeException("Translation failed: " + e.getMessage(), e);
        } catch (InterruptedException e) {
            logger.error("Translation interrupted", e);
            Thread.currentThread().interrupt();
            throw new RuntimeException("Translation interrupted", e);
        }
    }
    
    /**
     * Check if DeepL auto-translate is available
     */
    public boolean isDeeplEnabled() {
        return deeplEnabled;
    }
    
    /**
     * Maps internal language codes to DeepL API codes
     * de -> DE, en -> EN-US
     */
    private String mapToDeepLLangCode(String langCode) {
        if (langCode == null) return null;
        
        String upper = langCode.toUpperCase();
        
        // DeepL requires specific codes for some languages
        switch (upper) {
            case "EN":
                return "EN-US";  // DeepL requires EN-US or EN-GB
            case "DE":
                return "DE";
            case "FR":
                return "FR";
            case "ES":
                return "ES";
            case "IT":
                return "IT";
            default:
                return upper;
        }
    }
    
    /**
     * Auto-translates a key from source language to target language and saves it
     * @param key Translation key
     * @param sourceLang Source language code
     * @param targetLang Target language code
     * @return Created translation
     */
    @Transactional
    public Translation autoTranslateAndSave(String key, String sourceLang, String targetLang, String category) {
        // Get source translation
        Optional<Translation> sourceTranslation = getTranslation(key, sourceLang);
        
        if (sourceTranslation.isEmpty()) {
            throw new RuntimeException("Source translation not found for key: " + key + " in language: " + sourceLang);
        }
        
        String sourceText = sourceTranslation.get().getValue();
        
        // Translate using DeepL
        String translatedText = autoTranslate(sourceText, sourceLang, targetLang);
        
        // Save translated text
        Translation translation = createOrUpdateTranslation(key, targetLang, translatedText, category);
        translation.setAutoTranslated(true);
        
        return translationRepository.save(translation);
    }
    
    /**
     * Get all translations as a flat Map for a specific language
     * @param langCode Language code (e.g., "en", "de")
     * @return Map of key -> translatedValue
     */
    public Map<String, String> getTranslationsAsMap(String langCode) {
        List<Translation> translations = translationRepository.findByLangCode(langCode);
        Map<String, String> result = new HashMap<>();
        
        for (Translation t : translations) {
            result.put(t.getKey(), t.getValue());
        }
        
        return result;
    }
}
