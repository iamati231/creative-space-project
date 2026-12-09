package de.creativespace.backend.settings;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Which keys the write lock guards and when it is on (#33); the controllers' use of it is tested over HTTP. */
class LegacyWriteLockTest {

    private final SettingsService settings = mock(SettingsService.class);
    private final LegacyWriteLock lock = new LegacyWriteLock(settings);

    private void flag(String value) {
        when(settings.getOrNull(LegacyWriteLock.KEY)).thenReturn(value);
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
            "content.blog.posts.draft.0.title", "content.blog.posts.draft", "seo.metaTitle", "seo.og.image", "content.x"})
    void guards_theContentAndSeoPrefixes_includingDraftsAndTemporaryRows(String key) {
        flag("true");

        assertTrue(lock.blocks(key));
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
        lock.blocksAny(List.of("branding.primaryColor", "nav.home"));

        verify(settings, never()).getOrNull(anyString());
    }

    @Test
    void theRefusal_isLocked423_withTheReason() {
        var response = lock.<Void>refusal();

        assertEquals(HttpStatus.LOCKED, response.getStatusCode());
        assertFalse(response.getBody().success());
        assertEquals(LegacyWriteLock.MESSAGE, response.getBody().message());
    }
}
