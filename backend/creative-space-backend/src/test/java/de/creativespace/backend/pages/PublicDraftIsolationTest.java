package de.creativespace.backend.pages;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Draft isolation (#33): nothing of an unpublished post, or of a draft in general, is readable through a
 * public endpoint. Before this, {@code /api/public/content} returned every post with {@code published:false}
 * in full and {@code /api/public/translations/{lang}} the rows that go with it; the site only hid them in
 * the browser. A hidden post stays in the array as {@code {"published":false}}: the translation keys are
 * index based and the site filters on {@code published !== false}.
 */
class PublicDraftIsolationTest extends AbstractLegacyMigrationTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String POSTS_KEY = "content.blog.posts";
    private static final AtomicInteger NEXT_CLIENT = new AtomicInteger(1);

    /** A published post, a draft and a published post: the draft has text nobody may read. */
    private static final String POSTS = "[{\"title\":\"Veröffentlicht Eins\",\"excerpt\":\"Auszug eins\",\"content\":\"Text eins\",\"published\":true},"
            + "{\"title\":\"Geheimer Entwurf\",\"excerpt\":\"Geheimer Auszug\",\"content\":\"Geheimer Text\",\"published\":false},"
            + "{\"title\":\"Veröffentlicht Drei\",\"excerpt\":\"Auszug drei\",\"content\":\"Text drei\"}]";

    /** Every string of the draft, in every language and in every row the Blog manager writes. */
    private static final List<String> SECRETS = List.of("Geheimer Entwurf", "Geheimer Auszug", "Geheimer Text",
            "Secret draft", "Secret excerpt", "Secret text", "Scratch secret", "Leaf path secret",
            "Brouillon secret", "Extrait secret", "Brouillon seulement en francais", "Segundo visible", "Bozza segreta", "Segundo visivel");

    private static final List<String> LANGUAGES = List.of("de", "en", "fr", "es", "it", "pt", "xx");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private LegacyPagesMigration migration;

    private String client;

    @BeforeEach
    void fixture() {
        // every test gets its own client address, so the public rate limit (60 a minute, shared by the whole JVM) never gets in the way
        client = "10.33." + (NEXT_CLIENT.get() / 200) + "." + (NEXT_CLIENT.getAndIncrement() % 200 + 1);
        set(POSTS_KEY, POSTS);

        // English: one leaf row per field, the draft's too; plus the rows of the post being written and a leaf-path variant
        translate("content.blog.posts.0.title", "en", "Published one");
        translate("content.blog.posts.1.title", "en", "Secret draft");
        translate("content.blog.posts.1.excerpt", "en", "Secret excerpt");
        translate("content.blog.posts.1.content", "en", "Secret text");
        translate("content.blog.posts.2.title", "en", "Published three");
        translate("content.blog.posts.draft.0.title", "en", "Scratch secret");
        translate("blog.posts.1.title", "en", "Leaf path secret");
        // the Blog manager's scratch row of the source language
        translate("content.blog.posts.draft.0.title", "de", "Scratch secret");
        // French: a whole row; its second post is the draft, its fourth exists only here and is a draft too
        translate(POSTS_KEY, "fr", "[{\"title\":\"Publié un\",\"published\":true},{\"title\":\"Brouillon secret\",\"excerpt\":\"Extrait secret\",\"published\":false},"
                + "{\"title\":\"Publié trois\"},{\"title\":\"Brouillon seulement en francais\",\"published\":false}]");
        // Spanish: a whole row that calls the draft published: the German original decides
        translate(POSTS_KEY, "es", "[{\"title\":\"Publicado uno\"},{\"title\":\"Segundo visible\",\"published\":true},{\"title\":\"Publicado tres\"}]");
        // Italian: the whole row under the key the content endpoint itself looks up
        translate("blog.posts", "it", "[{\"title\":\"Pubblicato uno\"},{\"title\":\"Bozza segreta\",\"published\":false},{\"title\":\"Pubblicato tre\"}]");
        // Portuguese: the same under the key the content endpoint looks up, but it calls the draft published
        translate("blog.posts", "pt", "[{\"title\":\"Publicado um\"},{\"title\":\"Segundo visivel\",\"published\":true},{\"title\":\"Publicado tres\"}]");
    }

    private String publicGet(String path) throws Exception {
        return mockMvc.perform(get(path).with(request -> {
                    request.setRemoteAddr(client);
                    return request;
                }))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
    }

    private void retranslate(String key, String lang, String value) {
        assertEquals(1, jdbc.update("UPDATE translations SET trans_value = ? WHERE trans_key = ? AND lang_code = ?", value, key, lang));
    }

    private static void assertNoSecret(String path, String body) {
        for (String secret : SECRETS) {
            assertFalse(body.contains(secret), path + " serves '" + secret + "'");
        }
    }

    private JsonNode data(String path) throws Exception {
        return JSON.readTree(publicGet(path)).get("data");
    }

    // ── /api/public/content ───────────────────────────────────────────────────

    @Test
    void publicContent_carriesNoUnpublishedPost_inAnyLanguage() throws Exception {
        for (String lang : LANGUAGES) {
            String path = "/api/public/content?lang=" + lang;
            assertNoSecret(path, publicGet(path));
        }
        assertNoSecret("/api/public/content", publicGet("/api/public/content"));
    }

    @Test
    void publicContent_keepsAPublishedPostWordForWord_andTheDraftsPlaceAsATombstone() throws Exception {
        JsonNode original = JSON.readTree(POSTS);

        JsonNode served = JSON.readTree(data("/api/public/content").get(POSTS_KEY).stringValue());

        assertEquals(3, served.size());
        assertEquals(original.get(0), served.get(0));
        assertEquals(JSON.readTree("{\"published\":false}"), served.get(1));
        assertEquals(original.get(2), served.get(2));
    }

    @Test
    void publicContent_inALanguageWithAWholeRow_servesThatRowMinusTheDraft() throws Exception {
        JsonNode served = JSON.readTree(data("/api/public/content?lang=it").get(POSTS_KEY).stringValue());

        assertEquals(3, served.size());
        assertEquals("Pubblicato uno", served.get(0).get("title").stringValue());
        assertEquals(JSON.readTree("{\"published\":false}"), served.get(1));
        assertEquals("Pubblicato tre", served.get(2).get("title").stringValue());
    }

    @Test
    void publicContent_inALanguageWhoseWholeRowCallsTheDraftPublished_theGermanOriginalDecides() throws Exception {
        JsonNode served = JSON.readTree(data("/api/public/content?lang=pt").get(POSTS_KEY).stringValue());

        assertEquals(3, served.size());
        assertEquals("Publicado um", served.get(0).get("title").stringValue());
        assertEquals(JSON.readTree("{\"published\":false}"), served.get(1));
        assertEquals("Publicado tres", served.get(2).get("title").stringValue());
    }

    @Test
    void publicContent_withoutAnyDraft_isByteForByteWhatItWas() throws Exception {
        String allPublished = "[{\"title\":\"A\",\"published\":true}, {\"title\":\"B\"}]";
        set(POSTS_KEY, allPublished);

        assertEquals(allPublished, data("/api/public/content").get(POSTS_KEY).stringValue());
    }

    @Test
    void onlyTheBooleanFalseHidesAPost_exactlyAsOnTheSite() throws Exception {
        // the site filters on post?.published !== false, so a string, a null or a number is still shown
        String odd = "[{\"title\":\"S\",\"published\":\"false\"},{\"title\":\"N\",\"published\":null},{\"title\":\"Z\",\"published\":0}]";
        set(POSTS_KEY, odd);

        assertEquals(odd, data("/api/public/content").get(POSTS_KEY).stringValue());
    }

    @Test
    void aPostBecomesVisibleAgain_theMomentItIsPublished() throws Exception {
        assertNoSecret("before", publicGet("/api/public/content"));

        set(POSTS_KEY, POSTS.replace("\"published\":false", "\"published\":true"));

        assertTrue(publicGet("/api/public/content").contains("Geheimer Entwurf"));
        assertEquals("Secret draft", data("/api/public/translations/en").get("content.blog.posts.1.title").stringValue());
    }

    // ── /api/public/translations/{lang} ───────────────────────────────────────

    @Test
    void publicTranslations_carryNoRowOfAnUnpublishedPost_inAnyLanguage() throws Exception {
        for (String lang : LANGUAGES) {
            String path = "/api/public/translations/" + lang;
            assertNoSecret(path, publicGet(path));
        }
    }

    @Test
    void publicTranslations_dropOnlyTheRowsOfDraftsAndScratch_everythingElseIsUnchanged() throws Exception {
        Map<String, String> expected = new HashMap<>();
        translationRepository.findByLangCode("en").forEach(row -> expected.put(row.getKey(), row.getValue() == null ? "" : row.getValue()));
        List.of("content.blog.posts.1.title", "content.blog.posts.1.excerpt", "content.blog.posts.1.content",
                "content.blog.posts.draft.0.title", "blog.posts.1.title").forEach(expected::remove);

        JsonNode served = data("/api/public/translations/en");

        Map<String, String> actual = new HashMap<>();
        served.properties().forEach(entry -> actual.put(entry.getKey(), entry.getValue().stringValue()));
        assertEquals(expected, actual);
        assertEquals("Published one", actual.get("content.blog.posts.0.title"));
        assertEquals("Published three", actual.get("content.blog.posts.2.title"));
    }

    @Test
    void publicTranslations_ofTheSourceLanguage_dropTheBlogManagersScratchRow() throws Exception {
        assertFalse(data("/api/public/translations/de").has("content.blog.posts.draft.0.title"));
    }

    @Test
    void publicTranslations_tombstoneADraftInAWholeRow_andKeepThePositions() throws Exception {
        JsonNode fr = JSON.readTree(data("/api/public/translations/fr").get(POSTS_KEY).stringValue());

        assertEquals(4, fr.size());
        assertEquals("Publié un", fr.get(0).get("title").stringValue());
        assertEquals(JSON.readTree("{\"published\":false}"), fr.get(1));
        assertEquals("Publié trois", fr.get(2).get("title").stringValue());
        assertEquals(JSON.readTree("{\"published\":false}"), fr.get(3));
    }

    @Test
    void aWholeRowThatCallsTheDraftPublished_isNotBelieved_theGermanOriginalDecides() throws Exception {
        JsonNode es = JSON.readTree(data("/api/public/translations/es").get(POSTS_KEY).stringValue());

        assertEquals("Publicado uno", es.get(0).get("title").stringValue());
        assertEquals(JSON.readTree("{\"published\":false}"), es.get(1));
        assertEquals("Publicado tres", es.get(2).get("title").stringValue());
    }

    @Test
    void aWholeRowThatIsNotAPostArray_isServedAsNoPosts_whichIsWhatTheSiteShowsForIt() throws Exception {
        retranslate(POSTS_KEY, "fr", "{\"title\":\"Brouillon secret\"");
        retranslate(POSTS_KEY, "es", "{\"title\":\"Segundo visible\"}");
        retranslate("blog.posts", "it", "");

        assertEquals("[]", data("/api/public/translations/fr").get(POSTS_KEY).stringValue());
        assertEquals("[]", data("/api/public/translations/es").get(POSTS_KEY).stringValue());
        assertEquals("[]", data("/api/public/content?lang=it").get(POSTS_KEY).stringValue());
    }

    // ── Everything else a visitor can read ────────────────────────────────────

    @Test
    void aDraftOfASetting_isNotServedByAnyPublicEndpoint() throws Exception {
        settings.saveDraft("content.hero.title", "GEHEIMER HERO ENTWURF");
        settings.saveDraft("content.page.blockOrder", "GEHEIME REIHENFOLGE");

        for (String path : List.of("/api/public/content", "/api/public/content?lang=en", "/api/public/settings",
                "/api/public/settings/ui", "/api/public/branding", "/api/public/languages")) {
            String body = publicGet(path);
            assertFalse(body.contains("GEHEIMER HERO ENTWURF"), path);
            assertFalse(body.contains("GEHEIME REIHENFOLGE"), path);
        }
    }

    @Test
    void aMigratedDraftPost_isNotReachableThroughThePagesApiEither() throws Exception {
        migration.run(false);
        String draftSlug = slugs().get("blog-post:1");

        mockMvc.perform(get("/api/pages/" + draftSlug).with(request -> {
            request.setRemoteAddr(client);
            return request;
        })).andExpect(status().isNotFound());
        for (String slug : List.of("home", "blog", slugs().get("blog-post:0"), slugs().get("blog-post:2"))) {
            assertNoSecret("/api/pages/" + slug, publicGet("/api/pages/" + slug));
        }
        // and the migration put nothing of the draft where the public endpoints read: the answers are the same as before it
        assertNoSecret("content after the migration", publicGet("/api/public/content"));
        assertNoSecret("translations after the migration", publicGet("/api/public/translations/en"));
    }
}
