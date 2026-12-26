package de.creativespace.backend.pages;

import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PageService.RevisionView;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * A post withdrawn or deleted in the Blog manager is gone from the public pages at once, although its mirror page is only
 * rebuilt at a start or a manual run, and not at all once a mirror page was edited. No test here runs the migration between
 * the change of the Settings and the request.
 */
class WithdrawnPostPagesTest extends AbstractLegacyMigrationTest {

    private static final String POSTS_KEY = "content.blog.posts";
    private static final String FIRST = "{\"title\":\"Erster Beitrag\",\"excerpt\":\"E1\",\"content\":\"C1\"}";
    private static final String DRAFT = "{\"title\":\"Zweiter Entwurf\",\"excerpt\":\"E2\",\"content\":\"C2\",\"published\":false}";
    private static final String THIRD = "{\"title\":\"Dritter Beitrag\",\"excerpt\":\"E3\",\"content\":\"C3\"}";
    private static final AtomicInteger NEXT_CLIENT = new AtomicInteger(1);

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private LegacyPagesMigration migration;

    @Autowired
    private PageService pageService;

    @BeforeEach
    void mirrorThePosts() {
        posts(FIRST, DRAFT, THIRD);
        migration.run(false);
    }

    @Test
    void aWithdrawnPostIsGoneAtOnceAndBackOncePublishedAgain() throws Exception {
        assertPublic("erster-beitrag");

        posts(withdrawn(FIRST), DRAFT, THIRD);
        assertGone("erster-beitrag");
        assertPublic("dritter-beitrag");
        assertPublic("home");
        assertPublic("blog");

        posts(FIRST, DRAFT, THIRD);
        assertPublic("erster-beitrag");
    }

    @Test
    void aDeletedPostIsGoneAndTheIndexShiftHidesNoOtherPost() throws Exception {
        posts(DRAFT, THIRD);
        assertGone("erster-beitrag");
        assertPublic("dritter-beitrag");

        posts(DRAFT, withdrawn(THIRD));
        assertGone("dritter-beitrag");
    }

    @Test
    void aPostsValueThatIsNoListShowsNoPostAsOnTheSite() throws Exception {
        set(POSTS_KEY, "kaputt");

        assertGone("erster-beitrag");
        assertGone("dritter-beitrag");
    }

    @Test
    void anEditedMirrorPageStaysPublicUntilItsPostIsWithdrawnThoughTheRebuildStops() throws Exception {
        PageView page = pageService.get(idOf("blog-post:0"));
        RevisionView draft = page.draft();
        JsonNode content = draft.content().deepCopy();
        ((ObjectNode) content.get(0).get("content")).put("title", "Neue Überschrift");
        PageView renamed = pageService.saveDraft(page.id(), page.version(), new PageDraft("neuer-slug", "Neuer Seitentitel",
                false, draft.type(), draft.navVisible(), draft.navOrder(), draft.seo(), content, draft.translationsSnapshot()));
        pageService.publish(renamed.id(), renamed.version());
        assertPublic("neuer-slug");
        assertEquals(301, statusOf("/erster-beitrag"));

        posts(withdrawn(FIRST), DRAFT, THIRD);

        assertThrows(LegacyPagesMigration.MigrationRefusedException.class, () -> migration.run(false));
        assertGone("neuer-slug");
        assertEquals(404, statusOf("/erster-beitrag"), "no redirect that would name the withdrawn page");
    }

    @Test
    void aPageMadeInTheEditorIsNotHidden() throws Exception {
        RevisionView mirrored = pageService.get(idOf("blog-post:0")).draft();
        PageView own = pageService.createPage(new PageDraft("eigene-seite", mirrored.title(), false, mirrored.type(), false, 0,
                null, mirrored.content(), mirrored.translationsSnapshot()));
        pageService.publish(own.id(), own.version());

        posts(withdrawn(FIRST), DRAFT, THIRD);

        assertPublic("eigene-seite");
    }

    @Test
    void afterTheCutoverTheSettingsNoLongerDecide() throws Exception {
        posts(withdrawn(FIRST), DRAFT, THIRD);
        putTheCutoverFlagInSql("true");

        assertPublic("erster-beitrag");
    }

    private void posts(String... posts) {
        set(POSTS_KEY, "[" + String.join(",", posts) + "]");
    }

    private static String withdrawn(String post) {
        return post.substring(0, post.length() - 1) + ",\"published\":false}";
    }

    private void assertPublic(String slug) throws Exception {
        assertEquals(200, statusOf("/api/pages/" + slug), "/api/pages/" + slug);
        assertEquals(200, statusOf("/" + slug), "/" + slug);
    }

    private void assertGone(String slug) throws Exception {
        assertEquals(404, statusOf("/api/pages/" + slug), "/api/pages/" + slug);
        assertEquals(404, statusOf("/" + slug), "/" + slug);
    }

    /** Every request from its own address, so the public rate limit (shared by the whole JVM) never gets in the way. */
    private int statusOf(String path) throws Exception {
        String client = "10.44." + (NEXT_CLIENT.get() / 200) + "." + (NEXT_CLIENT.getAndIncrement() % 200 + 1);
        return mockMvc.perform(get(path).with(request -> {
            request.setRemoteAddr(client);
            return request;
        })).andReturn().getResponse().getStatus();
    }
}
