package de.creativespace.backend.settings;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * The write lock's row has to exist before anything is written: a row that is not there cannot be locked, so
 * switching the lock on (an insert, then) would not wait for the writes in flight. V14 creates it.
 */
class LegacyWriteLockRowsTest extends AbstractIntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void flywaySeedsTheLockRowAndTheCutoverRow_asMigrationMarkers() {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT setting_key, category FROM settings WHERE setting_key IN (?, ?) ORDER BY setting_key",
                LegacyWriteLock.KEY, "system.pages.cutover");

        assertEquals(2, rows.size(), "both marker rows exist before the first migration run: " + rows);
        assertEquals("MIGRATION", rows.get(0).get("category"));
        assertEquals("MIGRATION", rows.get(1).get("category"));
    }
}
