package de.creativespace.backend.settings;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Settings round-trip through the real service -> repository -> Postgres (Flyway-migrated
 * "settings" table), not mocks - this is what would have caught a setting_key/value column
 * mismatch between AppSetting and the migrations.
 */
class SettingsServiceIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private SettingsService settingsService;

    @Test
    void setThenGet_roundTripsThroughRealDatabase() {
        settingsService.set("integration.test.key", "integration-test-value");

        String value = settingsService.get("integration.test.key", null);

        assertEquals("integration-test-value", value);
    }
}
