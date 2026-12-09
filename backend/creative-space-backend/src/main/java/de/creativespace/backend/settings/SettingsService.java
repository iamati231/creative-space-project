package de.creativespace.backend.settings;

import de.creativespace.backend.translations.TranslationService;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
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

    /** Aktuelle Optimistic-Lock-Version eines Keys – liefert null wenn er noch nicht existiert. */
    public Long getVersionOrNull(String key) {
        return repository.findById(key)
                .map(AppSetting::getVersion)
                .orElse(null);
    }

    /**
     * The last line of the cutover gate (#33). Every write of the settings table in this application ends in {@link #set}
     * or {@link #initIfAbsent}: the controller's single, bulk and publish paths, the seeder, the migration. A write that would switch
     * {@link CutoverGate#KEY} on is refused here while {@link CutoverGate#TRANSLATION_PARITY_READY} is false, whatever the caller did
     * or did not check first, so a path nobody has written yet cannot go around the gate. The way back, and writing "on" while it is
     * already on, pass; the rest of the gate (what an operator can fix) is the caller's, with the migration.
     */
    private static void refuseTheCutoverWithoutTranslationParity(String key, String current, String value) {
        if (!CutoverGate.TRANSLATION_PARITY_READY && CutoverGate.KEY.equals(key)
                && LegacyWriteLock.isTrue(value) && !LegacyWriteLock.isTrue(current)) {
            throw new CutoverGate.Blocked(List.of(CutoverGate.TRANSLATION_PARITY_BLOCKER));
        }
    }

    /** Wert setzen oder aktualisieren */
    public AppSetting set(String key, String value) {
        AppSetting setting = repository.findById(key).orElseGet(() -> {
            AppSetting s = new AppSetting();
            s.setKey(key);
            return s;
        });
        refuseTheCutoverWithoutTranslationParity(key, setting.getValue(), value);
        setting.setValue(value);
        setting.setUpdatedAt(LocalDateTime.now());
        return repository.save(setting);
    }

    /**
     * Wert setzen mit Optimistic-Locking: für Caller, die eine zuletzt gelesene Version kennen
     * (z. B. der Page Builder, der seinen gesamten Block-Blob über diesen Weg speichert) und einen
     * Konflikt erkennen wollen, statt eine zwischenzeitliche Änderung stillschweigend zu überschreiben.
     * Wirft ObjectOptimisticLockingFailureException, wenn expectedVersion nicht mehr aktuell ist.
     */
    public AppSetting set(String key, String value, Long expectedVersion) {
        AppSetting setting = repository.findById(key).orElseGet(() -> {
            AppSetting s = new AppSetting();
            s.setKey(key);
            return s;
        });
        if (!Objects.equals(setting.getVersion(), expectedVersion)) {
            throw new ObjectOptimisticLockingFailureException(AppSetting.class, key);
        }
        refuseTheCutoverWithoutTranslationParity(key, setting.getValue(), value);
        setting.setValue(value);
        setting.setUpdatedAt(LocalDateTime.now());
        return repository.save(setting);
    }

    /** Ein Eintrag für {@link #setAll}: neuer Wert + optional zuletzt gelesene Version. */
    public record SettingUpdate(String value, Long expectedVersion) {}

    /**
     * Mehrere Settings atomar aktualisieren: entweder werden alle übernommen, oder (bei einem
     * Versionskonflikt) keines. Jeder Eintrag läuft durch das bestehende, optimistic-lock-geschützte
     * {@link #set(String, String, Long)} (bzw. {@link #set(String, String)} ohne expectedVersion) –
     * ein Konflikt wirft ObjectOptimisticLockingFailureException, was die Transaktion vollständig
     * zurückrollt (Spring-Default bei ungecheckter Exception).
     */
    @Transactional
    public Map<String, AppSetting> setAll(Map<String, SettingUpdate> updates) {
        Map<String, AppSetting> result = new LinkedHashMap<>();
        for (Map.Entry<String, SettingUpdate> entry : updates.entrySet()) {
            SettingUpdate update = entry.getValue();
            AppSetting saved = update.expectedVersion() != null
                    ? set(entry.getKey(), update.value(), update.expectedVersion())
                    : set(entry.getKey(), update.value());
            result.put(entry.getKey(), saved);
        }
        return result;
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
            refuseTheCutoverWithoutTranslationParity(key, null, value);
            AppSetting s = new AppSetting();
            s.setKey(key);
            s.setValue(value);
            s.setCategory(category);
            s.setDescription(description);
            try {
                repository.save(s);
            } catch (DataIntegrityViolationException e) {
                // Another instance seeded this key between our check and this insert
                // (concurrent startup, e.g. a rolling deploy) - the key now exists, which
                // is all this method guarantees, so there's nothing left to do.
            }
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

        // 3. Unpublished posts never leave the server (the site only hid them in the browser)
        String posts = result.get(UnpublishedPosts.POSTS_KEY);
        if (posts != null) {
            Set<Integer> hidden = UnpublishedPosts.hiddenIn(contentSettings.get(UnpublishedPosts.POSTS_KEY));
            result.put(UnpublishedPosts.POSTS_KEY, UnpublishedPosts.redact(posts, hidden));
        }

        return result;
    }
}
