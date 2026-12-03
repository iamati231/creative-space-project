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
 * Covers migrateThemeDefaults(): the one-time, idempotent correction that lets already-active
 * installations pick up Issue #20's WCAG-contrast default fixes without clobbering settings a
 * user has genuinely customized. Package-private method, exercised directly (see its own
 * visibility comment) rather than through the full CommandLineRunner.run(), since the shared
 * Testcontainers-backed integration context only runs that once, at startup.
 */
@ExtendWith(MockitoExtension.class)
class SettingsSeederTest {

    @Mock
    private SettingsService settingsService;

    @Mock
    private AppProperties appProperties;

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
        verify(settingsService).set("system.theme.migrationVersion", "1");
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
        verify(settingsService).set("system.theme.migrationVersion", "1");
    }

    @Test
    void migrateThemeDefaults_forPresetWithNoColorFixes_onlyBumpsVersion() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("classic");

        seeder.migrateThemeDefaults();

        verify(settingsService, never()).set(startsWith("branding."), anyString());
        verify(settingsService).set("system.theme.migrationVersion", "1");
    }

    @Test
    void migrateThemeDefaults_whenAlreadyMigrated_doesNothing() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");

        seeder.migrateThemeDefaults();

        verify(settingsService, never()).set(anyString(), anyString());
    }

    @Test
    void migrateThemeDefaults_whenStoredMigrationVersionIsNotNumeric_treatsAsZero_andDoesNotThrow() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("corrupted");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("classic");

        seeder.migrateThemeDefaults();

        verify(settingsService).set("system.theme.migrationVersion", "1");
    }
}
