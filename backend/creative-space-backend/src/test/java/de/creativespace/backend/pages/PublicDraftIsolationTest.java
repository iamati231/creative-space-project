package de.creativespace.backend.pages;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Draft isolation of the migrated data (#33): an unpublished blog post becomes a draft-only page, and nothing of it, in any
 * language, is readable through the public pages API; the migration also puts nothing of it where the endpoints that the site
 * reads until the cutover look. Those two endpoints and the tombstones they serve are covered by {@code PublicDraftLeakTest}
 * (PR #78); this class owns what the new pages add.
 */
class PublicDraftIsolationTest extends AbstractLegacyMigrationTest {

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

    private static void assertNoSecret(String path, String body) {
        for (String secret : SECRETS) {
            assertFalse(body.contains(secret), path + " serves '" + secret + "'");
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
