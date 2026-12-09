package de.creativespace.backend.pages;

import de.creativespace.backend.auth.AuthService;
import de.creativespace.backend.auth.jwt.JwtUtil;
import de.creativespace.backend.settings.LegacyWriteLock;
import de.creativespace.backend.translations.TranslationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The write lock on the legacy site content (#33) through the real security filter chain and the two admin
 * controllers that write the Settings and their translations. Tokens are minted with JwtUtil: POST
 * /api/auth/login is limited to 5 requests a minute per JVM.
 */
class LegacyWriteLockControllerTest extends AbstractLegacyMigrationTest {

    private static final String SETTINGS = "/api/admin/settings/";
    private static final String TRANSLATIONS = "/api/admin/translations";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private AuthService authService;

    /** A spy: DeepL is not configured in the tests, so the auto-translation tests stub its one step. */
    @MockitoSpyBean
    private TranslationService translationService;

    @Autowired
    private LegacyPagesMigration migration;

    private String adminToken;

    @BeforeEach
    void mintToken() {
        adminToken = "Bearer " + jwtUtil.generateToken(authService.loadUserByUsername("admin"));
    }

    private void lock() {
        set(LegacyWriteLock.KEY, "true");
    }

    private ResultActions putSetting(String key, String value) throws Exception {
        return mockMvc.perform(put(SETTINGS + key).header("Authorization", adminToken)
                .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"" + value + "\"}"));
    }

    private ResultActions postSetting(String path, String body) throws Exception {
        return mockMvc.perform(post(SETTINGS + path).header("Authorization", adminToken)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions bulk(String body) throws Exception {
        return mockMvc.perform(put(SETTINGS + "bulk").header("Authorization", adminToken)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions postTranslation(String path, String body) throws Exception {
        return mockMvc.perform(post(TRANSLATIONS + path).header("Authorization", adminToken)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private long translationRows(String key, String lang) {
        return jdbc.queryForObject("SELECT count(*) FROM translations WHERE trans_key = ? AND lang_code = ?", Long.class, key, lang);
    }

    // ── The lock is off: nothing changes ──────────────────────────────────────

    @Test
    void withoutTheFlag_theLegacyWritesWorkAsBefore() throws Exception {
        putSetting("content.hero.title", "Neu").andExpect(status().isOk());
        putSetting("seo.metaTitle", "Neuer Meta Titel").andExpect(status().isOk());
        postSetting("content.hero.title/draft", "{\"value\":\"Entwurf\"}").andExpect(status().isOk());
        postSetting("content.hero.title/publish", "{}").andExpect(status().isOk());
        postTranslation("", "{\"key\":\"content.hero.title\",\"langCode\":\"en\",\"value\":\"New\",\"category\":\"CONTENT\"}")
                .andExpect(status().isOk());

        assertEquals("Entwurf", settings.getOrNull("content.hero.title"));
        assertEquals("Neuer Meta Titel", settings.getOrNull("seo.metaTitle"));
        assertEquals(1, translationRows("content.hero.title", "en"));
    }

    @Test
    void aFlagThatIsNotTrue_doesNotLock() throws Exception {
        set(LegacyWriteLock.KEY, "false");

        putSetting("content.hero.title", "Neu").andExpect(status().isOk());
        assertEquals("Neu", settings.getOrNull("content.hero.title"));
    }

    // ── The lock is on: the legacy keys are frozen ────────────────────────────

    @Test
    void aSingleWrite_isRefusedWith423_andNothingIsWritten() throws Exception {
        lock();

        putSetting("content.blog.posts", "[]")
                .andExpect(status().isLocked())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value(LegacyWriteLock.MESSAGE));
        putSetting("seo.metaTitle", "Anderer Titel").andExpect(status().isLocked());

        assertEquals(POSTS, settings.getOrNull("content.blog.posts"));
        assertEquals("Meta Titel", settings.getOrNull("seo.metaTitle"));
    }

    @Test
    void aBulkWrite_isRefusedAsAWhole_theFreeKeyNextToTheGuardedOneIsNotWrittenEither() throws Exception {
        lock();
        String before = settings.getOrNull("branding.primaryColor");

        bulk("{\"branding.primaryColor\":{\"value\":\"#112233\"},\"content.hero.title\":{\"value\":\"x\"}}")
                .andExpect(status().isLocked());

        assertEquals(before, settings.getOrNull("branding.primaryColor"));
        assertNotEquals("x", settings.getOrNull("content.hero.title"));
    }

    @Test
    void draftAndPublish_areRefused_andAnExistingDraftIsNeitherReplacedNorPublished() throws Exception {
        set("content.hero.title", "Live");
        settings.saveDraft("content.hero.title", "Entwurf");
        lock();

        postSetting("content.hero.title/draft", "{\"value\":\"Anderer Entwurf\"}").andExpect(status().isLocked());
        postSetting("content.hero.title/publish", "{}").andExpect(status().isLocked());

        assertEquals("Entwurf", settings.getDraft("content.hero.title"));
        assertEquals("Live", settings.getOrNull("content.hero.title"));
    }

    @Test
    void translationWrites_areRefused_create_delete_andAutoTranslate() throws Exception {
        translate("content.blog.posts.0.title", "en", "First post");
        lock();

        postTranslation("", "{\"key\":\"content.blog.posts.0.title\",\"langCode\":\"en\",\"value\":\"Changed\",\"category\":\"CONTENT\"}")
                .andExpect(status().isLocked());
        postTranslation("", "{\"key\":\"seo.metaTitle\",\"langCode\":\"en\",\"value\":\"New\",\"category\":\"CONTENT\"}")
                .andExpect(status().isLocked());
        mockMvc.perform(delete(TRANSLATIONS + "/content.blog.posts.0.title/en").header("Authorization", adminToken))
                .andExpect(status().isLocked());
        postTranslation("/auto-translate", "{\"key\":\"content.blog.posts.0.title\",\"sourceLang\":\"de\",\"targetLang\":\"fr\",\"category\":\"CONTENT\"}")
                .andExpect(status().isLocked());
        // the Blog manager's scratch row for a post being written
        postTranslation("", "{\"key\":\"content.blog.posts.draft.0.title\",\"langCode\":\"de\",\"value\":\"Neu\",\"category\":\"CONTENT\"}")
                .andExpect(status().isLocked());

        assertEquals("First post", translationService.getTranslation("content.blog.posts.0.title", "en").orElseThrow().getValue());
        assertEquals(0, translationRows("seo.metaTitle", "en"));
        assertEquals(0, translationRows("content.blog.posts.0.title", "fr"));
        assertEquals(0, translationRows("content.blog.posts.draft.0.title", "de"));
    }

    @Test
    void theHeaderAndTheFooter_stayWritable_theyAreNotPartOfThePagesAndTheSiteKeepsReadingThem() throws Exception {
        lock();
        set("content.hero.title", "Live");

        putSetting("content.footer.tagline", "Neuer Slogan").andExpect(status().isOk());
        putSetting("content.header.brand", "Neue Marke").andExpect(status().isOk());
        postSetting("content.footer.copyright/draft", "{\"value\":\"(c) Entwurf\"}").andExpect(status().isOk());
        postSetting("content.footer.copyright/publish", "{}").andExpect(status().isOk());
        bulk("{\"content.header.navLinks\":{\"value\":\"[]\"},\"content.footer.navLinks\":{\"value\":\"[]\"}}")
                .andExpect(status().isOk());
        postTranslation("", "{\"key\":\"content.footer.tagline\",\"langCode\":\"en\",\"value\":\"New tagline\",\"category\":\"CONTENT\"}")
                .andExpect(status().isOk());
        mockMvc.perform(delete(TRANSLATIONS + "/content.footer.tagline/en").header("Authorization", adminToken))
                .andExpect(status().isOk());

        assertEquals("Neuer Slogan", settings.getOrNull("content.footer.tagline"));
        assertEquals("Neue Marke", settings.getOrNull("content.header.brand"));
        assertEquals("(c) Entwurf", settings.getOrNull("content.footer.copyright"));
        assertEquals("[]", settings.getOrNull("content.footer.navLinks"));
        assertEquals(0, translationRows("content.footer.tagline", "en"));

        // next to the page content in one bulk write, they are refused with it
        bulk("{\"content.footer.tagline\":{\"value\":\"Nie\"},\"content.hero.title\":{\"value\":\"x\"}}")
                .andExpect(status().isLocked());
        assertEquals("Neuer Slogan", settings.getOrNull("content.footer.tagline"));
        assertEquals("Live", settings.getOrNull("content.hero.title"));
    }

    // ── Auto-translation: DeepL first, outside the lock, then the guarded save ──

    @Test
    void anAutoTranslation_isSavedAsBefore_whileTheLockIsOff_andDeeplRunsOutsideEveryTransaction() throws Exception {
        translate("content.blog.posts.0.title", "de", "Erster Beitrag");
        doAnswer(invocation -> {
            // a transaction held across the DeepL call would hold a pooled connection (and, guarded, the lock row) for seconds
            assertFalse(TransactionSynchronizationManager.isActualTransactionActive(), "DeepL must not run inside a transaction");
            return "First post";
        }).when(translationService).translateStoredText("content.blog.posts.0.title", "de", "en");

        postTranslation("/auto-translate", "{\"key\":\"content.blog.posts.0.title\",\"sourceLang\":\"de\",\"targetLang\":\"en\",\"category\":\"CONTENT\"}")
                .andExpect(status().isOk());

        var saved = translationService.getTranslation("content.blog.posts.0.title", "en").orElseThrow();
        assertEquals("First post", saved.getValue());
        assertTrue(saved.getAutoTranslated());
    }

    @Test
    void anAutoTranslation_whoseDeeplCallEndsAfterTheLockWasSwitchedOn_isRefused_andNothingIsSaved() throws Exception {
        translate("content.blog.posts.0.title", "de", "Erster Beitrag");
        // the lock is off when the request looks, and on when DeepL answers (seconds later in real life)
        doAnswer(invocation -> {
            lock();
            return "First post";
        }).when(translationService).translateStoredText("content.blog.posts.0.title", "de", "en");

        postTranslation("/auto-translate", "{\"key\":\"content.blog.posts.0.title\",\"sourceLang\":\"de\",\"targetLang\":\"en\",\"category\":\"CONTENT\"}")
                .andExpect(status().isLocked())
                .andExpect(jsonPath("$.message").value(LegacyWriteLock.MESSAGE));

        assertEquals(0, translationRows("content.blog.posts.0.title", "en"));
    }

    @Test
    void everythingElse_staysWritable_andReadable() throws Exception {
        lock();

        putSetting("branding.primaryColor", "#112233").andExpect(status().isOk());
        putSetting("feature.blog.enabled", "false").andExpect(status().isOk());
        bulk("{\"branding.secondaryColor\":{\"value\":\"#445566\"},\"feature.blog.enabled\":{\"value\":\"true\"}}")
                .andExpect(status().isOk());
        postTranslation("", "{\"key\":\"nav.home\",\"langCode\":\"en\",\"value\":\"Home\",\"category\":\"UI\"}")
                .andExpect(status().isOk());
        mockMvc.perform(get(SETTINGS + "category/CONTENT").header("Authorization", adminToken)).andExpect(status().isOk());
        mockMvc.perform(get("/api/public/content")).andExpect(status().isOk());
        mockMvc.perform(get("/api/public/translations/en")).andExpect(status().isOk());

        assertEquals("#112233", settings.getOrNull("branding.primaryColor"));
        assertEquals("true", settings.getOrNull("feature.blog.enabled"));
        assertEquals(1, translationRows("nav.home", "en"));
    }

    // ── Flipping it ───────────────────────────────────────────────────────────

    @Test
    void theFlagIsFlippedThroughTheOrdinarySettingsApi_andTakesEffectAtOnce() throws Exception {
        putSetting("content.hero.title", "Vorher").andExpect(status().isOk());

        putSetting(LegacyWriteLock.KEY, "true").andExpect(status().isOk());
        putSetting("content.hero.title", "Gesperrt").andExpect(status().isLocked());
        assertEquals("Vorher", settings.getOrNull("content.hero.title"));

        // the way out stays open: it is not a guarded key
        putSetting(LegacyWriteLock.KEY, "false").andExpect(status().isOk());
        putSetting("content.hero.title", "Wieder frei").andExpect(status().isOk());
        assertEquals("Wieder frei", settings.getOrNull("content.hero.title"));
    }

    @Test
    void seedersAndOtherServiceCallers_areNotBlocked_theLockIsAnAdminApiGuard() {
        lock();

        settings.set("content.hero.title", "Seeder");
        translationService.createOrUpdateTranslation("content.hero.title", "en", "Seeder", "CONTENT");

        assertEquals("Seeder", settings.getOrNull("content.hero.title"));
        assertNotNull(translationService.getTranslation("content.hero.title", "en").orElse(null));
    }

    @Test
    void theMigration_seedsTheRowOff_soAnOperatorFindsItAndNothingIsLockedByRunningIt() {
        assertNull(settings.getOrNull(LegacyWriteLock.KEY));

        migration.run(false);

        assertEquals("false", settings.getOrNull(LegacyWriteLock.KEY));
    }
}
