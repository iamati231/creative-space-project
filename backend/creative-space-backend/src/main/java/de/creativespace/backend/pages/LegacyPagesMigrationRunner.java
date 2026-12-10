package de.creativespace.backend.pages;

import de.creativespace.backend.pages.LegacyContentMapper.Finding;
import de.creativespace.backend.pages.LegacyPagesMigration.Outcome;
import de.creativespace.backend.pages.LegacyPagesMigration.RunResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * Runs the Settings-to-Pages migration at startup (#33), after the seeders that create the content it reads
 * (TranslationSeeder is order 4, SettingsSeeder 10). A failure is logged and swallowed: until the cutover
 * the site does not read the page tables, so the app is fine without them, and the next start retries.
 * {@code app.pages.legacy-migration.enabled=false} switches it off (the integration tests do).
 * <p>
 * shortcut: the start-up warnings about what the stored pages hold (see {@link PageContentAudit}) come out of this run, so they are
 * missing at a start where it does not run (switched off, after the cutover, refused, failed); the report of {@code verify} stays the
 * way to see them then. Upgrade to an own start-up runner for the audit, independent of the migration, before the cutover is
 * switched on (#33).
 */
@Component
@Order(LegacyPagesMigrationRunner.ORDER)
@ConditionalOnProperty(name = "app.pages.legacy-migration.enabled", havingValue = "true", matchIfMissing = true)
class LegacyPagesMigrationRunner implements CommandLineRunner {

    static final int ORDER = 20;

    private static final Logger log = LoggerFactory.getLogger(LegacyPagesMigrationRunner.class);

    private final LegacyPagesMigration migration;

    LegacyPagesMigrationRunner(LegacyPagesMigration migration) {
        this.migration = migration;
    }

    private static boolean isCurrentViolation(Finding finding) {
        return finding.code().equals(PageContentAudit.SCHEMA_VIOLATION) || finding.code().equals(PageContentAudit.UNSAFE_URL);
    }

    @Override
    public void run(String... args) {
        try {
            if (migration.isCutOver()) {
                log.info("Legacy pages migration skipped: the cutover is done, the pages are the only copy.");
                return;
            }
            RunResult result = migration.run(false);
            log.info("Legacy pages migration: {} ({} pages, {} published, {} drafts, {} findings)", result.outcome(),
                    result.pages(), result.published(), result.drafts(), result.report().findings().size());
            boolean changed = result.outcome() != Outcome.UNCHANGED;
            // A revision a page points at that breaks the section schema or holds a URL that may not be used (#34, #83) stays a warning at
            // every start until it is fixed, whatever the page; the rest (history included) only when a run changed something.
            result.report().findings().stream().filter(finding -> changed || isCurrentViolation(finding)).forEach(finding ->
                    log.warn("Legacy pages migration [{}] {}: {}", finding.code(), finding.subject(), finding.message()));
        } catch (LegacyPagesMigration.MigrationRefusedException e) {
            // Not a failure: the operator has to decide (the next start asks again), and the mirror is left as it is.
            log.warn("Legacy pages migration not run: {}", e.getMessage());
        } catch (RuntimeException e) {
            log.error("Legacy pages migration failed and was rolled back; the site is not affected, the next start retries it.", e);
        }
    }
}
