package de.creativespace.backend.settings;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import de.creativespace.backend.settings.UrlSafetyAudit.Finding;
import de.creativespace.backend.translations.Translation;
import de.creativespace.backend.translations.TranslationService;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The report of stored values the site would not render (#XSS): what it finds, and the startup log line an operator reads.
 * The wiring against the real database (seeded content has no findings, an old unsafe value is listed and stays) is in
 * SettingsControllerIntegrationTest.
 */
class UrlSafetyAuditTest {

    private static final String UNSAFE = "javascript:alert(1)";

    private final SettingsService settings = mock(SettingsService.class);
    private final TranslationService translations = mock(TranslationService.class);
    private final UrlSafetyAudit audit = new UrlSafetyAudit(settings, translations);

    private static AppSetting setting(String key, String value) {
        AppSetting setting = new AppSetting();
        setting.setKey(key);
        setting.setValue(value);
        return setting;
    }

    private static Translation translation(String key, String lang, String value) {
        Translation translation = new Translation();
        translation.setKey(key);
        translation.setLangCode(lang);
        translation.setValue(value);
        return translation;
    }

    private List<ILoggingEvent> logOfStartup() {
        Logger logger = (Logger) LoggerFactory.getLogger(UrlSafetyAudit.class);
        ListAppender<ILoggingEvent> logged = new ListAppender<>();
        logged.start();
        logger.addAppender(logged);
        try {
            assertDoesNotThrow(audit::logFindings);
        } finally {
            logger.detachAppender(logged);
        }
        return logged.list;
    }

    @Test
    void scan_listsSettingsDraftsAndTranslations_withTheirSource_andTheLanguageOfATranslation() {
        when(settings.findAll()).thenReturn(List.of(
                setting("branding.logoUrl", UNSAFE),
                setting("content.hero.buttons.draft", "{\"primary\":{\"href\":\"" + UNSAFE + "\"}}"),
                setting("branding.faviconUrl", "/api/public/assets/favicon.ico")));
        when(translations.getAllTranslations()).thenReturn(List.of(
                translation("content.hero.buttons.primary.href", "en", UNSAFE),
                translation("content.hero.title", "en", UNSAFE)));

        List<Finding> findings = audit.scan();

        assertEquals(List.of("SETTING branding.logoUrl", "SETTING content.hero.buttons.draft", "TRANSLATION content.hero.buttons.primary.href"),
                findings.stream().map(f -> f.source() + " " + f.key()).toList());
        assertEquals("/primary/href", findings.get(1).pointer());
        assertEquals("en", findings.get(2).langCode());
        assertNull(findings.get(0).langCode());
        assertEquals(UNSAFE, findings.get(0).value());
    }

    @Test
    void logFindings_isSilent_whenEveryStoredValueIsAllowed() {
        when(settings.findAll()).thenReturn(List.of(setting("branding.logoUrl", "https://example.org/logo.png")));
        when(translations.getAllTranslations()).thenReturn(List.of());

        assertTrue(logOfStartup().isEmpty());
    }

    @Test
    void logFindings_warnsWithTheTotalAndTheEndpoint_andListsAtMostFiftyValues() {
        List<AppSetting> many = new ArrayList<>();
        for (int i = 0; i < 60; i++) {
            many.add(setting("content.slot" + i + ".image", UNSAFE));
        }
        when(settings.findAll()).thenReturn(many);
        when(translations.getAllTranslations()).thenReturn(List.of());

        List<ILoggingEvent> events = logOfStartup();

        assertEquals(51, events.size(), "one summary line and fifty values, not sixty-one");
        assertTrue(events.stream().allMatch(e -> e.getLevel() == Level.WARN));
        String summary = events.getFirst().getFormattedMessage();
        assertTrue(summary.startsWith("60 "), summary);
        assertTrue(summary.contains("/api/admin/settings/url-audit"), summary);
    }

    @Test
    void logFindings_cannotBeUsedToForgeALogLine_throughAKey_aLanguageOrAPointer() {
        when(settings.findAll()).thenReturn(List.of(
                setting("content.x", "{\"a\\nFAKE LINE\":{\"href\":\"" + UNSAFE + "\"}}"),
                setting("branding\nFAKE KEY.logoUrl", UNSAFE)));
        when(translations.getAllTranslations()).thenReturn(List.of(translation("content.y.href", "e\nFAKE LANGUAGE", UNSAFE)));

        List<ILoggingEvent> events = logOfStartup();

        assertEquals(4, events.size());
        for (ILoggingEvent event : events) {
            String message = event.getFormattedMessage();
            assertFalse(message.contains("\n") || message.contains("\r"), "a stored value must not start a line of its own: " + message);
        }
    }

    @Test
    void logFindings_neverStopsTheStart_whateverTheServicesDo() {
        when(settings.findAll()).thenThrow(new IllegalStateException("database is down"));

        List<ILoggingEvent> events = logOfStartup();

        assertEquals(1, events.size());
        assertEquals(Level.WARN, events.getFirst().getLevel());
    }
}
