package de.creativespace.backend.settings;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * The last line of the cutover gate (#33). Every write of the settings table in this application ends in {@link SettingsService}:
 * the controller's single, bulk and publish paths, the seeder, the migration. A write that would switch
 * {@code system.pages.cutover} on is refused <em>there</em>, with the translation-parity blocker, whatever the caller did or did not
 * check first, so a path nobody has written yet cannot go around the gate either. The HTTP side of the same refusal (409, the code in
 * {@code data}, nothing changed, no {@code force}) is {@code CutoverGateTest}.
 */
class CutoverFloorTest extends AbstractIntegrationTest {

    private static final String CUTOVER = CutoverGate.KEY;
    private static final String OTHER = "x.cutover.floor.test";

    @Autowired
    private SettingsService settings;

    @Autowired
    private JdbcTemplate jdbc;

    private List<Map<String, Object>> original;

    @BeforeEach
    void startFromAnOffSwitch() {
        original = jdbc.queryForList("SELECT * FROM settings WHERE setting_key LIKE ? OR setting_key = ?", "%" + CUTOVER + "%", OTHER);
        deleteTheRowsOfThisTest();
        jdbc.update("INSERT INTO settings (setting_key, setting_value, category, description, version) VALUES (?, 'false', 'MIGRATION', 'x', 0)", CUTOVER);
        jdbc.update("INSERT INTO settings (setting_key, setting_value, category, description, version) VALUES (?, 'a', 'SYSTEM', 'x', 0)", OTHER);
    }

    private void deleteTheRowsOfThisTest() {
        jdbc.update("DELETE FROM settings WHERE setting_key LIKE ? OR setting_key = ?", "%" + CUTOVER + "%", OTHER);
    }

    @AfterEach
    void putTheRowsBack() {
        deleteTheRowsOfThisTest();
        for (Map<String, Object> row : original) {
            jdbc.update("INSERT INTO settings (setting_key, setting_value, category, description, updated_at, version) VALUES (?, ?, ?, ?, ?, ?)",
                    row.get("setting_key"), row.get("setting_value"), row.get("category"), row.get("description"), row.get("updated_at"), row.get("version"));
        }
    }

    private String stored(String key) {
        return jdbc.queryForList("SELECT setting_value FROM settings WHERE setting_key = ?", String.class, key).stream().findFirst().orElse(null);
    }

    private void assertRefusedWithTheTranslationParity(CutoverGate.Blocked refused) {
        assertEquals(List.of(CutoverGate.TRANSLATION_PARITY_BLOCKER), refused.blockers());
        assertEquals("false", stored(CUTOVER), "the cutover status is unchanged");
    }

    @ParameterizedTest
    @ValueSource(strings = {"true", "TRUE", "True", " true "})
    void set_refusesToSwitchItOn_inEverySpelling_andLeavesTheRowAlone(String spelling) {
        assertRefusedWithTheTranslationParity(assertThrows(CutoverGate.Blocked.class, () -> settings.set(CUTOVER, spelling)));
    }

    @Test
    void setWithAVersion_refusesToSwitchItOn_too() {
        Long version = settings.getVersionOrNull(CUTOVER);

        assertRefusedWithTheTranslationParity(assertThrows(CutoverGate.Blocked.class, () -> settings.set(CUTOVER, "true", version)));
        assertEquals(version, settings.getVersionOrNull(CUTOVER), "not even the version moved");
    }

    /** The row is last: a bulk write that wrote its rows one by one would have changed {@code OTHER} before it met the cutover. */
    @Test
    void setAll_refusesAsAWhole_andWritesNothingOfTheOtherRows() {
        Map<String, SettingsService.SettingUpdate> updates = new LinkedHashMap<>();
        updates.put(OTHER, new SettingsService.SettingUpdate("b", null));
        updates.put(CUTOVER, new SettingsService.SettingUpdate("true", null));

        assertRefusedWithTheTranslationParity(assertThrows(CutoverGate.Blocked.class, () -> settings.setAll(updates)));
        assertEquals("a", stored(OTHER));
    }

    @Test
    void publishDraft_refuses_andTheDraftItselfIsNoActivation() {
        assertDoesNotThrow(() -> settings.saveDraft(CUTOVER, "true"));
        assertEquals("true", stored(CUTOVER + ".draft"));

        assertRefusedWithTheTranslationParity(assertThrows(CutoverGate.Blocked.class, () -> settings.publishDraft(CUTOVER)));
    }

    @Test
    void initIfAbsent_doesNotSeedItOn_butSeedsItOff() {
        jdbc.update("DELETE FROM settings WHERE setting_key = ?", CUTOVER);

        CutoverGate.Blocked refused = assertThrows(CutoverGate.Blocked.class, () -> settings.initIfAbsent(CUTOVER, "true", "MIGRATION", "x"));

        assertEquals(List.of(CutoverGate.TRANSLATION_PARITY_BLOCKER), refused.blockers());
        assertNull(stored(CUTOVER), "no row was created");
        settings.initIfAbsent(CUTOVER, "false", "MIGRATION", "x");
        assertEquals("false", stored(CUTOVER));
    }

    @Test
    void aRowThatDoesNotExistYet_cannotBeCreatedOn_either() {
        jdbc.update("DELETE FROM settings WHERE setting_key = ?", CUTOVER);

        assertThrows(CutoverGate.Blocked.class, () -> settings.set(CUTOVER, "true"));

        assertNull(stored(CUTOVER));
    }

    /** The gate guards the way in. The way back, and writing "on" again while it is on, are not its business. */
    @Test
    void theWayBack_andRewritingItWhileItIsOn_passThrough() {
        jdbc.update("UPDATE settings SET setting_value = 'true' WHERE setting_key = ?", CUTOVER);

        assertDoesNotThrow(() -> settings.set(CUTOVER, "true"));
        assertDoesNotThrow(() -> settings.set(CUTOVER, "false"));
        assertEquals("false", stored(CUTOVER));
    }

    @Test
    void everyOtherKey_isUnaffected_whateverItsValue() {
        assertDoesNotThrow(() -> settings.set(OTHER, "true"));
        assertDoesNotThrow(() -> settings.set(CUTOVER + "x", "true"));
        assertDoesNotThrow(() -> settings.set("X." + CUTOVER, "true"));
    }
}
