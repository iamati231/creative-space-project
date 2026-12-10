package de.creativespace.backend.settings;

import de.creativespace.backend.common.UrlSafety;
import de.creativespace.backend.translations.Translation;
import de.creativespace.backend.translations.TranslationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Reports the stored values whose URLs the site would not render (#XSS): settings, their drafts and translations,
 * checked with the rules the write paths apply ({@link UrlSafety}). Values written before those rules existed can
 * still be in the database; the frontend leaves them out when it renders, and this tells an operator where they are.
 * It only reads: nothing is changed or deleted, the fix is an edit in the admin area.
 */
@Component
public class UrlSafetyAudit {

    private static final Logger log = LoggerFactory.getLogger(UrlSafetyAudit.class);
    private static final int LOGGED = 50;

    /**
     * One stored value that is not allowed. {@code source} is SETTING or TRANSLATION, {@code pointer} the place inside
     * the JSON value ({@code /primary/href}, empty when the whole value is the URL), {@code value} a printable excerpt.
     */
    public record Finding(String source, String key, String langCode, String pointer, String context, String reason, String value) {}

    private final SettingsService settingsService;
    private final TranslationService translationService;

    public UrlSafetyAudit(SettingsService settingsService, TranslationService translationService) {
        this.settingsService = settingsService;
        this.translationService = translationService;
    }

    public List<Finding> scan() {
        List<Finding> findings = new ArrayList<>();
        for (AppSetting setting : settingsService.findAll()) {
            for (UrlSafety.Violation v : UrlSafety.inSetting(setting.getKey(), setting.getValue())) {
                findings.add(new Finding("SETTING", setting.getKey(), null, v.pointer(), v.context().name(), v.reason(), v.value()));
            }
        }
        for (Translation translation : translationService.getAllTranslations()) {
            for (UrlSafety.Violation v : UrlSafety.inTranslation(translation.getKey(), translation.getValue())) {
                findings.add(new Finding("TRANSLATION", translation.getKey(), translation.getLangCode(), v.pointer(),
                        v.context().name(), v.reason(), v.value()));
            }
        }
        return findings;
    }

    @EventListener(ApplicationReadyEvent.class)
    void logFindings() {
        try {
            List<Finding> findings = scan();
            if (findings.isEmpty()) {
                return;
            }
            log.warn("{} gespeicherte Werte mit nicht erlaubter URL: die Website lässt sie aus, sie sind unverändert. "
                    + "Liste: GET /api/admin/settings/url-audit", findings.size());
            // The key, the language and the pointer come from stored data too: shown as an excerpt, so none of them can forge a line.
            findings.stream().limit(LOGGED).forEach(f -> log.warn("  {} {}{} {}: {} [{}]", f.source(), UrlSafety.excerpt(f.key()),
                    f.langCode() == null ? "" : " (" + UrlSafety.excerpt(f.langCode()) + ")", UrlSafety.excerpt(f.pointer()),
                    f.reason(), f.value()));
        } catch (RuntimeException e) {
            log.warn("Die Prüfung der gespeicherten URLs konnte nicht laufen", e);
        }
    }
}
