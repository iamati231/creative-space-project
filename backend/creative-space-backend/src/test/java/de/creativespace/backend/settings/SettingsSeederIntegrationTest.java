package de.creativespace.backend.settings;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Real-DB counterpart to SettingsSeederTest (which mocks SettingsService): proves the migration's
 * data-integrity guarantees through the real SettingsService/Postgres - exact historical palettes
 * for all 13 legacy ids, Custom Mode awareness, dark-customization preservation, atomic rollback
 * under concurrent application starts, and that a missing dark key gets the ACTIVE theme's own
 * designed palette at seed time, never a blanket Classic Indigo default.
 *
 * Every test snapshots the full set of theme-related keys up front and restores them in a
 * finally block (see snapshotThemeKeys/restoreThemeKeys), so no test can leak state into another
 * regardless of which of the 12 color keys (or theme.active/theme.mode/migrationVersion) it
 * happens to touch.
 */
class SettingsSeederIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private SettingsSeeder settingsSeeder;

    @Autowired
    private SettingsService settingsService;

    @Autowired
    private AppSettingRepository repository;

    private static final List<String> THEME_SNAPSHOT_KEYS = buildSnapshotKeys();

    private static List<String> buildSnapshotKeys() {
        List<String> keys = new ArrayList<>(List.of(
                "branding.theme.active", "branding.theme.mode", "system.theme.migrationVersion"));
        for (SettingsSeeder.RoleMapping role : SettingsSeeder.THEME_ROLES) {
            keys.add(role.lightKey());
            keys.add(role.darkKey());
        }
        return keys;
    }

    private Map<String, String> snapshotThemeKeys() {
        Map<String, String> snapshot = new HashMap<>();
        for (String key : THEME_SNAPSHOT_KEYS) {
            snapshot.put(key, settingsService.getOrNull(key));
        }
        return snapshot;
    }

    private void restoreThemeKeys(Map<String, String> snapshot) {
        snapshot.forEach(this::restore);
    }

    private void setRoleColors(SettingsSeeder.RoleDefaults colors) {
        for (SettingsSeeder.RoleMapping role : SettingsSeeder.THEME_ROLES) {
            settingsService.set(role.lightKey(), role.accessor().apply(colors));
        }
    }

    private void clearAllDarkKeys() {
        for (SettingsSeeder.RoleMapping role : SettingsSeeder.THEME_ROLES) {
            settingsService.set(role.darkKey(), "");
        }
    }

    @Test
    void run_onExistingPreOverhaulInstallation_addsNewKeysWithoutTouchingCustomizations() {
        Map<String, String> snapshot = snapshotThemeKeys();
        String origPresets = settingsService.getOrNull("branding.theme.presets");
        try {
            // Simulate a pre-overhaul install: the new keys don't exist yet, and the admin has
            // genuinely customized one of the six original color keys plus the presets JSON.
            repository.deleteById("branding.primaryColorDark");
            repository.deleteById("system.theme.migrationVersion");
            String customColor = "#123456";
            String legacyPresets = "[{\"id\":\"classic\",\"label\":\"Old Classic Only\"}]";
            settingsService.set("branding.theme.active", "classic");
            settingsService.set("branding.primaryColor", customColor);
            settingsService.set("branding.theme.presets", legacyPresets);

            settingsSeeder.run();

            assertTrue(repository.existsById("branding.primaryColorDark"), "missing override key must be seeded");
            // Classic Indigo (Issue #22) ships a real, deliberately-designed dark palette, not an
            // empty "no override" placeholder - a freshly (re-)seeded key gets that real default
            // because "classic" is the active theme here.
            assertEquals("#A5B4FC", settingsService.getOrNull("branding.primaryColorDark"));
            assertTrue(repository.existsById("system.theme.migrationVersion"), "missing migration-version key must be seeded");
            assertEquals(customColor, settingsService.getOrNull("branding.primaryColor"), "customized key must survive re-seeding untouched");
            assertEquals(legacyPresets, settingsService.getOrNull("branding.theme.presets"), "existing presets JSON must survive re-seeding untouched");
        } finally {
            restoreThemeKeys(snapshot);
            restore("branding.theme.presets", origPresets);
        }
    }

    /**
     * Review point #3: a missing dark key must get the palette of whichever theme is ACTUALLY
     * active, never a hardcoded Classic Indigo literal regardless of that.
     */
    @Test
    void run_onExistingForestInstallation_seedsForestDarkDefaults_notClassicIndigo() {
        Map<String, String> snapshot = snapshotThemeKeys();
        try {
            repository.deleteById("branding.primaryColorDark");
            repository.deleteById("branding.backgroundColorDark");
            settingsService.set("branding.theme.active", "forest");

            settingsSeeder.run();

            SettingsSeeder.RoleDefaults forestDark = SettingsSeeder.NEW_THEME_DARK.get("forest");
            assertEquals(forestDark.primary(), settingsService.getOrNull("branding.primaryColorDark"));
            assertEquals(forestDark.background(), settingsService.getOrNull("branding.backgroundColorDark"));
        } finally {
            restoreThemeKeys(snapshot);
        }
    }

    /**
     * Issue #22 acceptance criterion: every one of the 13 pre-#22 legacy preset ids must migrate
     * to one of the 5 canonical ids, through the real SettingsService/Postgres - not just the
     * mocked arithmetic in SettingsSeederTest - and running the migration again afterwards must
     * be a true no-op (idempotent against the real, persisted migrationVersion).
     */
    @ParameterizedTest(name = "legacy preset id \"{0}\"")
    @ValueSource(strings = {
            "classic", "neon-energy", "ocean", "tech-blue-magenta", "pastel-turquoise",
            "minimal", "minimal-black-red", "sunset", "navy-beige-orange", "conversion-classic",
            "forest", "fresh-peach-forest", "calm-mint-rose"
    })
    void migrateThemeDefaults_forEveryLegacyId_endsOnAValidCanonicalIdAndIsIdempotent(String legacyId) {
        Map<String, String> snapshot = snapshotThemeKeys();
        try {
            settingsService.set("branding.theme.active", legacyId);
            repository.deleteById("system.theme.migrationVersion"); // force a fresh migration run

            settingsSeeder.migrateThemeDefaults();

            String resultingId = settingsService.getOrNull("branding.theme.active");
            assertTrue(Set.of("classic", "ocean", "minimal", "sunset", "forest").contains(resultingId),
                    "legacy id \"" + legacyId + "\" must remap to one of the 5 canonical ids, was: " + resultingId);
            assertEquals("2", settingsService.getOrNull("system.theme.migrationVersion"));

            assertDoesNotThrow(settingsSeeder::migrateThemeDefaults, "re-running the migration must never throw");
            assertEquals(resultingId, settingsService.getOrNull("branding.theme.active"), "a second run must not change the result further");
        } finally {
            restoreThemeKeys(snapshot);
        }
    }

    /**
     * Review point #4: the full matrix, not just "did the id become valid" - every one of the 13
     * legacy ids' ACTUAL historical light palette (SettingsSeeder.LEGACY_THEME_DEFAULTS, the exact
     * shipped defaults), migrated through the real service, must land on the exact new light AND
     * dark value for every one of the 6 color roles, with the exact id remap.
     */
    @ParameterizedTest(name = "legacy preset id \"{0}\"")
    @ValueSource(strings = {
            "classic", "neon-energy", "ocean", "tech-blue-magenta", "pastel-turquoise",
            "minimal", "minimal-black-red", "sunset", "navy-beige-orange", "conversion-classic",
            "forest", "fresh-peach-forest", "calm-mint-rose"
    })
    void migrateThemeDefaults_forEveryLegacyId_migratesExactHistoricalPaletteToExactNewPalette(String legacyId) {
        Map<String, String> snapshot = snapshotThemeKeys();
        try {
            settingsService.set("branding.theme.active", legacyId);
            settingsService.set("branding.theme.mode", "preset");
            setRoleColors(SettingsSeeder.LEGACY_THEME_DEFAULTS.get(legacyId));
            clearAllDarkKeys();
            repository.deleteById("system.theme.migrationVersion");

            settingsSeeder.migrateThemeDefaults();

            String newId = SettingsSeeder.LEGACY_THEME_ID_MAP.get(legacyId);
            assertEquals(newId, settingsService.getOrNull("branding.theme.active"));

            SettingsSeeder.RoleDefaults expectedLight = SettingsSeeder.NEW_THEME_LIGHT.get(newId);
            SettingsSeeder.RoleDefaults expectedDark = SettingsSeeder.NEW_THEME_DARK.get(newId);
            for (SettingsSeeder.RoleMapping role : SettingsSeeder.THEME_ROLES) {
                assertEquals(role.accessor().apply(expectedLight), settingsService.getOrNull(role.lightKey()),
                        legacyId + " -> " + newId + ": light " + role.lightKey());
                assertEquals(role.accessor().apply(expectedDark), settingsService.getOrNull(role.darkKey()),
                        legacyId + " -> " + newId + ": dark " + role.darkKey());
            }
        } finally {
            restoreThemeKeys(snapshot);
        }
    }

    /**
     * Review point #1: a genuine dark-only customization must survive even when its light sibling
     * upgrades, through the real service - not just the mocked unit test.
     */
    @Test
    void migrateThemeDefaults_preservesGenuineDarkCustomization_whileStillUpgradingLight() {
        Map<String, String> snapshot = snapshotThemeKeys();
        try {
            settingsService.set("branding.theme.active", "navy-beige-orange");
            settingsService.set("branding.theme.mode", "preset");
            setRoleColors(SettingsSeeder.LEGACY_THEME_DEFAULTS.get("navy-beige-orange"));
            clearAllDarkKeys();
            String customDarkPrimary = "#FF00FF";
            settingsService.set("branding.primaryColorDark", customDarkPrimary);
            repository.deleteById("system.theme.migrationVersion");

            settingsSeeder.migrateThemeDefaults();

            assertEquals("sunset", settingsService.getOrNull("branding.theme.active"));
            assertEquals("#9A3412", settingsService.getOrNull("branding.primaryColor"), "light must still upgrade");
            assertEquals(customDarkPrimary, settingsService.getOrNull("branding.primaryColorDark"), "dark customization must survive");
            // An untouched sibling role still upgrades both light and dark as a pair.
            assertEquals("#A16207", settingsService.getOrNull("branding.secondaryColor"));
            assertEquals("#E7C49A", settingsService.getOrNull("branding.secondaryColorDark"));
        } finally {
            restoreThemeKeys(snapshot);
        }
    }

    /**
     * Review point #3: Custom Mode must be fully exempt, even when the stored colors happen to
     * still equal some legacy preset's exact old default.
     */
    @Test
    void migrateThemeDefaults_inCustomMode_leavesEverythingUntouched() {
        Map<String, String> snapshot = snapshotThemeKeys();
        try {
            settingsService.set("branding.theme.active", "navy-beige-orange");
            settingsService.set("branding.theme.mode", "custom");
            setRoleColors(SettingsSeeder.LEGACY_THEME_DEFAULTS.get("navy-beige-orange"));
            clearAllDarkKeys();
            repository.deleteById("system.theme.migrationVersion");

            settingsSeeder.migrateThemeDefaults();

            assertEquals("navy-beige-orange", settingsService.getOrNull("branding.theme.active"), "id must not remap in Custom Mode");
            assertEquals("#002B5B", settingsService.getOrNull("branding.primaryColor"), "colors must not change in Custom Mode");
            assertEquals("", settingsService.getOrNull("branding.primaryColorDark"));
            assertEquals("2", settingsService.getOrNull("system.theme.migrationVersion"), "version marker still advances");
        } finally {
            restoreThemeKeys(snapshot);
        }
    }

    /**
     * Review point #2: two application instances starting concurrently against the same,
     * genuinely-unmigrated state must never both partially apply the migration, and neither call
     * may let an exception escape (migrateThemeDefaults runs from a CommandLineRunner - throwing
     * would crash startup). One instance's batch wins atomically; the other's conflicts on the
     * migration-version row and rolls back entirely, so the end state is always fully migrated,
     * never a mix of old and new values.
     */
    @Test
    void migrateThemeDefaults_concurrentApplicationStarts_appliesAtomicallyExactlyOnce() throws Exception {
        Map<String, String> snapshot = snapshotThemeKeys();
        try {
            settingsService.set("branding.theme.active", "forest");
            settingsService.set("branding.theme.mode", "preset");
            setRoleColors(SettingsSeeder.LEGACY_THEME_DEFAULTS.get("forest"));
            clearAllDarkKeys();
            // Reset (not delete) so both threads observe the SAME real, pre-existing @Version -
            // deleting the row would remove the very optimistic-lock protection under test.
            settingsService.set("system.theme.migrationVersion", "0");

            int threadCount = 2;
            CountDownLatch ready = new CountDownLatch(threadCount);
            CountDownLatch go = new CountDownLatch(1);
            ExecutorService pool = Executors.newFixedThreadPool(threadCount);
            List<Future<Exception>> futures = new ArrayList<>();
            for (int i = 0; i < threadCount; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    try {
                        settingsSeeder.migrateThemeDefaults();
                        return null;
                    } catch (Exception e) {
                        return e;
                    }
                }));
            }
            ready.await();
            go.countDown();
            pool.shutdown();
            assertTrue(pool.awaitTermination(10, TimeUnit.SECONDS), "both migration attempts must finish promptly");

            for (Future<Exception> future : futures) {
                assertNull(future.get(), "migrateThemeDefaults must never let an exception escape a concurrent conflict");
            }

            assertEquals("2", settingsService.getOrNull("system.theme.migrationVersion"));
            assertEquals("forest", settingsService.getOrNull("branding.theme.active"));
            SettingsSeeder.RoleDefaults expectedLight = SettingsSeeder.NEW_THEME_LIGHT.get("forest");
            SettingsSeeder.RoleDefaults expectedDark = SettingsSeeder.NEW_THEME_DARK.get("forest");
            for (SettingsSeeder.RoleMapping role : SettingsSeeder.THEME_ROLES) {
                assertEquals(role.accessor().apply(expectedLight), settingsService.getOrNull(role.lightKey()),
                        "must be fully migrated, never a partial mix: " + role.lightKey());
                assertEquals(role.accessor().apply(expectedDark), settingsService.getOrNull(role.darkKey()),
                        "must be fully migrated, never a partial mix: " + role.darkKey());
            }
        } finally {
            restoreThemeKeys(snapshot);
        }
    }

    private void restore(String key, String originalValue) {
        if (originalValue == null) {
            repository.deleteById(key);
        } else {
            settingsService.set(key, originalValue);
        }
    }
}
