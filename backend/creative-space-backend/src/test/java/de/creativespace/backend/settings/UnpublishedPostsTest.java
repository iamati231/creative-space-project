package de.creativespace.backend.settings;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;

/** The rules that keep unpublished blog posts off the public endpoints (#33); the endpoints are tested over HTTP. */
class UnpublishedPostsTest {

    private static final String TOMBSTONE = "{\"published\":false}";

    private static Map<String, String> rows(String... keyValue) {
        Map<String, String> rows = new LinkedHashMap<>();
        for (int i = 0; i < keyValue.length; i += 2) {
            rows.put(keyValue[i], keyValue[i + 1]);
        }
        return rows;
    }

    // ── hiddenIn ──────────────────────────────────────────────────────────────

    @Test
    void hiddenIn_isTheBooleanFalseAndNothingElse_likeThePostFilterOfTheSite() {
        String posts = "[{\"published\":false},{\"published\":\"false\"},{\"published\":null},{\"published\":0},{\"published\":true},"
                + "{\"title\":\"no flag\"},\"a string\",null,7,{\"published\":false}]";

        assertEquals(Set.of(0, 9), UnpublishedPosts.hiddenIn(posts));
    }

    @Test
    void hiddenIn_doesNotLookInsideAPost() {
        assertEquals(Set.of(), UnpublishedPosts.hiddenIn("[{\"meta\":{\"published\":false},\"list\":[{\"published\":false}]}]"));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "  ", "null", "{}", "{\"published\":false}", "\"x\"", "42", "[", "[{\"published\":false}", "[] []", "not json"})
    void hiddenIn_isEmptyForAnythingThatIsNotAPostArray(String value) {
        assertEquals(Set.of(), UnpublishedPosts.hiddenIn(value));
    }

    // ── redact ────────────────────────────────────────────────────────────────

    @Test
    void redact_reducesAFlaggedPostToTheTombstone_andKeepsPositionsAndThePublishedPostsUntouched() {
        String posts = "[{\"title\":\"A\"},{\"title\":\"geheim\",\"content\":\"x\",\"published\":false},{\"title\":\"C\",\"published\":true}]";

        assertEquals("[{\"title\":\"A\"}," + TOMBSTONE + ",{\"title\":\"C\",\"published\":true}]", UnpublishedPosts.redact(posts, Set.of()));
    }

    @Test
    void redact_alsoHidesWhatTheOriginalHides_whateverTheTranslationClaims_evenANonObject() {
        String translated = "[{\"title\":\"A\"},{\"title\":\"geheim\",\"published\":true},\"auch geheim\",{\"title\":\"D\"}]";

        assertEquals("[{\"title\":\"A\"}," + TOMBSTONE + "," + TOMBSTONE + ",{\"title\":\"D\"}]",
                UnpublishedPosts.redact(translated, Set.of(1, 2)));
    }

    @Test
    void redact_returnsTheSameStringWhenThereIsNothingToHide_whitespaceAndAll() {
        String posts = "[ {\"title\":\"A\", \"published\":true} ,\n {\"title\":\"B\"}, \"not a post\", 7 ]";

        assertSame(posts, UnpublishedPosts.redact(posts, Set.of()));
    }

    @Test
    void redact_isIdempotent() {
        String once = UnpublishedPosts.redact("[{\"title\":\"A\"},{\"title\":\"x\",\"published\":false}]", Set.of());

        assertSame(once, UnpublishedPosts.redact(once, Set.of(1)));
    }

    @Test
    void redact_ignoresPositionsThatDoNotExist() {
        String posts = "[{\"title\":\"A\"}]";

        assertSame(posts, UnpublishedPosts.redact(posts, Set.of(1, 5, 100)));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "  ", "null", "{}", "{\"title\":\"geheim\"}", "\"geheim\"", "42", "[", "[{\"title\":\"geheim\"", "[] []", "not geheim"})
    void redact_servesAnythingThatIsNotAPostArrayAsNoPosts_whichIsWhatTheSiteShowsForIt(String value) {
        assertEquals("[]", UnpublishedPosts.redact(value, Set.of()));
    }

    // ── redactTranslations ────────────────────────────────────────────────────

    @Test
    void redactTranslations_dropsTheRowsOfAHiddenPost_inBothKeyForms_andKeepsTheOthers() {
        Map<String, String> served = UnpublishedPosts.redactTranslations(rows(
                "content.blog.posts.0.title", "eins",
                "content.blog.posts.1.title", "geheim",
                "content.blog.posts.1.content", "geheim",
                "blog.posts.1.excerpt", "geheim",
                "content.blog.posts.1", "geheim",
                "content.blog.posts.2.title", "drei",
                "blog.posts.2.title", "drei",
                "nav.home", "Home"), "[{},{\"published\":false},{}]");

        assertEquals(rows("content.blog.posts.0.title", "eins", "content.blog.posts.2.title", "drei",
                "blog.posts.2.title", "drei", "nav.home", "Home"), served);
    }

    @Test
    void redactTranslations_dropsTheBlogManagersScratchRows_whateverTheirNumber() {
        Map<String, String> served = UnpublishedPosts.redactTranslations(rows(
                "content.blog.posts.draft.0.title", "geheim",
                "content.blog.posts.draft.12.content", "geheim",
                "content.blog.posts.draft", "geheim",
                "blog.posts.draft.0.title", "geheim",
                "content.blog.posts.0.title", "eins"), "[{}]");

        assertEquals(rows("content.blog.posts.0.title", "eins"), served);
    }

    @Test
    void redactTranslations_leavesRowsThatOnlyLookSimilar() {
        Map<String, String> similar = rows(
                "content.blog.postsX.1.title", "bleibt",
                "content.blog.posts.x", "bleibt",
                "content.blog.posts.length", "bleibt",
                "content.blog.draft.1", "bleibt",
                "my.blog.posts.1.title", "bleibt",
                "xcontent.blog.posts.1.title", "bleibt",
                "content.blog.sectionTitle", "bleibt",
                "content.blog.posts.99999999999.title", "bleibt");

        assertEquals(similar, UnpublishedPosts.redactTranslations(similar, "[{},{\"published\":false}]"));
    }

    @Test
    void redactTranslations_followsTheLanguagesOwnWholeRowToo_ForAPostOnlyItKnows() {
        Map<String, String> served = UnpublishedPosts.redactTranslations(rows(
                "content.blog.posts", "[{\"title\":\"A\"},{\"title\":\"B\"},{\"title\":\"geheim\",\"published\":false}]",
                "content.blog.posts.2.title", "geheim",
                "content.blog.posts.1.title", "B"), "[{},{}]");

        assertEquals(rows(
                "content.blog.posts", "[{\"title\":\"A\"},{\"title\":\"B\"}," + TOMBSTONE + "]",
                "content.blog.posts.1.title", "B"), served);
    }

    @Test
    void redactTranslations_handlesBothWholeRowKeysIndependently() {
        Map<String, String> served = UnpublishedPosts.redactTranslations(rows(
                "content.blog.posts", "[{\"title\":\"A\"},{\"title\":\"geheim\"}]",
                "blog.posts", "[{\"title\":\"A\"},{\"title\":\"geheim\"}]"), "[{},{\"published\":false}]");

        assertEquals(rows(
                "content.blog.posts", "[{\"title\":\"A\"}," + TOMBSTONE + "]",
                "blog.posts", "[{\"title\":\"A\"}," + TOMBSTONE + "]"), served);
    }

    @Test
    void redactTranslations_servesABrokenWholeRowAsNoPosts() {
        Map<String, String> served = UnpublishedPosts.redactTranslations(rows(
                "content.blog.posts", "[{\"title\":\"geheim\"",
                "blog.posts", ""), "[{}]");

        assertEquals(rows("content.blog.posts", "[]", "blog.posts", "[]"), served);
    }

    @Test
    void redactTranslations_withoutAnOriginal_stillFollowsTheWholeRow() {
        Map<String, String> served = UnpublishedPosts.redactTranslations(rows(
                "content.blog.posts", "[{\"title\":\"A\",\"published\":false}]",
                "content.blog.posts.0.title", "geheim"), null);

        assertEquals(rows("content.blog.posts", "[" + TOMBSTONE + "]"), served);
    }

    @Test
    void redactTranslations_ofNothing_isNothing() {
        assertEquals(Map.of(), UnpublishedPosts.redactTranslations(Map.of(), "[{\"published\":false}]"));
    }
}
