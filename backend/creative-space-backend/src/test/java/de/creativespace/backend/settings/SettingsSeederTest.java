package de.creativespace.backend.settings;

import de.creativespace.backend.config.AppProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.orm.ObjectOptimisticLockingFailureException;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Covers migrateThemeDefaults(): the versioned, idempotent migration chain that lets already-
 * active installations pick up (V1) Issue #20's WCAG-contrast default fixes and (V2) Issue #22's
 * 13-to-5 theme catalog collapse, without clobbering settings a user has genuinely customized.
 * Package-private method, exercised directly (see its own visibility comment) rather than
 * through the full CommandLineRunner.run(), since the shared Testcontainers-backed integration
 * context only runs that once, at startup. The full 13-legacy-id sweep and the seedBranding()
 * dark-key-seeding behavior live in SettingsSeederIntegrationTest instead (real Postgres).
 *
 * All changes now land through a single settingsService.setAll(Map) call (see
 * SettingsSeeder#migrateThemeDefaults), so every test here captures that map instead of
 * verifying individual set() calls.
 *
 * LENIENT: the migration loops over all 6 color roles every run, so most tests only stub the
 * handful of keys they actually care about and rely on Mockito's default null for the rest
 * (meaning "key doesn't exist / not customized") - exactly the real-world shape this seeder has
 * to handle.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class SettingsSeederTest {

    @Mock
    private SettingsService settingsService;

    @Mock
    private AppProperties appProperties;

    @SuppressWarnings("unchecked")
    private Map<String, SettingsService.SettingUpdate> captureUpdates() {
        ArgumentCaptor<Map<String, SettingsService.SettingUpdate>> captor = ArgumentCaptor.forClass(Map.class);
        verify(settingsService).setAll(captor.capture());
        return captor.getValue();
    }

    private static String valueOf(Map<String, SettingsService.SettingUpdate> updates, String key) {
        SettingsService.SettingUpdate update = updates.get(key);
        return update != null ? update.value() : null;
    }

    // ── V1 (Issue #20 WCAG color fixes) ─────────────────────────────────────────────────────

    @Test
    void migrateThemeDefaults_whenStoredValueMatchesOldDefault_updatesToNewDefault() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("ocean");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#0EA5E9");
        when(settingsService.getOrNull("branding.secondaryColor")).thenReturn("#14B8A6");

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertEquals("#0D99D8", valueOf(updates, "branding.primaryColor"));
        assertEquals("#12A191", valueOf(updates, "branding.secondaryColor"));
        assertEquals("2", valueOf(updates, "system.theme.migrationVersion"));
    }

    @Test
    void migrateThemeDefaults_whenStoredValueWasCustomized_leavesThatKeyUnchanged() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("ocean");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#123456"); // user-edited
        when(settingsService.getOrNull("branding.secondaryColor")).thenReturn("#14B8A6"); // still the old default

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertFalse(updates.containsKey("branding.primaryColor"));
        assertEquals("#12A191", valueOf(updates, "branding.secondaryColor"));
        assertEquals("2", valueOf(updates, "system.theme.migrationVersion"));
    }

    @Test
    void migrateThemeDefaults_forPresetWithNoColorFixes_onlyBumpsVersion() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("classic");

        seeder.migrateThemeDefaults();

        // classic's V1 fixes are a no-op, but V2 still runs in the same pass (version 0 < 2) and
        // classic's own base colors ARE unchanged defaults here (unstubbed getOrNull -> null, so
        // they don't match the old default either) - nothing branding.* gets set either way.
        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertEquals(1, updates.size());
        assertEquals("2", valueOf(updates, "system.theme.migrationVersion"));
    }

    @Test
    void migrateThemeDefaults_whenStoredMigrationVersionIsNotNumeric_treatsAsZero_andDoesNotThrow() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("corrupted");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("classic");

        assertDoesNotThrow(seeder::migrateThemeDefaults);

        assertEquals("2", valueOf(captureUpdates(), "system.theme.migrationVersion"));
    }

    @Test
    void migrateThemeDefaults_whenFullyMigrated_doesNothing() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("2");

        seeder.migrateThemeDefaults();

        verify(settingsService, never()).setAll(any());
    }

    // ── V2 (Issue #22 13-to-5 catalog collapse) ─────────────────────────────────────────────

    @Test
    void migrateThemeDefaults_v2_remapsRenamedLegacyId_evenWhenColorsWereCustomized() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("tech-blue-magenta");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#000000"); // customized

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertEquals("ocean", valueOf(updates, "branding.theme.active"));
        assertFalse(updates.containsKey("branding.primaryColor"));
        assertFalse(updates.containsKey("branding.primaryColorDark"));
        assertEquals("2", valueOf(updates, "system.theme.migrationVersion"));
    }

    @Test
    void migrateThemeDefaults_v2_upgradesUnchangedLegacyDefaults_toNewPaletteIncludingDark() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("ocean");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#0D99D8");
        when(settingsService.getOrNull("branding.secondaryColor")).thenReturn("#12A191");
        when(settingsService.getOrNull("branding.accentColor")).thenReturn("#22C55E");
        when(settingsService.getOrNull("branding.backgroundColor")).thenReturn("#F8FAFC");
        when(settingsService.getOrNull("branding.surfaceColor")).thenReturn("#FFFFFF");
        when(settingsService.getOrNull("branding.textColor")).thenReturn("#0F172A");

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertFalse(updates.containsKey("branding.theme.active")); // ocean -> ocean, no-op
        assertEquals("#075985", valueOf(updates, "branding.primaryColor"));
        assertEquals("#7DD3FC", valueOf(updates, "branding.primaryColorDark"));
        assertEquals("#0F766E", valueOf(updates, "branding.secondaryColor"));
        assertEquals("#5EEAD4", valueOf(updates, "branding.secondaryColorDark"));
        assertEquals("#0891B2", valueOf(updates, "branding.accentColor"));
        assertEquals("#22D3EE", valueOf(updates, "branding.accentColorDark"));
        assertEquals("#F0F7FA", valueOf(updates, "branding.backgroundColor"));
        assertEquals("#081C29", valueOf(updates, "branding.backgroundColorDark"));
        assertEquals("#122D3C", valueOf(updates, "branding.surfaceColorDark"));
        assertEquals("#102A43", valueOf(updates, "branding.textColor"));
        assertEquals("#E0F2FE", valueOf(updates, "branding.textColorDark"));
        assertEquals("2", valueOf(updates, "system.theme.migrationVersion"));
    }

    @Test
    void migrateThemeDefaults_v2_treatsEachColorRoleIndependently() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("forest");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#16A34A"); // unchanged old default
        when(settingsService.getOrNull("branding.secondaryColor")).thenReturn("#1CA34E"); // unchanged old default
        when(settingsService.getOrNull("branding.accentColor")).thenReturn("#CUSTOM1"); // customized

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertEquals("#166534", valueOf(updates, "branding.primaryColor"));
        assertEquals("#86EFAC", valueOf(updates, "branding.primaryColorDark"));
        assertEquals("#4D7C0F", valueOf(updates, "branding.secondaryColor"));
        assertEquals("#BEF264", valueOf(updates, "branding.secondaryColorDark"));
        assertFalse(updates.containsKey("branding.accentColor"));
        assertFalse(updates.containsKey("branding.accentColorDark"));
        // background/surface/text are unstubbed (null) here, i.e. not the old forest default either
        assertFalse(updates.containsKey("branding.backgroundColor"));
        assertFalse(updates.containsKey("branding.textColor"));
    }

    @Test
    void migrateThemeDefaults_v2_lightEligibleButDarkWasCustomized_upgradesLightOnly_preservesDarkOverride() {
        // Regression test for the light/dark coupling bug: a user who customized ONLY the dark
        // primary color (light left at ocean's stock default) must keep that dark customization -
        // the old code blindly overwrote both whenever light matched, with no check of dark at all.
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("ocean");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#0D99D8"); // stock old default
        when(settingsService.getOrNull("branding.primaryColorDark")).thenReturn("#FF00FF"); // user's own dark override

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertEquals("#075985", valueOf(updates, "branding.primaryColor")); // light still upgrades
        assertFalse(updates.containsKey("branding.primaryColorDark")); // dark override untouched
    }

    @Test
    void migrateThemeDefaults_v2_lightCustomized_darkEmpty_leavesDarkEmptyInsteadOfPinningFixedValue() {
        // Light was customized (so it's NOT eligible for upgrade) and dark was never set (empty
        // sentinel). Dark must NOT be force-filled with the new theme's fixed dark default here -
        // that would stop it auto-deriving from the user's own custom light color.
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("ocean");
        when(settingsService.getOrNull("branding.primaryColor")).thenReturn("#123456"); // customized
        when(settingsService.getOrNull("branding.primaryColorDark")).thenReturn(""); // never customized

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertFalse(updates.containsKey("branding.primaryColor"));
        assertFalse(updates.containsKey("branding.primaryColorDark"));
    }

    @Test
    void migrateThemeDefaults_v2_unknownOrCustomActiveId_leavesAllColorsAndIdUntouched() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("my-custom-preset");

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertFalse(updates.containsKey("branding.theme.active"));
        assertEquals(1, updates.size());
        assertEquals("2", valueOf(updates, "system.theme.migrationVersion"));
    }

    @Test
    void migrateThemeDefaults_v2_customMode_skipsEntirely_evenWhenColorsStillMatchOldDefault() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("1");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("custom");
        // Custom Mode short-circuits before reading theme.active or any color key at all - no
        // further stubs needed (and none would be read even if present).

        seeder.migrateThemeDefaults();

        Map<String, SettingsService.SettingUpdate> updates = captureUpdates();
        assertFalse(updates.containsKey("branding.theme.active"));
        assertFalse(updates.containsKey("branding.primaryColor"));
        assertEquals(1, updates.size());
        assertEquals("2", valueOf(updates, "system.theme.migrationVersion"));
    }

    // ── Concurrency / atomicity ──────────────────────────────────────────────────────────────

    @Test
    void migrateThemeDefaults_whenAnotherInstanceAlreadyCommittedTheSameMigration_doesNotThrow() {
        // setAll is @Transactional: a conflict on the migration-version row (another instance,
        // e.g. a concurrently starting replica, already migrated and committed first) rolls the
        // whole batch back. The seeder must treat that as a benign "nothing left to do", not
        // let an application-startup CommandLineRunner crash on it.
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("classic");
        when(settingsService.setAll(any())).thenThrow(new ObjectOptimisticLockingFailureException(AppSetting.class, "system.theme.migrationVersion"));

        assertDoesNotThrow(seeder::migrateThemeDefaults);
    }

    @Test
    void migrateThemeDefaults_passesCurrentVersionAsExpectedVersionForMigrationVersionKey() {
        SettingsSeeder seeder = new SettingsSeeder(settingsService, appProperties);
        when(settingsService.get("system.theme.migrationVersion", "0")).thenReturn("0");
        when(settingsService.get("branding.theme.mode", "preset")).thenReturn("preset");
        when(settingsService.get("branding.theme.active", "classic")).thenReturn("classic");
        when(settingsService.getVersionOrNull("system.theme.migrationVersion")).thenReturn(7L);

        seeder.migrateThemeDefaults();

        SettingsService.SettingUpdate update = captureUpdates().get("system.theme.migrationVersion");
        assertEquals(7L, update.expectedVersion());
    }
}
