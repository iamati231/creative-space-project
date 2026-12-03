package de.creativespace.backend.settings;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Real-DB counterpart to SettingsSeederTest (which mocks SettingsService): proves that running
 * the seeder against an existing pre-Issue-#20 installation - missing the new override/migration
 * keys entirely, with a genuinely customized base color - only ADDS the missing keys and never
 * touches the customization, exactly as initIfAbsent promises.
 */
class SettingsSeederIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private SettingsSeeder settingsSeeder;

    @Autowired
    private SettingsService settingsService;

    @Autowired
    private AppSettingRepository repository;

    @Test
    void run_onExistingPreOverhaulInstallation_addsNewKeysWithoutTouchingCustomizations() {
        // The shared Testcontainers context already ran the seeder once at startup, so every key
        // below already has a value - capture it so this test can put it back afterwards.
        String origPrimaryColor = settingsService.getOrNull("branding.primaryColor");
        String origPresets = settingsService.getOrNull("branding.theme.presets");
        String origPrimaryColorDark = settingsService.getOrNull("branding.primaryColorDark");
        String origMigrationVersion = settingsService.getOrNull("system.theme.migrationVersion");

        try {
            // Simulate a pre-overhaul install: the new keys don't exist yet, and the admin has
            // genuinely customized one of the six original color keys plus the presets JSON.
            repository.deleteById("branding.primaryColorDark");
            repository.deleteById("system.theme.migrationVersion");
            String customColor = "#123456";
            String legacyPresets = "[{\"id\":\"classic\",\"label\":\"Old Classic Only\"}]";
            settingsService.set("branding.primaryColor", customColor);
            settingsService.set("branding.theme.presets", legacyPresets);

            settingsSeeder.run();

            assertTrue(repository.existsById("branding.primaryColorDark"), "missing override key must be seeded");
            // Classic Indigo (Issue #22) ships a real, deliberately-designed dark palette, not an
            // empty "no override" placeholder - a freshly (re-)seeded key gets that real default.
            assertEquals("#A5B4FC", settingsService.getOrNull("branding.primaryColorDark"));
            assertTrue(repository.existsById("system.theme.migrationVersion"), "missing migration-version key must be seeded");
            assertEquals(customColor, settingsService.getOrNull("branding.primaryColor"), "customized key must survive re-seeding untouched");
            assertEquals(legacyPresets, settingsService.getOrNull("branding.theme.presets"), "existing presets JSON must survive re-seeding untouched");
        } finally {
            restore("branding.primaryColor", origPrimaryColor);
            restore("branding.theme.presets", origPresets);
            restore("branding.primaryColorDark", origPrimaryColorDark);
            restore("system.theme.migrationVersion", origMigrationVersion);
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
        String origActive = settingsService.getOrNull("branding.theme.active");
        String origVersion = settingsService.getOrNull("system.theme.migrationVersion");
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
            restore("branding.theme.active", origActive);
            restore("system.theme.migrationVersion", origVersion);
        }
    }

    /**
     * Deep, real-service check for one representative renaming case (an old id whose colors were
     * never customized, folding into a DIFFERENT canonical id): both the id remap and the full
     * light+dark color upgrade must come through end-to-end, not just in the mocked unit test.
     */
    @Test
    void migrateThemeDefaults_forRenamedLegacyIdWithUnchangedColors_upgradesIdAndFullPaletteThroughRealService() {
        List<String> colorKeys = List.of(
                "branding.primaryColor", "branding.secondaryColor", "branding.accentColor",
                "branding.backgroundColor", "branding.surfaceColor", "branding.textColor");
        String origActive = settingsService.getOrNull("branding.theme.active");
        String origVersion = settingsService.getOrNull("system.theme.migrationVersion");
        Map<String, String> origColors = new HashMap<>();
        colorKeys.forEach(k -> origColors.put(k, settingsService.getOrNull(k)));

        try {
            settingsService.set("branding.theme.active", "navy-beige-orange");
            settingsService.set("branding.primaryColor", "#002B5B");
            settingsService.set("branding.secondaryColor", "#1A4A8A");
            settingsService.set("branding.accentColor", "#F2A900");
            settingsService.set("branding.backgroundColor", "#FAF8F5");
            settingsService.set("branding.surfaceColor", "#F4E1D2");
            settingsService.set("branding.textColor", "#002B5B");
            repository.deleteById("system.theme.migrationVersion");

            settingsSeeder.migrateThemeDefaults();

            assertEquals("sunset", settingsService.getOrNull("branding.theme.active"));
            assertEquals("#9A3412", settingsService.getOrNull("branding.primaryColor"));
            assertEquals("#FDBA74", settingsService.getOrNull("branding.primaryColorDark"));
            assertEquals("#A16207", settingsService.getOrNull("branding.secondaryColor"));
            assertEquals("#E7C49A", settingsService.getOrNull("branding.secondaryColorDark"));
            assertEquals("#B45309", settingsService.getOrNull("branding.accentColor"));
            assertEquals("#FB923C", settingsService.getOrNull("branding.accentColorDark"));
        } finally {
            colorKeys.forEach(k -> restore(k, origColors.get(k)));
            restore("branding.theme.active", origActive);
            restore("system.theme.migrationVersion", origVersion);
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
