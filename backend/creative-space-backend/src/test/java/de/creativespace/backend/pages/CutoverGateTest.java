package de.creativespace.backend.pages;

import de.creativespace.backend.auth.AuthService;
import de.creativespace.backend.auth.jwt.JwtUtil;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.pages.PageService.RevisionView;
import de.creativespace.backend.settings.CutoverGate;
import de.creativespace.backend.settings.LegacyWriteLock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.startsWith;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The cutover is the point of no return (#33): from {@code system.pages.cutover = true} the pages are the only copy of
 * the content and nothing is rebuilt. It is switched on through the ordinary settings API, and the server refuses to do so
 * until the copy is complete: the Settings frozen, the pages equal to the frozen Settings, and no translated text left
 * without a place on a page. Pages an editor changed in the new CMS do not stand in the way: they are meant to be kept.
 *
 * <p>One blocker is not the operator's to fix: {@code TRANSLATION_PARITY_NOT_READY}. The pages are not yet shown in every supported
 * language the way the site shows them, so the cutover is refused on every path, whatever else is in place, until the cutover ticket
 * (24.3.1) lifts the constant behind it. The state "after the cutover" is therefore put in place in SQL here, the way the runbook's
 * emergency path does. These tests are the regression tests of that refusal; the {@code test.fail()} guards of the E2E suite are not.
 */
class CutoverGateTest extends AbstractLegacyMigrationTest {

    private static final String CUTOVER = CutoverGate.KEY;
    private static final String PARITY = CutoverGate.TRANSLATION_PARITY_NOT_READY;

    @Autowired
    private LegacyPagesMigration migration;

    @Autowired
    private PageService pageService;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private AuthService authService;

    private String token;

    @BeforeEach
    void prepare() {
        token = "Bearer " + jwtUtil.generateToken(authService.loadUserByUsername("admin"));
    }

    /** A complete copy under a frozen Settings state: what the operator has before switching over. */
    private void readyToSwitch() {
        migration.run(false);
        lock(true);
    }

    private void lock(boolean on) {
        settings.set(LegacyWriteLock.KEY, String.valueOf(on));
    }

    private ResultActions putCutover(String value) throws Exception {
        return mockMvc.perform(put("/api/admin/settings/" + CUTOVER).header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"" + value + "\"}"));
    }

    private void assertNotSwitched() {
        assertEquals("false", settings.getOrNull(CUTOVER));
        assertFalse(migration.isCutOver());
    }

    /** Everything an operator can do is done: what is left is the blocker no operator action removes. */
    private void assertOnlyTheTranslationParityBlocks() {
        List<String> blockers = migration.verify().cutoverBlockers();
        assertEquals(1, blockers.size(), blockers.toString());
        assertTrue(blockers.get(0).startsWith(PARITY + ":"), blockers.get(0));
    }

    private void saveCutoverDraft(String value) throws Exception {
        mockMvc.perform(post("/api/admin/settings/" + CUTOVER + "/draft").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"" + value + "\"}"))
                .andExpect(status().isOk());    // a draft is no activation
    }

    private ResultActions bulkCutover(String query, String entry) throws Exception {
        return mockMvc.perform(put("/api/admin/settings/bulk" + query).header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON).content("{\"" + CUTOVER + "\":" + entry + "}"));
    }

    // ── The gate says no ──────────────────────────────────────────────────────

    @Test
    void whileTheWriteLockIsOff_theCutoverIsRefused() throws Exception {
        migration.run(false);

        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data[0]").value(containsString(LegacyWriteLock.KEY)));

        assertNotSwitched();
    }

    @Test
    void beforeTheFirstRun_theCutoverIsRefused_becauseNothingWasCopied() throws Exception {
        // the marker rows exist (V14) but no run ever copied anything
        lock(true);
        settings.set(CUTOVER, "false");

        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(containsString("Migration")));

        assertEquals("false", settings.getOrNull(CUTOVER));
    }

    @Test
    void whenTheSettingsChangedSinceTheLastRun_theCutoverIsRefused() throws Exception {
        readyToSwitch();
        // the lock is off for a moment, the way an operator would to fix something, and content changes
        lock(false);
        set("content.hero.title", "Ein ganz neuer Titel");
        lock(true);

        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(containsString("geändert")));

        assertNotSwitched();
    }

    @Test
    void whenAMirrorPageIsMissing_theCutoverIsRefused_andTheMessageNamesIt() throws Exception {
        readyToSwitch();
        long id = idOf("blog-post:2");
        jdbc.update("UPDATE pages SET draft_revision_id = NULL, published_revision_id = NULL, active_slug = NULL, "
                + "active_is_home = FALSE WHERE id = ?", id);
        jdbc.update("DELETE FROM page_revisions WHERE page_id = ?", id);
        jdbc.update("DELETE FROM pages WHERE id = ?", id);

        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(containsString("blog-post:2")));

        assertNotSwitched();
    }

    @Test
    void whenATranslatedTextHasNoPlaceOnAPage_theCutoverIsRefused_andTheMessageNamesTheRow() throws Exception {
        // the English site shows a third paragraph, the German one has two: the pages have no place for it
        set("content.about.paragraphs", "[\"Eins\",\"Zwei\"]");
        translate("content.about.paragraphs", "en", "[\"One\",\"Two\",\"Three\"]");
        readyToSwitch();

        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(containsString("content.about.paragraphs.2 (en)")));

        assertNotSwitched();
    }

    @Test
    void whenAMirrorPageBreaksTheSectionSchema_theCutoverIsRefused_andTheMessageNamesWhere() throws Exception {
        // the site tolerates it, a section does not: the copy keeps it as it was, so the gate has to stop it (#34)
        set("content.about.paragraphs", "{\"a\":\"b\"}");
        readyToSwitch();

        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(containsString("Schema")))
                .andExpect(jsonPath("$.data[0]").value(containsString("home: /")))
                .andExpect(jsonPath("$.data[0]").value(containsString("/content/paragraphs")));

        assertNotSwitched();
    }

    @Test
    void aViolationTheEditorHasFixedAndPublished_doesNotStandInTheWay() throws Exception {
        set("content.about.paragraphs", "{\"a\":\"b\"}");
        readyToSwitch();
        PageView home = pageService.get(idOf("home"));
        RevisionView draft = home.draft();
        PageView fixed = pageService.saveDraft(home.id(), home.version(), new PageDraft(draft.slug(), draft.title(), draft.home(),
                draft.type(), draft.navVisible(), draft.navOrder(), draft.seo(), PageTestJson.sections("fixed"), draft.translationsSnapshot()));
        assertTrue(migration.verify().cutoverBlockers().get(0).contains("Schema"), "the published revision is still the broken copy");

        pageService.publish(fixed.id(), fixed.version());

        assertOnlyTheTranslationParityBlocks();    // the violation is gone; what is left is the blocker no operator action removes
        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(startsWith(PARITY + ":")));
        assertNotSwitched();
    }

    @Test
    void rowsTheSiteNeverShows_doNotStandInTheWay_eventhoughTheReportListsThem() throws Exception {
        translate("content.mystery.key", "tr", "Bir");                       // belongs to nothing
        translate("content.blog.posts.draft.0.title", "en", "scratch");     // the Blog manager's temporary row
        translate("content.services.items.9.title", "en", "stale index");   // no such item
        readyToSwitch();

        assertOnlyTheTranslationParityBlocks();    // they add no reason of their own
        assertFalse(migration.verify().report().translations().get("en").unmapped().isEmpty());
    }

    @Test
    void findingsThatLoseNoText_doNotStandInTheWay_eventhoughTheReportListsThem() throws Exception {
        // a second post with the same title: its slug is renamed (a finding), but nothing is lost, so nothing blocks
        set("content.blog.posts", postsPlus("{\"title\":\"Erster Beitrag\",\"excerpt\":\"E4\",\"content\":\"C4\"}"));
        readyToSwitch();

        assertTrue(migration.verify().report().findings().stream().anyMatch(finding -> finding.code().equals("SLUG_COLLISION")),
                "the report lists the renamed slug");
        assertOnlyTheTranslationParityBlocks();    // it adds no reason of its own
    }

    /** One reason can name hundreds of rows: the message lists ten of them and says how many more there are. */
    @ParameterizedTest
    @ValueSource(ints = {1, 10, 11, 25})
    void theRowsOfOneReason_areCutAtTen_andTheMessageSaysHowManyMoreThereAre(int texts) {
        set("content.about.paragraphs", "[\"Eins\",\"Zwei\"]");
        translate("content.about.paragraphs", "en",
                IntStream.range(0, 2 + texts).mapToObj(i -> "\"T" + i + "\"").collect(Collectors.joining(",", "[", "]")));
        readyToSwitch();

        String reason = migration.verify().cutoverBlockers().get(0);

        int named = reason.split("content\\.about\\.paragraphs\\.\\d+ \\(en\\)", -1).length - 1;
        assertEquals(Math.min(texts, 10), named, reason);
        assertEquals(texts > 10, reason.contains("… und " + (texts - 10) + " weitere"), reason);
    }

    @Test
    void everyReasonIsListed_notOnlyTheFirst() throws Exception {
        set("content.about.paragraphs", "[\"Eins\",\"Zwei\"]");
        translate("content.about.paragraphs", "tr", "[\"Bir\",\"İki\",\"Üç\"]");
        migration.run(false);
        set("content.hero.title", "Ein ganz neuer Titel");

        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.data.length()").value(5))    // lock off, settings changed, a deviation, a translation, the parity
                .andExpect(jsonPath("$.data[4]").value(startsWith(PARITY + ":")));    // last: the others keep their places

        assertNotSwitched();
    }

    // ── The translation parity: the one blocker no operator action removes ───

    @Test
    void whenTheCopyIsCompleteAndTheSettingsAreFrozen_theTranslationParityIsTheOnlyBlocker_andItRefusesTheCutover() throws Exception {
        translate("content.hero.title", "en", "Hero EN");
        readyToSwitch();

        assertOnlyTheTranslationParityBlocks();
        putCutover("true").andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0]").value(startsWith(PARITY + ":")));

        assertNotSwitched();
    }

    /** Every spelling the readers take for "on" is refused, since the readers would all see it as on. */
    @ParameterizedTest
    @ValueSource(strings = {"true", "TRUE", "True", " true "})
    void theSingleWrite_isRefused_inEverySpelling(String spelling) throws Exception {
        readyToSwitch();

        putCutover(spelling).andExpect(status().isConflict()).andExpect(jsonPath("$.data[0]").value(startsWith(PARITY + ":")));

        assertNotSwitched();
    }

    @Test
    void theSingleWriteWithTheVersionItWasReadAt_isRefused_andNotEvenTheVersionMoves() throws Exception {
        readyToSwitch();
        Long version = settings.getVersionOrNull(CUTOVER);

        mockMvc.perform(put("/api/admin/settings/" + CUTOVER).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"true\",\"version\":" + version + "}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(startsWith(PARITY + ":")));

        assertNotSwitched();
        assertEquals(version, settings.getVersionOrNull(CUTOVER));
    }

    /** The bulk write is atomic: the refused row takes the other rows of the request with it. */
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void theBulkWrite_isRefusedAsAWhole_withAndWithoutExpectedVersions(boolean withVersions) throws Exception {
        readyToSwitch();
        String before = settings.getOrNull("feature.blog.enabled");
        String other = before.equals("true") ? "false" : "true";
        String entry = "{\"value\":\"true\"" + (withVersions ? ",\"expectedVersion\":" + settings.getVersionOrNull(CUTOVER) : "") + "}";

        mockMvc.perform(put("/api/admin/settings/bulk").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"feature.blog.enabled\":{\"value\":\"" + other + "\"},\"" + CUTOVER + "\":" + entry + "}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(startsWith(PARITY + ":")));

        assertNotSwitched();
        assertEquals(before, settings.getOrNull("feature.blog.enabled"));
    }

    @Test
    void aDraftPublishedOntoTheRow_isRefused_andTheRowStaysAsItWas() throws Exception {
        readyToSwitch();
        saveCutoverDraft("true");

        mockMvc.perform(post("/api/admin/settings/" + CUTOVER + "/publish").header("Authorization", token))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.data[0]").value(startsWith(PARITY + ":")));

        assertNotSwitched();
    }

    /** {@code force} and {@code discardEdits} are the migration's own approvals; the gate has no such door, on any path. */
    @ParameterizedTest
    @ValueSource(strings = {"force=true", "discardEdits=true", "force=true&discardEdits=true"})
    void noApprovalOfTheMigrationOpensTheGate_onAnyPath(String query) throws Exception {
        readyToSwitch();
        saveCutoverDraft("true");

        mockMvc.perform(put("/api/admin/settings/" + CUTOVER + "?" + query).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"true\"}"))
                .andExpect(status().isConflict());
        bulkCutover("?" + query, "{\"value\":\"true\"}").andExpect(status().isConflict());
        mockMvc.perform(post("/api/admin/settings/" + CUTOVER + "/publish?" + query).header("Authorization", token))
                .andExpect(status().isConflict());
        mockMvc.perform(post("/api/admin/pages/migration/run?" + query).header("Authorization", token))
                .andExpect(status().isOk());    // the migration's own run takes its approvals, and still does not switch anything

        assertNotSwitched();
        assertOnlyTheTranslationParityBlocks();
    }

    // ── What the gate does not stop ──────────────────────────────────────────

    @Test
    void pagesAnEditorChanged_doNotStandInTheWay_theyAreWhatIsKept() throws Exception {
        readyToSwitch();
        PageView home = pageService.get(idOf("home"));
        RevisionView draft = home.draft();
        pageService.saveDraft(home.id(), home.version(), new PageDraft(draft.slug(), "Im CMS bearbeitet", draft.home(),
                draft.type(), draft.navVisible(), draft.navOrder(), draft.seo(), draft.content(), draft.translationsSnapshot()));

        assertOnlyTheTranslationParityBlocks();    // the edit adds no reason of its own
        putCutover("true").andExpect(status().isConflict());

        assertEquals("Im CMS bearbeitet", pageService.get(idOf("home")).draft().title());
    }

    @Test
    void switchingItOff_isNeverGated_andSwitchingOnAgainWhileItIsOnIsNotEither() throws Exception {
        readyToSwitch();
        putTheCutoverFlagInSql("true");    // the state after a cutover: the API cannot get there, SQL can
        lock(false);

        putCutover("true").andExpect(status().isOk());    // already on: nothing to guard
        putCutover("false").andExpect(status().isOk());   // the way back
        assertEquals("false", settings.getOrNull(CUTOVER));
        putCutover("true").andExpect(status().isConflict());   // lock is off and the parity is missing, so the gate says no again
    }

    @Test
    void writingTheFlagOff_isNeverGated_evenWhenItIsAlreadyOff_andTheGateWouldSayNo() throws Exception {
        migration.run(false);                                  // the lock is off: switching on would be refused

        putCutover("false").andExpect(status().isOk());        // e.g. a form that saves the unchanged value

        assertNotSwitched();
    }

    /** "true", "TRUE" and "True" are one switch position: the gate guards all three and every reader sees all three as on. */
    @ParameterizedTest
    @ValueSource(strings = {"true", "TRUE", "True"})
    void theFlagIsGatedAndReadInAnyCase_likeEverySwitchOfTheSettings(String spelling) throws Exception {
        migration.run(false);                                  // the lock is off, so the gate says no

        putCutover(spelling).andExpect(status().isConflict());
        assertNotSwitched();

        lock(true);                                            // the lock is on, the translation parity is still missing
        putCutover(spelling).andExpect(status().isConflict()).andExpect(jsonPath("$.data[0]").value(startsWith(PARITY + ":")));
        assertNotSwitched();

        putTheCutoverFlagInSql(spelling);                      // every reader sees every spelling as on

        assertTrue(migration.isCutOver());
        assertEquals(List.of(), migration.verify().cutoverBlockers(), "nothing is left to gate once it is on");
        assertThrows(LegacyPagesMigration.MigrationRefusedException.class, () -> migration.run(true));
    }

    @Test
    void anyOtherSettingIsUnaffected() throws Exception {
        migration.run(false);

        mockMvc.perform(put("/api/admin/settings/feature.blog.enabled").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"true\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/admin/settings/" + LegacyWriteLock.KEY).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"true\"}"))
                .andExpect(status().isOk());
    }

    // ── The other ways to write the same row ─────────────────────────────────

    @Test
    void aBulkWriteThatSwitchesItOn_isRefused_andWritesNothingOfItsOwn() throws Exception {
        migration.run(false);
        String before = settings.getOrNull("feature.blog.enabled");

        mockMvc.perform(put("/api/admin/settings/bulk").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"" + CUTOVER + "\":{\"value\":\"true\"},\"feature.blog.enabled\":{\"value\":\"" + (before.equals("true") ? "false" : "true") + "\"}}"))
                .andExpect(status().isConflict());

        assertNotSwitched();
        assertEquals(before, settings.getOrNull("feature.blog.enabled"));
    }

    @Test
    void aPublishedDraftThatSwitchesItOn_isRefusedToo() throws Exception {
        migration.run(false);
        mockMvc.perform(post("/api/admin/settings/" + CUTOVER + "/draft").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"true\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/admin/settings/" + CUTOVER + "/publish").header("Authorization", token))
                .andExpect(status().isConflict());

        assertNotSwitched();
    }

    // ── verify tells the operator before they try ────────────────────────────

    @Test
    void verify_listsWhatIsMissing_andOnlyTheTranslationParityOnceEverythingElseIsInPlace() {
        migration.run(false);
        List<String> blockers = migration.verify().cutoverBlockers();
        assertEquals(2, blockers.size(), "the lock is missing, and the translation parity: " + blockers);
        assertTrue(blockers.get(0).contains(LegacyWriteLock.KEY));
        assertTrue(blockers.get(1).startsWith(PARITY + ":"));

        lock(true);

        assertOnlyTheTranslationParityBlocks();
    }

    @Test
    void verify_hasNoBlockersAfterTheCutover_thereIsNothingLeftToGate() {
        readyToSwitch();
        putTheCutoverFlagInSql("true");
        lock(false);

        assertEquals(List.of(), migration.verify().cutoverBlockers());
    }
}
