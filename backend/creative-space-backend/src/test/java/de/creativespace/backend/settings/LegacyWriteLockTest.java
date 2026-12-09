package de.creativespace.backend.settings;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Which keys the write lock guards and when it is on (#33). How the controllers use it, and that a write already
 * running cannot slip through the switch (a row lock in PostgreSQL), is tested over HTTP against the database.
 */
class LegacyWriteLockTest {

    private final SettingsService settings = mock(SettingsService.class);
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
    private final LegacyWriteLock lock = new LegacyWriteLock(settings, jdbc, transactions);

    private void flag(String value) {
        when(settings.getOrNull(LegacyWriteLock.KEY)).thenReturn(value);
    }

    /** What the guarded write reads from the lock row inside its own transaction. */
    private void lockRow(String value) {
        when(jdbc.queryForList(anyString(), eq(String.class), eq(LegacyWriteLock.KEY))).thenReturn(Collections.singletonList(value));
    }

    @ParameterizedTest
    @ValueSource(strings = {"true", "TRUE", "True", "  true  "})
    void isOn_forTheFlagTrue_howeverItIsWritten(String value) {
        flag(value);

        assertTrue(lock.blocks("content.hero.title"));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"false", "", "  ", "yes", "1", "truee"})
    void isOff_forAnythingElse_andWhenTheRowIsMissing(String value) {
        flag(value);

        assertFalse(lock.blocks("content.hero.title"));
        assertFalse(lock.blocks("seo.metaTitle"));
        assertFalse(lock.blocksAny(List.of("content.hero.title", "seo.metaTitle")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"content.hero.title", "content.blog.posts", "content.blog.posts.0.title",
            "content.blog.posts.draft.0.title", "content.blog.posts.draft", "seo.metaTitle", "seo.og.image", "content.x",
            "content.page.blockOrder", "content.page.customSections", "content.contact.form", "content.about.paragraphs",
            // next to the header and the footer, but not under them
            "content.header", "content.footer", "content.headers.x", "content.footers.x", "content.headerx", "content.footerx.y"})
    void guards_theContentAndSeoPrefixes_includingDraftsAndTemporaryRows(String key) {
        flag("true");

        assertTrue(lock.blocks(key));
    }

    @ParameterizedTest
    @ValueSource(strings = {"content.header.brand", "content.header.navLinks", "content.header.navLinks.0.label",
            "content.footer.brand", "content.footer.tagline", "content.footer.copyright", "content.footer.navLinks",
            "content.footer.socials", "content.footer.socials.1.url"})
    void theHeaderAndTheFooter_stayWritable_evenWhenOn_becauseTheyAreNotPartOfThePages(String key) {
        flag("true");

        assertFalse(lock.blocks(key));
        assertFalse(lock.blocksAny(List.of(key, "content.footer.tagline")));
        assertTrue(lock.blocksAny(List.of(key, "content.hero.title")));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "content", "seo", "contents.hero", "contentx.hero", "seoo.metaTitle", "Content.hero.title",
            "SEO.metaTitle", "hero.title", "blog.posts.0.title", "nav.home", "branding.primaryColor",
            "feature.blog.enabled", LegacyWriteLock.KEY, "system.pages.cutover", "x.content.hero"})
    void leavesEveryOtherKeyWritable_evenWhenOn(String key) {
        flag("true");

        assertFalse(lock.blocks(key));
    }

    @Test
    void aBulkWrite_isRefusedAsAWhole_whenOneKeyIsGuarded() {
        flag("true");

        assertTrue(lock.blocksAny(List.of("branding.primaryColor", "content.hero.title")));
        assertTrue(lock.blocksAny(List.of("seo.metaTitle")));
        assertFalse(lock.blocksAny(List.of("branding.primaryColor", "feature.blog.enabled")));
        assertFalse(lock.blocksAny(List.of()));
    }

    @Test
    void aKeyItDoesNotGuard_costsNoDatabaseRead() {
        lock.blocks("branding.primaryColor");
        lock.blocks("content.footer.tagline");
        lock.blocksAny(List.of("branding.primaryColor", "nav.home", "content.header.brand"));

        verify(settings, never()).getOrNull(anyString());
    }

    // ── write: the guarded path reads the lock row inside its own transaction ──

    @Test
    void aKeyItDoesNotGuard_isWrittenAsItIs_withoutATransactionOrARead() {
        flag("true");

        assertEquals("done", lock.write("branding.primaryColor", () -> "done"));
        assertEquals("done", lock.write("content.footer.tagline", () -> "done"));
        assertEquals("done", lock.writeAll(List.of("nav.home", "content.header.brand"), () -> "done"));

        verifyNoInteractions(jdbc, transactions);
    }

    @ParameterizedTest
    @ValueSource(strings = {"true", "TRUE", "  true  "})
    void aGuardedWrite_isRefusedWhenTheLockRowSaysOn_andIsNotRun(String value) {
        lockRow(value);
        boolean[] written = {false};

        assertThrows(LegacyWriteLock.Locked.class, () -> lock.write("content.hero.title", () -> written[0] = true));
        assertThrows(LegacyWriteLock.Locked.class,
                () -> lock.writeAll(List.of("branding.primaryColor", "content.hero.title"), () -> written[0] = true));

        assertFalse(written[0]);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"false", "", "yes", "truee"})
    void aGuardedWrite_runsWhenTheLockRowIsOff(String value) {
        lockRow(value);

        assertEquals("done", lock.write("content.hero.title", () -> "done"));
        assertEquals("done", lock.writeAll(List.of("seo.metaTitle"), () -> "done"));
    }

    @Test
    void aGuardedWrite_runsWhenThereIsNoLockRowYet() {
        when(jdbc.queryForList(anyString(), eq(String.class), eq(LegacyWriteLock.KEY))).thenReturn(List.of());

        assertEquals("done", lock.write("content.hero.title", () -> "done"));
    }

    @Test
    void theRefusal_isLocked423_withTheReason() {
        var response = lock.<Void>refusal();

        assertEquals(HttpStatus.LOCKED, response.getStatusCode());
        assertFalse(response.getBody().success());
        assertEquals(LegacyWriteLock.MESSAGE, response.getBody().message());
    }
}
