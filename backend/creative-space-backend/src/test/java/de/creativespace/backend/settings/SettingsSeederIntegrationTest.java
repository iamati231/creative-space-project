package de.creativespace.backend.settings;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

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
            assertEquals("", settingsService.getOrNull("branding.primaryColorDark"));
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

    private void restore(String key, String originalValue) {
        if (originalValue == null) {
            repository.deleteById(key);
        } else {
            settingsService.set(key, originalValue);
        }
    }
}
