package de.creativespace.backend.pages;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import de.creativespace.backend.pages.LegacyContentMapper.Finding;
import de.creativespace.backend.pages.LegacyContentMapper.Report;
import de.creativespace.backend.pages.LegacyPagesMigration.MigrationFailedException;
import de.creativespace.backend.pages.LegacyPagesMigration.MigrationRefusedException;
import de.creativespace.backend.pages.LegacyPagesMigration.Outcome;
import de.creativespace.backend.pages.LegacyPagesMigration.RunResult;
import de.creativespace.backend.settings.SettingsSeeder;
import de.creativespace.backend.translations.TranslationSeeder;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.annotation.OrderUtils;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The startup runner of the Settings-to-Pages migration (#33): what it runs, when it stays out, and that it never takes the app down. */
class LegacyPagesMigrationRunnerTest {

    private final LegacyPagesMigration migration = mock(LegacyPagesMigration.class);
    private final LegacyPagesMigrationRunner runner = new LegacyPagesMigrationRunner(migration);

    @Test
    void runsTheMigration() {
        when(migration.run(false)).thenReturn(new RunResult(Outcome.CREATED, "hash", 5, 4, 1, new Report(List.of(), Map.of(), 0)));

        runner.run();

        verify(migration).run(false);
    }

    @Test
    void staysOutAfterTheCutover_becausePagesAreTheOnlyCopyThen() {
        when(migration.isCutOver()).thenReturn(true);

        runner.run();

        verify(migration, never()).run(anyBoolean());
    }

    @Test
    void aFailedMigration_isSwallowed_theAppKeepsStarting() {
        when(migration.run(false)).thenThrow(new MigrationFailedException("page cannot be stored", null));

        assertDoesNotThrow(() -> runner.run());
    }

    @Test
    void aRefusedMigration_isAWarningNotAFailure_andTheAppKeepsStarting() {
        when(migration.run(false)).thenThrow(new MigrationRefusedException("Die Seiten [home] wurden bearbeitet; discardEdits=true gibt frei."));
        Logger logger = (Logger) LoggerFactory.getLogger(LegacyPagesMigrationRunner.class);
        ListAppender<ILoggingEvent> logged = new ListAppender<>();
        logged.start();
        logger.addAppender(logged);

        try {
            assertDoesNotThrow(() -> runner.run());
        } finally {
            logger.detachAppender(logged);
        }

        assertEquals(List.of(Level.WARN), logged.list.stream().map(ILoggingEvent::getLevel).toList(),
                "the operator has to decide, the next start asks again: not an error, and not silence either");
        assertTrue(logged.list.getFirst().getFormattedMessage().contains("discardEdits"), logged.list.getFirst().getFormattedMessage());
    }

    private List<ILoggingEvent> loggedByRunning(RunResult result) {
        when(migration.run(false)).thenReturn(result);
        Logger logger = (Logger) LoggerFactory.getLogger(LegacyPagesMigrationRunner.class);
        ListAppender<ILoggingEvent> logged = new ListAppender<>();
        logged.start();
        logger.addAppender(logged);
        try {
            runner.run();
        } finally {
            logger.detachAppender(logged);
        }
        return logged.list;
    }

    private static RunResult unchangedWith(Finding... findings) {
        return new RunResult(Outcome.UNCHANGED, "hash", 5, 4, 1, new Report(List.of(findings), Map.of(), 0));
    }

    @Test
    void aUrlThatMayNotBeUsed_isLoggedAtEveryStart_evenWhenNothingChanged() {
        Finding unsafe = new Finding(PageContentAudit.UNSAFE_URL, "home", "Ungültige URL in 'content' bei /0/content/href: das Schema 'javascript:' ist hier nicht erlaubt");

        List<ILoggingEvent> logged = loggedByRunning(unchangedWith(unsafe));

        assertEquals(1, logged.stream().filter(event -> event.getLevel() == Level.WARN).count(), logged.toString());
        assertTrue(logged.stream().anyMatch(event -> event.getFormattedMessage().contains(PageContentAudit.UNSAFE_URL)
                && event.getFormattedMessage().contains("home") && event.getFormattedMessage().contains("javascript:")), logged.toString());
    }

    @Test
    void aSectionThatBreaksTheSchema_isLoggedAtEveryStart_evenWhenNothingChanged() {
        Finding broken = new Finding(PageContentAudit.SCHEMA_VIOLATION, "Seite 7 (mine)", "/0/type: unbekannter Typ 'carousel'");

        List<ILoggingEvent> logged = loggedByRunning(unchangedWith(broken));

        assertEquals(1, logged.stream().filter(event -> event.getLevel() == Level.WARN).count(), logged.toString());
        assertTrue(logged.stream().anyMatch(event -> event.getFormattedMessage().contains(PageContentAudit.SCHEMA_VIOLATION)
                && event.getFormattedMessage().contains("Seite 7 (mine)") && event.getFormattedMessage().contains("/0/type")), logged.toString());
    }

    @Test
    void otherFindings_andTheHistory_arePartOfTheReportButNotRepeatedAtEveryStart() {
        List<ILoggingEvent> logged = loggedByRunning(unchangedWith(new Finding("SANITIZED", "home", "ersetzt"),
                new Finding(PageContentAudit.UNSAFE_URL_IN_HISTORY, "home", "Revision 1: ..."),
                new Finding(PageContentAudit.SCHEMA_VIOLATION_IN_HISTORY, "home", "Revision 1: /0/type: ...")));

        assertEquals(List.of(), logged.stream().filter(event -> event.getLevel() == Level.WARN).toList());
    }

    @Test
    void isOnByDefault_andSwitchedOffByTheProperty() {
        ApplicationContextRunner contextRunner = new ApplicationContextRunner()
                .withBean(LegacyPagesMigration.class, () -> migration)
                .withUserConfiguration(LegacyPagesMigrationRunner.class);

        contextRunner.run(context -> assertThat(context).hasSingleBean(LegacyPagesMigrationRunner.class));
        contextRunner.withPropertyValues("app.pages.legacy-migration.enabled=true")
                .run(context -> assertThat(context).hasSingleBean(LegacyPagesMigrationRunner.class));
        contextRunner.withPropertyValues("app.pages.legacy-migration.enabled=false")
                .run(context -> assertThat(context).doesNotHaveBean(LegacyPagesMigrationRunner.class));
    }

    @Test
    void runsAfterBothSeeders_becauseItReadsWhatTheySeed() {
        Integer translations = OrderUtils.getOrder(TranslationSeeder.class);
        Integer settings = OrderUtils.getOrder(SettingsSeeder.class);
        Integer migrationRunner = OrderUtils.getOrder(LegacyPagesMigrationRunner.class);

        assertNotNull(translations);
        assertNotNull(settings, "SettingsSeeder needs an explicit order, an unordered runner would run last and after the migration");
        assertNotNull(migrationRunner);
        assertTrue(translations < migrationRunner, "TranslationSeeder " + translations + " vs runner " + migrationRunner);
        assertTrue(settings < migrationRunner, "SettingsSeeder " + settings + " vs runner " + migrationRunner);
    }
}
