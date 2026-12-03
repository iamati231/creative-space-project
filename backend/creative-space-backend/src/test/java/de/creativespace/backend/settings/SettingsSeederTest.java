package de.creativespace.backend.settings;

import de.creativespace.backend.config.AppProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Covers migrateThemeDefaults(): the versioned, idempotent migration chain that lets already-
 * active installations pick up (V1) Issue #20's WCAG-contrast default fixes and (V2) Issue #22's
 * 13-to-5 theme catalog collapse, without clobbering settings a user has genuinely customized.
 * Package-private method, exercised directly (see its own visibility comment) rather than
 * through the full CommandLineRunner.run(), since the shared Testcontainers-backed integration
 * context only runs that once, at startup. The full 13-legacy-id sweep lives in
 * SettingsSeederIntegrationTest instead (real Postgres, real seedBranding() interaction).
 */
@ExtendWith(MockitoExtension.class)
class SettingsSeederTest {

    @Mock
    private SettingsService settingsService;

    @Mock
    private AppProperties appProperties;

    // ── V1 (Issue #20 WCAG color fixes) ─────────────────────────────────────────────────────

    @Test
    void migrateThemeDefaults_whenStoredValueMatchesOldDefault_updatesToNewDefault() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("ocean");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#0EA5E9");
        when(settingsService.getOrNull("branding.secondaryColor")).thenReturn("#14B8A6");

        seeder.migrateThemeDefaults();

        verify(settingsService).set("branding.primaryColor", "#0D99D8");
        verify(settingsService).set("branding.secondaryColor", "#12A191");
        verify(settingsService).set("system.theme.migrationVersion", "2");
    }

    @Test
    void migrateThemeDefaults_whenStoredValueWasCustomized_leavesThatKeyUnchanged() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("ocean");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#123456"); // user-edited
        when(settingsService.getOrNull("branding.secondaryColor")).thenReturn("#14B8A6"); // still the old default

        seeder.migrateThemeDefaults();

        verify(settingsService, never()).set(eq("branding.primaryColor"), anyString());
        verify(settingsService).set("branding.secondaryColor", "#12A191");
        verify(settingsService).set("system.theme.migrationVersion", "2");
    }

    @Test
    void migrateThemeDefaults_forPresetWithNoColorFixes_onlyBumpsVersion() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("classic");

        seeder.migrateThemeDefaults();

        // classic's V1 fixes are a no-op, but V2 still runs in the same pass (version 0 < 2) and
        // classic's own base colors ARE unchanged defaults here (unstubbed getOrNull -> null, so
        // they don't match the old default either) - nothing branding.* gets set either way.
        verify(settingsService, never()).set(startsWith("branding."), anyString());
        verify(settingsService).set("system.theme.migrationVersion", "2");
    }

    @Test
    void migrateThemeDefaults_whenStoredMigrationVersionIsNotNumeric_treatsAsZero_andDoesNotThrow() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("corrupted");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("classic");

        seeder.migrateThemeDefaults();

        verify(settingsService).set("system.theme.migrationVersion", "2");
    }

    @Test
    void migrateThemeDefaults_whenFullyMigrated_doesNothing() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("2");

        seeder.migrateThemeDefaults();

        verify(settingsService, never()).set(anyString(), anyString());
    }

    // ── V2 (Issue #22 13-to-5 catalog collapse) ─────────────────────────────────────────────

    @Test
    void migrateThemeDefaults_v2_remapsRenamedLegacyId_evenWhenColorsWereCustomized() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("tech-blue-magenta");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#000000"); // customized

        seeder.migrateThemeDefaults();

        verify(settingsService).set("branding.theme.active", "ocean");
        verify(settingsService, never()).set(eq("branding.primaryColor"), anyString());
        verify(settingsService, never()).set(eq("branding.primaryColorDark"), anyString());
        verify(settingsService).set("system.theme.migrationVersion", "2");
    }

    @Test
    void migrateThemeDefaults_v2_upgradesUnchangedLegacyDefaults_toNewPaletteIncludingDark() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("ocean");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#0D99D8");
        when(settingsService.getOrNull("branding.secondaryColor")).thenReturn("#12A191");
        when(settingsService.getOrNull("branding.accentColor")).thenReturn("#22C55E");
        when(settingsService.getOrNull("branding.backgroundColor")).thenReturn("#F8FAFC");
        when(settingsService.getOrNull("branding.surfaceColor")).thenReturn("#FFFFFF");
        when(settingsService.getOrNull("branding.textColor")).thenReturn("#0F172A");

        seeder.migrateThemeDefaults();

        verify(settingsService, never()).set(eq("branding.theme.active"), anyString()); // ocean -> ocean, no-op
        verify(settingsService).set("branding.primaryColor", "#075985");
        verify(settingsService).set("branding.primaryColorDark", "#7DD3FC");
        verify(settingsService).set("branding.secondaryColor", "#0F766E");
        verify(settingsService).set("branding.secondaryColorDark", "#5EEAD4");
        verify(settingsService).set("branding.accentColor", "#0891B2");
        verify(settingsService).set("branding.accentColorDark", "#22D3EE");
        verify(settingsService).set("branding.backgroundColor", "#F0F7FA");
        verify(settingsService).set("branding.backgroundColorDark", "#081C29");
        verify(settingsService).set("branding.surfaceColorDark", "#122D3C");
        verify(settingsService).set("branding.textColor", "#102A43");
        verify(settingsService).set("branding.textColorDark", "#E0F2FE");
        verify(settingsService).set("system.theme.migrationVersion", "2");
    }

    @Test
    void migrateThemeDefaults_v2_treatsEachColorRoleIndependently() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("forest");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#16A34A"); // unchanged old default
        when(settingsService.getOrNull("branding.secondaryColor")).thenReturn("#1CA34E"); // unchanged old default
        when(settingsService.getOrNull("branding.accentColor")).thenReturn("#CUSTOM1"); // customized

        seeder.migrateThemeDefaults();

        verify(settingsService).set("branding.primaryColor", "#166534");
        verify(settingsService).set("branding.primaryColorDark", "#86EFAC");
        verify(settingsService).set("branding.secondaryColor", "#4D7C0F");
        verify(settingsService).set("branding.secondaryColorDark", "#BEF264");
        verify(settingsService, never()).set(eq("branding.accentColor"), anyString());
        verify(settingsService, never()).set(eq("branding.accentColorDark"), anyString());
        // background/surface/text are unstubbed (null) here, i.e. not the old forest default either
        verify(settingsService, never()).set(eq("branding.backgroundColor"), anyString());
        verify(settingsService, never()).set(eq("branding.textColor"), anyString());
    }

    @Test
    void migrateThemeDefaults_v2_unknownOrCustomActiveId_leavesAllColorsAndIdUntouched() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("my-custom-preset");

        seeder.migrateThemeDefaults();

        verify(settingsService, never()).set(eq("branding.theme.active"), anyString());
        verify(settingsService, never()).set(startsWith("branding."), anyString());
        verify(settingsService).set("system.theme.migrationVersion", "2");
    }
}
