package de.creativespace.backend.pages;

import de.creativespace.backend.pages.LegacyContentMapper.Finding;
import de.creativespace.backend.pages.LegacyContentMapper.Input;
import de.creativespace.backend.pages.LegacyContentMapper.LanguageStats;
import de.creativespace.backend.pages.LegacyContentMapper.MappedPage;
import de.creativespace.backend.pages.LegacyContentMapper.Result;
import de.creativespace.backend.pages.LegacyContentMapper.TranslationRow;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;

import static de.creativespace.backend.pages.PageTestJson.assertJsonEquals;
import static de.creativespace.backend.pages.PageTestJson.json;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The pure part of the Settings-to-Pages migration (#33, slice 33b): the legacy inputs (Settings values and
 * translation rows) in, page drafts and a report out, no database. The expected documents are written out by
 * hand, field by field: a mapper that is checked against its own output would agree with its own mistakes.
 */
class LegacyContentMapperTest {

    // ── Fixture ───────────────────────────────────────────────────────────────

    /** A complete, ordinary site: every built-in section, no posts, no custom sections, the six default blocks. */
    private static Map<String, String> site() {
        Map<String, String> s = new LinkedHashMap<>();
        s.put("content.header.brand", "Brand");
        s.put("content.header.navLinks",
                "[{\"label\":\"Home\",\"href\":\"#hero\"},{\"label\":\"Blog\",\"href\":\"#blog\"}]");
        s.put("content.hero.title", "Hero title");
        s.put("content.hero.subtitle", "Hero subtitle");
        s.put("content.hero.buttons", "{\"primary\":{\"label\":\"Talk\",\"href\":\"#contact\"}}");
        s.put("content.about.sectionTitle", "About us");
        s.put("content.about.heading", "About heading");
        s.put("content.about.badge", "Top rated");
        s.put("content.about.paragraphs", "[\"Paragraph one\",\"Paragraph two\"]");
        s.put("content.about.stats", "[{\"value\":\"10+\",\"label\":\"Years\"}]");
        s.put("content.about.button", "{\"label\":\"More\",\"href\":\"#contact\"}");
        s.put("content.about.image", "{\"src\":\"/about.jpg\",\"alt\":\"Team\"}");
        s.put("content.services.sectionTitle", "Services");
        s.put("content.services.items",
                "[{\"title\":\"Design\",\"text\":\"Pretty\",\"icon\":\"fa-pen\"},{\"title\":\"Code\",\"text\":\"Fast\",\"icon\":\"fa-code\"}]");
        s.put("content.portfolio.sectionTitle", "Work");
        s.put("content.portfolio.slides", "[{\"title\":\"Site A\",\"subtitle\":\"CMS\",\"tag\":\"Web\",\"bg\":\"/a.jpg\"}]");
        s.put("content.blog.sectionTitle", "Blog & News");
        s.put("content.blog.readMoreLabel", "Read more");
        s.put("content.blog.posts", "[]");
        s.put("content.contact.sectionTitle", "Contact");
        s.put("content.contact.heading", "Talk to us");
        s.put("content.contact.subtext", "We reply fast");
        s.put("content.contact.info", "{\"address\":\"Berlin\",\"phone\":\"123\",\"email\":\"a@b.c\"}");
        s.put("content.contact.socials", "[{\"icon\":\"fab fa-x\",\"href\":\"#\"}]");
        s.put("content.contact.form", "{\"namePlaceholder\":\"Name *\",\"submitLabel\":\"Send\"}");
        s.put("content.footer.brand", "Footer brand");
        s.put("content.page.blockOrder", blocks("hero", "about", "services", "portfolio", "blog", "contact"));
        s.put("content.page.customSections", "[]");
        s.put("seo.metaTitle", "SEO title");
        s.put("seo.metaDescription", "SEO description");
        s.put("seo.keywords", "a, b");
        s.put("seo.ogTitle", "OG title");
        s.put("seo.ogDescription", "OG description");
        s.put("seo.ogImage", "/og.png");
        s.put("seo.canonicalUrl", "https://example.org/");
        s.put("seo.robotsIndex", "true");
        return s;
    }

    private static String blocks(String... enabledIds) {
        List<String> entries = new ArrayList<>();
        for (String id : enabledIds) {
            entries.add("{\"id\":\"" + id + "\",\"enabled\":true}");
        }
        return "[" + String.join(",", entries) + "]";
    }

    private static Result map(Map<String, String> settings, TranslationRow... rows) {
        return LegacyContentMapper.map(new Input(Map.copyOf(settings), List.of(rows)));
    }

    private static TranslationRow row(String key, String lang, String value) {
        return new TranslationRow(key, lang, value);
    }

    private static MappedPage page(Result result, String legacyRef) {
        return result.pages().stream().filter(p -> p.legacyRef().equals(legacyRef)).findFirst()
                .orElseThrow(() -> new AssertionError("no page " + legacyRef + " in " + legacyRefs(result)));
    }

    private static List<String> legacyRefs(Result result) {
        return result.pages().stream().map(MappedPage::legacyRef).toList();
    }

    private static List<String> findings(Result result, String code) {
        return result.report().findings().stream().filter(f -> f.code().equals(code)).map(Finding::subject).toList();
    }

    /** The id a section gets: deterministic, so a rebuild of unchanged input is byte-identical. */
    private static String id(String legacyRef, String anchor) {
        return UUID.nameUUIDFromBytes((legacyRef + "/" + anchor).getBytes(StandardCharsets.UTF_8)).toString();
    }

    private static String section(String legacyRef, String type, String variant, boolean visible, String anchor,
                                  String contentJson) {
        return "{\"id\":\"" + id(legacyRef, anchor) + "\",\"type\":\"" + type + "\",\"variant\":\"" + variant
                + "\",\"visible\":" + visible + ",\"anchor\":\"" + anchor + "\",\"content\":" + contentJson + "}";
    }

    private static final String HERO = "{\"title\":\"Hero title\",\"subtitle\":\"Hero subtitle\","
            + "\"buttons\":{\"primary\":{\"label\":\"Talk\",\"href\":\"#contact\"}}}";
    private static final String ABOUT = "{\"sectionTitle\":\"About us\",\"heading\":\"About heading\",\"badge\":\"Top rated\","
            + "\"paragraphs\":[\"Paragraph one\",\"Paragraph two\"],\"stats\":[{\"value\":\"10+\",\"label\":\"Years\"}],"
            + "\"button\":{\"label\":\"More\",\"href\":\"#contact\"},\"image\":{\"src\":\"/about.jpg\",\"alt\":\"Team\"}}";
    private static final String SERVICES = "{\"sectionTitle\":\"Services\",\"items\":["
            + "{\"title\":\"Design\",\"text\":\"Pretty\",\"icon\":\"fa-pen\"},{\"title\":\"Code\",\"text\":\"Fast\",\"icon\":\"fa-code\"}]}";
    private static final String PORTFOLIO = "{\"sectionTitle\":\"Work\",\"slides\":["
            + "{\"title\":\"Site A\",\"subtitle\":\"CMS\",\"tag\":\"Web\",\"bg\":\"/a.jpg\"}]}";
    private static final String BLOG = "{\"sectionTitle\":\"Blog & News\",\"readMoreLabel\":\"Read more\"}";
    private static final String CONTACT = "{\"sectionTitle\":\"Contact\",\"heading\":\"Talk to us\",\"subtext\":\"We reply fast\","
            + "\"info\":{\"address\":\"Berlin\",\"phone\":\"123\",\"email\":\"a@b.c\"},"
            + "\"socials\":[{\"icon\":\"fab fa-x\",\"href\":\"#\"}],"
            + "\"form\":{\"namePlaceholder\":\"Name *\",\"submitLabel\":\"Send\"}}";

    private static String home(boolean visibleAll) {
        return "[" + section("home", "hero", "default", visibleAll, "hero", HERO) + ","
                + section("home", "about", "default", visibleAll, "about", ABOUT) + ","
                + section("home", "services", "default", visibleAll, "services", SERVICES) + ","
                + section("home", "portfolio", "default", visibleAll, "portfolio", PORTFOLIO) + ","
                + section("home", "blog", "default", visibleAll, "blog", BLOG) + ","
                + section("home", "contact", "default", visibleAll, "contact", CONTACT) + "]";
    }

    // ── The home page ─────────────────────────────────────────────────────────

    @Test
    void anOrdinarySite_becomesAHomePage_withEverySectionInTodaysShape() {
        MappedPage home = page(map(site()), "home");

        assertEquals("home", home.draft().slug());
        assertEquals("Startseite", home.draft().title());
        assertTrue(home.draft().home());
        assertEquals(PageType.STANDARD, home.draft().type());
        assertTrue(home.draft().navVisible());
        assertEquals(0, home.draft().navOrder());
        assertTrue(home.published());
        assertJsonEquals(json(home(true)), home.draft().content());
    }

    @Test
    void sectionIds_areDeterministic_andPinned() {
        Result first = map(site());
        Result second = map(site());

        assertEquals(page(first, "home").draft(), page(second, "home").draft(), "same input, same documents");
        // The literal: changing the id scheme would orphan every stored translation key (section.<id>.<path>).
        assertEquals("a7b5867b-94c9-3327-a10b-99c66bf640da", page(first, "home").draft().content().get(0).get("id").stringValue());
        assertEquals("a7b5867b-94c9-3327-a10b-99c66bf640da", id("home", "hero"));
    }

    @Test
    void missingSettings_giveTheValuesTheSiteRendersToday() {
        MappedPage home = page(map(Map.of()), "home");

        JsonNode hero = home.draft().content().get(0).get("content");
        assertJsonEquals(json("{\"title\":\"\",\"subtitle\":\"\",\"buttons\":{}}"), hero);
        JsonNode about = home.draft().content().get(1).get("content");
        assertJsonEquals(json("{\"sectionTitle\":\"\",\"heading\":\"\",\"badge\":\"\",\"paragraphs\":[],\"stats\":[],"
                + "\"button\":{},\"image\":{}}"), about);
        assertEquals(6, home.draft().content().size(), "no blockOrder: the six default blocks, all visible");
        home.draft().content().forEach(s -> assertTrue(s.get("visible").booleanValue()));
        assertNull(home.draft().seo());
        assertNull(home.draft().translationsSnapshot());
    }

    @Test
    void invalidJson_becomesTheFallbackTheSiteRenders_andIsReported() {
        Map<String, String> s = site();
        s.put("content.services.items", "[{\"title\":");
        s.put("content.hero.buttons", "not json");

        Result result = map(s);

        JsonNode content = page(result, "home").draft().content();
        assertJsonEquals(json("[]"), content.get(2).get("content").get("items"));
        assertJsonEquals(json("{}"), content.get(0).get("content").get("buttons"));
        assertEquals(List.of("content.hero.buttons", "content.services.items"),
                findings(result, "INVALID_JSON").stream().sorted().toList());
    }

    @Test
    void jsonOfTheWrongKind_isCarriedAsItIs_andReported() {
        Map<String, String> s = site();
        s.put("content.about.paragraphs", "{\"a\":\"b\"}");

        Result result = map(s);

        assertJsonEquals(json("{\"a\":\"b\"}"), page(result, "home").draft().content().get(1).get("content").get("paragraphs"));
        assertEquals(List.of("content.about.paragraphs"), findings(result, "UNEXPECTED_JSON_TYPE"));
    }

    @Test
    void unknownFieldsInsideJsonValues_areCarriedOver() {
        Map<String, String> s = site();
        s.put("content.services.items", "[{\"title\":\"Design\",\"badge\":\"new\",\"extra\":{\"deep\":[1,2,{\"x\":null}]}}]");

        JsonNode items = page(map(s), "home").draft().content().get(2).get("content").get("items");

        assertJsonEquals(json("[{\"title\":\"Design\",\"badge\":\"new\",\"extra\":{\"deep\":[1,2,{\"x\":null}]}}]"), items);
    }

    // ── Block order ───────────────────────────────────────────────────────────

    @Test
    void blockOrder_decidesTheOrder_andEnabledBecomesVisible() {
        Map<String, String> s = site();
        s.put("content.page.blockOrder", "[{\"id\":\"contact\",\"enabled\":true},{\"id\":\"hero\",\"enabled\":false},"
                + "{\"id\":\"services\",\"enabled\":true},{\"id\":\"about\",\"enabled\":true},"
                + "{\"id\":\"blog\",\"enabled\":false},{\"id\":\"portfolio\",\"enabled\":true}]");

        JsonNode content = page(map(s), "home").draft().content();

        assertEquals(List.of("contact", "hero", "services", "about", "blog", "portfolio"), types(content));
        assertEquals(List.of(true, false, true, true, false, true), visibility(content));
    }

    @Test
    void enabled_followsJavaScriptTruthiness_becauseThatIsWhatTheSiteDoes() {
        Map<String, String> s = site();
        s.put("content.page.blockOrder", "[{\"id\":\"hero\",\"enabled\":\"yes\"},{\"id\":\"about\",\"enabled\":1},"
                + "{\"id\":\"services\",\"enabled\":0},{\"id\":\"portfolio\",\"enabled\":\"\"},{\"id\":\"blog\"},"
                + "{\"id\":\"contact\",\"enabled\":null}]");

        JsonNode content = page(map(s), "home").draft().content();

        assertEquals(List.of(true, true, false, false, false, false), visibility(content));
    }

    @Test
    void builtInsMissingFromBlockOrder_areAppendedHidden_andReported() {
        Map<String, String> s = site();
        s.put("content.page.blockOrder", blocks("hero", "contact"));

        Result result = map(s);

        JsonNode content = page(result, "home").draft().content();
        assertEquals(List.of("hero", "contact", "about", "services", "portfolio", "blog"), types(content));
        assertEquals(List.of(true, true, false, false, false, false), visibility(content));
        assertEquals(List.of("about", "services", "portfolio", "blog"), findings(result, "BLOCK_APPENDED_HIDDEN"));
        assertJsonEquals(json(ABOUT), content.get(2).get("content"));
    }

    @Test
    void absentInvalidOrEmptyBlockOrder_fallsBackToTheDefaultOrder_likeTheSite() {
        for (String broken : new String[]{null, "[]", "{\"id\":\"hero\"}", "oops", "\"hero\""}) {
            Map<String, String> s = site();
            if (broken == null) {
                s.remove("content.page.blockOrder");
            } else {
                s.put("content.page.blockOrder", broken);
            }

            Result result = map(s);

            JsonNode content = page(result, "home").draft().content();
            assertEquals(List.of("hero", "about", "services", "portfolio", "blog", "contact"), types(content), String.valueOf(broken));
            assertEquals(List.of(true, true, true, true, true, true), visibility(content), String.valueOf(broken));
            // Absent is the normal case for a new site; a value that is there but unusable is news.
            assertEquals(broken == null ? List.of() : List.of("content.page.blockOrder"),
                    findings(result, "BLOCK_ORDER_FALLBACK"), String.valueOf(broken));
        }
    }

    @Test
    void unknownBlockIds_areReportedAndSkipped_becauseTheyRenderNothingToday() {
        Map<String, String> s = site();
        s.put("content.page.blockOrder", "[{\"id\":\"hero\",\"enabled\":true},{\"id\":\"ghost\",\"enabled\":true},"
                + "{\"id\":\"about\",\"enabled\":true},null,\"about\",{\"enabled\":true}]");

        Result result = map(s);

        assertEquals(List.of("hero", "about", "services", "portfolio", "blog", "contact"),
                types(page(result, "home").draft().content()));
        assertEquals(List.of("ghost"), findings(result, "BLOCK_UNKNOWN_ID"));
        assertEquals(3, findings(result, "BLOCK_INVALID_ENTRY").size(), "null, a string and an entry without an id");
    }

    @Test
    void aRepeatedBlockId_isKeptOnce_atThePositionWhereItWouldRender() {
        Map<String, String> s = site();
        s.put("content.page.blockOrder", "[{\"id\":\"hero\",\"enabled\":true},{\"id\":\"about\",\"enabled\":false},"
                + "{\"id\":\"services\",\"enabled\":true},{\"id\":\"about\",\"enabled\":true},{\"id\":\"hero\",\"enabled\":true}]");

        Result result = map(s);

        JsonNode content = page(result, "home").draft().content();
        assertEquals(List.of("hero", "services", "about", "portfolio", "blog", "contact"), types(content),
                "about is placed where its first enabled entry is");
        assertEquals(List.of(true, true, true, false, false, false), visibility(content));
        assertEquals(List.of("about", "hero"), findings(result, "BLOCK_DUPLICATE").stream().sorted().toList());
    }

    // ── Custom sections ───────────────────────────────────────────────────────

    private static final String TEAM = "{\"id\":\"custom-team-1234\",\"title\":\"Our <b>team</b>\",\"template\":\"cards\","
            + "\"heading\":\"Meet us\",\"cards\":[{\"title\":\"Ann\",\"text\":\"Lead\",\"image\":\"/ann.jpg\"}],\"pinned\":true}";
    private static final String NOTE = "{\"id\":\"custom-note-5678\",\"title\":\"Note\",\"heading\":\"\","
            + "\"text\":\"<p>Hello &amp; welcome</p><script>alert(1)</script>\",\"button\":{\"label\":\"Go\",\"href\":\"#contact\"}}";

    @Test
    void customSections_areMappedInBlockOrder_withTheirTemplateAsVariant() {
        Map<String, String> s = site();
        s.put("content.page.customSections", "[" + TEAM + "," + NOTE + "]");
        s.put("content.page.blockOrder", "[{\"id\":\"hero\",\"enabled\":true},{\"id\":\"custom-note-5678\",\"enabled\":true},"
                + "{\"id\":\"about\",\"enabled\":true},{\"id\":\"custom-team-1234\",\"enabled\":false},"
                + "{\"id\":\"services\",\"enabled\":true},{\"id\":\"portfolio\",\"enabled\":true},"
                + "{\"id\":\"blog\",\"enabled\":true},{\"id\":\"contact\",\"enabled\":true}]");

        JsonNode content = page(map(s), "home").draft().content();

        assertEquals(List.of("hero", "custom", "about", "custom", "services", "portfolio", "blog", "contact"), types(content));
        // The markup is content and stays exactly as typed; escaping is the renderer's business.
        assertJsonEquals(json(section("home", "custom", "text", true, "custom-note-5678",
                "{\"title\":\"Note\",\"heading\":\"\",\"text\":\"<p>Hello &amp; welcome</p><script>alert(1)</script>\","
                        + "\"button\":{\"label\":\"Go\",\"href\":\"#contact\"}}")), content.get(1));
        assertJsonEquals(json(section("home", "custom", "cards", false, "custom-team-1234",
                "{\"title\":\"Our <b>team</b>\",\"heading\":\"Meet us\","
                        + "\"cards\":[{\"title\":\"Ann\",\"text\":\"Lead\",\"image\":\"/ann.jpg\"}],\"pinned\":true}")), content.get(3));
        assertEquals(id("home", "custom-note-5678"), content.get(1).get("id").stringValue());
    }

    @Test
    void customSectionsNotInBlockOrder_areAppendedHidden_keepingTheirContent() {
        Map<String, String> s = site();
        s.put("content.page.customSections", "[" + TEAM + "]");

        Result result = map(s);

        JsonNode content = page(result, "home").draft().content();
        assertEquals(7, content.size());
        JsonNode last = content.get(6);
        assertEquals("custom", last.get("type").stringValue());
        assertFalse(last.get("visible").booleanValue());
        assertEquals("custom-team-1234", last.get("anchor").stringValue());
        assertEquals("Meet us", last.get("content").get("heading").stringValue());
        assertEquals(List.of("custom-team-1234"), findings(result, "BLOCK_APPENDED_HIDDEN"));
    }

    @Test
    void invalidCustomSections_areReported_andTheRestIsKept() {
        Map<String, String> s = site();
        s.put("content.page.customSections", "[" + NOTE + ",\"text\",null,{\"title\":\"No id\"},{\"id\":\"\",\"title\":\"Empty id\"},"
                + "{\"id\":\"hero\",\"title\":\"Shadows the hero\"}]");
        s.put("content.page.blockOrder", blocks("hero", "custom-note-5678", "about", "services", "portfolio", "blog", "contact"));

        Result result = map(s);

        JsonNode content = page(result, "home").draft().content();
        assertEquals(List.of("hero", "custom", "about", "services", "portfolio", "blog", "contact"), types(content));
        assertEquals(4, findings(result, "CUSTOM_INVALID").size(), "a string, null, no id, an empty id");
        assertEquals(List.of("hero"), findings(result, "CUSTOM_ID_SHADOWED"));
        assertEquals("Hero title", content.get(0).get("content").get("title").stringValue(), "the built-in wins, as it does today");
    }

    @Test
    void anUnknownCustomTemplate_isShownAsText_likeTheSite_andReported() {
        Map<String, String> s = site();
        s.put("content.page.customSections", "[{\"id\":\"custom-x-1111\",\"title\":\"X\",\"template\":\"carousel\",\"text\":\"t\"}]");
        s.put("content.page.blockOrder", blocks("hero", "custom-x-1111", "about", "services", "portfolio", "blog", "contact"));

        Result result = map(s);

        JsonNode custom = page(result, "home").draft().content().get(1);
        assertEquals("text", custom.get("variant").stringValue());
        assertJsonEquals(json("{\"title\":\"X\",\"text\":\"t\"}"), custom.get("content"));
        assertEquals(List.of("custom-x-1111"), findings(result, "CUSTOM_TEMPLATE_UNKNOWN"));
    }

    @Test
    void aRepeatedCustomSectionId_keepsTheLastOne_likeTheSite() {
        Map<String, String> s = site();
        s.put("content.page.customSections", "[{\"id\":\"custom-a-1111\",\"title\":\"First\"},{\"id\":\"custom-a-1111\",\"title\":\"Second\"}]");
        s.put("content.page.blockOrder", blocks("hero", "custom-a-1111", "about", "services", "portfolio", "blog", "contact"));

        Result result = map(s);

        JsonNode content = page(result, "home").draft().content();
        assertEquals(7, content.size());
        assertEquals("Second", content.get(1).get("content").get("title").stringValue());
        assertEquals(List.of("custom-a-1111"), findings(result, "CUSTOM_DUPLICATE_ID"));
    }

    // ── SEO ───────────────────────────────────────────────────────────────────

    @Test
    void seoSettings_becomeTheHomePagesSeoObject() {
        JsonNode seo = page(map(site()), "home").draft().seo();

        assertJsonEquals(json("{\"title\":\"SEO title\",\"description\":\"SEO description\",\"keywords\":\"a, b\","
                + "\"ogTitle\":\"OG title\",\"ogDescription\":\"OG description\",\"ogImage\":\"/og.png\","
                + "\"canonicalUrl\":\"https://example.org/\",\"robotsIndex\":true}"), seo);
    }

    @Test
    void blankSeoValues_areLeftOut_andOnlyTheWordFalseSwitchesIndexingOff() {
        Map<String, String> s = site();
        s.put("seo.ogImage", "");
        s.put("seo.canonicalUrl", "   ");
        s.put("seo.keywords", " kept ");
        s.put("seo.robotsIndex", " FALSE ");

        JsonNode seo = page(map(s), "home").draft().seo();

        assertJsonEquals(json("{\"title\":\"SEO title\",\"description\":\"SEO description\",\"keywords\":\" kept \","
                + "\"ogTitle\":\"OG title\",\"ogDescription\":\"OG description\",\"robotsIndex\":false}"), seo);
        for (String other : new String[]{"true", "yes", "0", "nope"}) {
            s.put("seo.robotsIndex", other);
            assertTrue(page(map(s), "home").draft().seo().get("robotsIndex").booleanValue(), other);
        }
        s.remove("seo.robotsIndex");
        assertFalse(page(map(s), "home").draft().seo().has("robotsIndex"), "absent stays absent: the renderer decides");
    }

    @Test
    void seoValuesOverTheLimit_areCutAndReported_insteadOfFailingTheWholeMigration() {
        Map<String, String> s = site();
        s.put("seo.metaTitle", "t".repeat(300));
        s.put("seo.metaDescription", "d".repeat(1500));

        Result result = map(s);

        JsonNode seo = page(result, "home").draft().seo();
        assertEquals(255, seo.get("title").stringValue().length());
        assertEquals(1000, seo.get("description").stringValue().length());
        assertEquals(List.of("seo.metaDescription", "seo.metaTitle"), findings(result, "SEO_TRUNCATED").stream().sorted().toList());
    }

    @Test
    void noSeoSettingsAtAll_meansNoSeoObject() {
        Map<String, String> s = site();
        s.keySet().removeIf(k -> k.startsWith("seo."));

        assertNull(page(map(s), "home").draft().seo());
    }

    // ── The blog ──────────────────────────────────────────────────────────────

    @Test
    void theBlogIndex_isItsOwnPage_withTheBlogSection() {
        MappedPage index = page(map(site()), "blog-index");

        assertEquals("blog", index.draft().slug());
        assertEquals("Blog & News", index.draft().title());
        assertFalse(index.draft().home());
        assertEquals(PageType.BLOG_INDEX, index.draft().type());
        assertTrue(index.published());
        assertJsonEquals(json("[" + section("blog-index", "blog", "default", true, "blog", BLOG) + "]"), index.draft().content());
        assertNull(index.draft().seo());
    }

    @Test
    void theBlogIndexShowsInTheNavigation_onlyIfTheHeaderLinksToTheBlog() {
        Map<String, String> s = site();
        MappedPage linked = page(map(s), "blog-index");
        assertTrue(linked.draft().navVisible());
        assertEquals(1, linked.draft().navOrder(), "its position in the header's link list");

        s.put("content.header.navLinks", "[{\"label\":\"A\",\"href\":\"#hero\"},{\"label\":\"B\",\"href\":\"#about\"},"
                + "{\"label\":\"Blog\",\"href\":\"/blog\"}]");
        MappedPage byPath = page(map(s), "blog-index");
        assertTrue(byPath.draft().navVisible());
        assertEquals(2, byPath.draft().navOrder());

        s.put("content.header.navLinks", "[{\"label\":\"A\",\"href\":\"#hero\"}]");
        assertFalse(page(map(s), "blog-index").draft().navVisible());
        s.put("content.header.navLinks", "broken");
        assertFalse(page(map(s), "blog-index").draft().navVisible());
        s.remove("content.header.navLinks");
        assertFalse(page(map(s), "blog-index").draft().navVisible());
    }

    @Test
    void theBlogIndexTitle_fallsBackToBlog() {
        Map<String, String> s = site();
        s.put("content.blog.sectionTitle", "  ");

        assertEquals("Blog", page(map(s), "blog-index").draft().title());
    }

    @Test
    void theBlogIndexIsPublished_exactlyWhenTheSiteShowsTheBlog() {
        Map<String, String> s = site();
        // The site's own test: the flag is on when it is absent or reads "true" in any case.
        for (String on : new String[]{null, "true", "TRUE", "True"}) {
            if (on == null) {
                s.remove("feature.blog.enabled");
            } else {
                s.put("feature.blog.enabled", on);
            }
            assertTrue(page(map(s), "blog-index").published(), String.valueOf(on));
        }
        for (String off : new String[]{"false", "FALSE", "0", "no", "", "yes"}) {
            s.put("feature.blog.enabled", off);
            Result result = map(s);
            assertFalse(page(result, "blog-index").published(), "'" + off + "'");
            assertEquals(List.of("blog-index"), findings(result, "BLOG_FEATURE_OFF"));
        }
    }

    private static final String POSTS = "["
            + "{\"title\":\"Über uns & Co!\",\"excerpt\":\"E0\",\"content\":\"<p>Hello</p>\",\"image\":\"/p0.jpg\",\"author\":\"A\",\"date\":\"06.03.2026\"},"
            + "{\"title\":\"Draft idea\",\"excerpt\":\"E1\",\"published\":false},"
            + "{\"title\":\"\",\"excerpt\":\"E2\"},"
            + "{\"title\":\"Über uns & Co!\"},"
            + "{\"title\":\"Blog\"},"
            + "{\"title\":\"Home\"},"
            + "{\"title\":\"Draft idea\",\"published\":false},"
            + "{\"published\":false}"
            + "]";

    @Test
    void everyPostBecomesAPage_publishedUnlessItsFlagIsTheBooleanFalse() {
        Map<String, String> s = site();
        s.put("content.blog.posts", POSTS);

        Result result = map(s);

        assertEquals(List.of("home", "blog-index", "blog-post:0", "blog-post:1", "blog-post:2", "blog-post:3",
                "blog-post:4", "blog-post:5", "blog-post:6", "blog-post:7"), legacyRefs(result));
        for (int i = 0; i < 8; i++) {
            MappedPage post = page(result, "blog-post:" + i);
            assertEquals(PageType.BLOG_POST, post.draft().type());
            assertFalse(post.draft().navVisible());
            assertFalse(post.draft().home());
            assertEquals(i != 1 && i != 6 && i != 7, post.published(), "post " + i);
        }
    }

    @Test
    void onlyTheBooleanFalseHidesAPost_becauseTheSiteComparesWithStrictInequality() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "[{\"title\":\"A\",\"published\":\"false\"},{\"title\":\"B\",\"published\":0},"
                + "{\"title\":\"C\",\"published\":null},{\"title\":\"D\",\"published\":false},{\"title\":\"E\",\"published\":[]}]");

        Result result = map(s);

        assertEquals(List.of(true, true, true, false, true),
                List.of(page(result, "blog-post:0").published(), page(result, "blog-post:1").published(),
                        page(result, "blog-post:2").published(), page(result, "blog-post:3").published(),
                        page(result, "blog-post:4").published()));
    }

    @Test
    void postSlugs_followTheUrlsTheSiteHasToday_andAreUniqueAndReserved() {
        Map<String, String> s = site();
        s.put("content.blog.posts", POSTS);

        Result result = map(s);

        assertEquals("uber-uns-co", page(result, "blog-post:0").draft().slug());
        assertEquals("draft-idea", page(result, "blog-post:1").draft().slug());
        // No title: post-<n>, n being the post's place among the published posts, as BlogDetailPage counts.
        assertEquals("post-1", page(result, "blog-post:2").draft().slug());
        assertEquals("uber-uns-co-2", page(result, "blog-post:3").draft().slug());
        assertEquals("blog-2", page(result, "blog-post:4").draft().slug(), "blog is the index's");
        assertEquals("home-2", page(result, "blog-post:5").draft().slug(), "home is the home page's");
        assertEquals("draft-idea-2", page(result, "blog-post:6").draft().slug());
        assertEquals("post-7", page(result, "blog-post:7").draft().slug(), "a draft counts in the full list");
        assertEquals(List.of("blog-post:3", "blog-post:4", "blog-post:5", "blog-post:6"), findings(result, "SLUG_COLLISION"));
    }

    @Test
    void aPublishedPostKeepsItsSlug_evenWhenADraftEarlierInTheListHasTheSameTitle() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "[{\"title\":\"Same\",\"published\":false},{\"title\":\"Same\"}]");

        Result result = map(s);

        assertEquals("same-2", page(result, "blog-post:0").draft().slug());
        assertEquals("same", page(result, "blog-post:1").draft().slug(), "published posts are assigned first");
    }

    @Test
    void aSuffixThatIsTakenToo_isSkipped() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "[{\"title\":\"Blog 2\"},{\"title\":\"Blog\"},{\"title\":\"Blog\"}]");

        Result result = map(s);

        assertEquals("blog-2", page(result, "blog-post:0").draft().slug());
        assertEquals("blog-3", page(result, "blog-post:1").draft().slug());
        assertEquals("blog-4", page(result, "blog-post:2").draft().slug());
    }

    @Test
    void aSlugOverTheLimit_isCutAtAHyphen() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "[{\"title\":\"" + "a".repeat(50) + " " + "b".repeat(60) + "\"},"
                + "{\"title\":\"" + "c".repeat(120) + "\"}]");

        Result result = map(s);

        assertEquals("a".repeat(50), page(result, "blog-post:0").draft().slug());
        assertEquals("c".repeat(100), page(result, "blog-post:1").draft().slug(), "no hyphen to cut at: cut at the limit");
        assertEquals(List.of("blog-post:0", "blog-post:1"), findings(result, "SLUG_TRUNCATED"));
    }

    @Test
    void aSuffixKeepsTheSlugWithinTheLimit() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "[{\"title\":\"" + "c".repeat(100) + "\"},{\"title\":\"" + "c".repeat(100) + "\"}]");

        Result result = map(s);

        assertEquals("c".repeat(100), page(result, "blog-post:0").draft().slug());
        assertEquals("c".repeat(98) + "-2", page(result, "blog-post:1").draft().slug());
    }

    @Test
    void postContent_isThePostWithoutItsPublishedFlag_andNothingIsInvented() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "[{\"title\":\"Hello\",\"excerpt\":null,\"content\":\"<p>x</p>\",\"image\":\"\","
                + "\"date\":\"06.03.2026\",\"published\":true,\"tags\":[\"a\",\"b\"],\"meta\":{\"views\":3}},"
                + "{\"title\":\"Bare\",\"published\":false}]");

        Result result = map(s);

        assertJsonEquals(json("[" + section("blog-post:0", "blog-post", "default", true, "blog-post",
                        "{\"title\":\"Hello\",\"excerpt\":null,\"content\":\"<p>x</p>\",\"image\":\"\",\"date\":\"06.03.2026\","
                                + "\"tags\":[\"a\",\"b\"],\"meta\":{\"views\":3}}") + "]"),
                page(result, "blog-post:0").draft().content());
        assertJsonEquals(json("[" + section("blog-post:1", "blog-post", "default", true, "blog-post", "{\"title\":\"Bare\"}") + "]"),
                page(result, "blog-post:1").draft().content());
        assertEquals("Hello", page(result, "blog-post:0").draft().title());
    }

    @Test
    void postTitles_areTrimmed_fallBackToBeitragN_andAreCut() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "[{\"title\":\"  Padded  \"},{\"excerpt\":\"no title\"},{\"title\":\"   \"},"
                + "{\"title\":\"" + "x".repeat(300) + "\"},{\"title\":\"Draft\",\"published\":false},{\"title\":12345}]");

        Result result = map(s);

        assertEquals("Padded", page(result, "blog-post:0").draft().title());
        assertEquals("Beitrag 1", page(result, "blog-post:1").draft().title());
        assertEquals("Beitrag 2", page(result, "blog-post:2").draft().title());
        assertEquals(255, page(result, "blog-post:3").draft().title().length());
        assertEquals("12345", page(result, "blog-post:5").draft().title());
        assertEquals("12345", page(result, "blog-post:5").draft().slug());
        assertEquals(List.of("blog-post:1", "blog-post:2"), findings(result, "POST_TITLE_FALLBACK"));
        assertEquals(List.of("blog-post:3"), findings(result, "POST_TITLE_TRUNCATED"));
    }

    @Test
    void aPostThatIsNotAnObject_isReportedAndSkipped_butStillCountsForTheNumbering() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "[null,\"text\",{\"title\":\"\"}]");

        Result result = map(s);

        assertEquals(List.of("home", "blog-index", "blog-post:2"), legacyRefs(result));
        assertEquals(List.of("blog-post:0", "blog-post:1"), findings(result, "POST_INVALID"));
        assertEquals("post-2", page(result, "blog-post:2").draft().slug(), "the site counts them among the visible posts");
    }

    @Test
    void invalidPostsJson_meansNoPosts_andIsReported() {
        Map<String, String> s = site();
        s.put("content.blog.posts", "{not json");

        Result result = map(s);

        assertEquals(List.of("home", "blog-index"), legacyRefs(result));
        assertEquals(List.of("content.blog.posts"), findings(result, "INVALID_JSON"));
    }

    // ── Storability ───────────────────────────────────────────────────────────

    @Test
    void textTheDatabaseCannotKeep_isReplaced_andReported_soTheMigrationDoesNotFail() {
        Map<String, String> s = site();
        s.put("content.hero.title", "Hero\u0000title");
        s.put("content.hero.subtitle", "Sub\ud800title");
        s.put("content.services.items", "[{\"title\":\"A\\u0000B\",\"text\":\"\\udc00\"}]");
        s.put("content.blog.posts", "[{\"title\":\"Post\\u0000One\"}]");
        s.put("seo.metaTitle", "Seo\u0000");

        Result result = map(s);

        JsonNode home = page(result, "home").draft().content();
        assertEquals("Hero\ufffdtitle", home.get(0).get("content").get("title").stringValue());
        assertEquals("Sub\ufffdtitle", home.get(0).get("content").get("subtitle").stringValue());
        assertEquals("A\ufffdB", home.get(2).get("content").get("items").get(0).get("title").stringValue());
        assertEquals("Post\ufffdOne", page(result, "blog-post:0").draft().title());
        assertEquals("Seo\ufffd", page(result, "home").draft().seo().get("title").stringValue());
        assertTrue(findings(result, "SANITIZED").size() >= 4);
        result.pages().forEach(p -> PageService.validated(p.draft()));
    }

    @Test
    void aNumberOutsideTheRange_becomesNull_andTranslationValuesAreRepairedToo() {
        Map<String, String> s = site();
        s.put("content.services.items", "[{\"title\":\"A\",\"price\":1e999}]");

        Result result = map(s, row("content.about.paragraphs", "en", "[\"One\\u0000\",\"Paragraph two\"]"));

        JsonNode item = page(result, "home").draft().content().get(2).get("content").get("items").get(0);
        assertTrue(item.get("price").isNull());
        assertEquals("One�", page(result, "home").draft().translationsSnapshot().get("en")
                .get("section." + id("home", "about") + ".paragraphs.0").stringValue());
        assertEquals(List.of("home/content", "home/translations"), findings(result, "SANITIZED"));
        result.pages().forEach(p -> PageService.validated(p.draft()));
    }

    @Test
    void validPairsLikeEmoji_areNotTouched() {
        Map<String, String> s = site();
        s.put("content.hero.title", "Hi 🎨 Größe İstanbul");

        Result result = map(s);

        assertEquals("Hi 🎨 Größe İstanbul", page(result, "home").draft().content().get(0).get("content").get("title").stringValue());
        assertTrue(findings(result, "SANITIZED").isEmpty());
    }

    @Test
    void everyMappedDraft_passesTheServicesOwnValidation() {
        Map<String, String> s = site();
        s.put("content.blog.posts", POSTS);
        s.put("content.page.customSections", "[" + TEAM + "," + NOTE + "]");

        map(s).pages().forEach(p -> {
            PageService.PageDraft validated = PageService.validated(p.draft());
            assertEquals(p.draft().slug(), validated.slug(), p.legacyRef());
        });
    }

    // ── The section schema (#34) ──────────────────────────────────────────────

    /**
     * A site in which every text the section schema marks as translatable exists: both hero buttons, every key of the contact
     * form, a label on a social link, posts, a cards section and a text section.
     */
    private static Map<String, String> completeSite() {
        Map<String, String> s = site();
        s.put("content.hero.buttons", "{\"primary\":{\"label\":\"Talk\",\"href\":\"#contact\"},\"secondary\":{\"label\":\"More\",\"href\":\"#about\"}}");
        s.put("content.contact.socials", "[{\"icon\":\"fab fa-x\",\"href\":\"#\",\"label\":\"X\"}]");
        s.put("content.contact.form", "{\"namePlaceholder\":\"Name *\",\"emailPlaceholder\":\"Mail *\",\"subjectPlaceholder\":\"Subject\","
                + "\"messagePlaceholder\":\"Message *\",\"dropzoneText\":\"Drop files\",\"dropzoneDragging\":\"Drop now\","
                + "\"dropzoneHint\":\"Max 5 MB\",\"uploadLabel\":\"Attach\",\"submitLabel\":\"Send\",\"sendingLabel\":\"Sending\","
                + "\"successMsg\":\"Thanks\"}");
        s.put("content.blog.posts", POSTS);
        s.put("content.page.customSections", "[" + TEAM + "," + NOTE + "]");
        s.put("content.page.blockOrder", blocks("hero", "about", "custom-team-1234", "services", "portfolio", "blog",
                "custom-note-5678", "contact"));
        return s;
    }

    @Test
    void everyPageOfACompleteSite_passesTheSectionSchema() {
        Result result = map(completeSite());

        assertTrue(result.pages().size() > 8, "the home page, the blog index and the posts: " + legacyRefs(result));
        for (MappedPage page : result.pages()) {
            assertEquals(List.of(), SectionSchemaValidator.shared().violations(page.draft().content(), 10), page.legacyRef());
        }
    }

    /** The paths of every text the schema marks {@code x-translatable}, by section type, array positions as {@code *}. */
    private static Map<String, Set<String>> translatableBySchema() throws IOException {
        JsonNode schema;
        try (InputStream in = SectionSchemaValidator.class.getClassLoader().getResourceAsStream(SectionSchemaValidator.RESOURCE)) {
            schema = json(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        }
        Map<String, Set<String>> byType = new TreeMap<>();
        for (JsonNode alternative : schema.get("anyOf").values()) {
            markedPaths(alternative.at("/properties/content"), "", byType.computeIfAbsent(
                    alternative.at("/properties/type/const").stringValue(), type -> new TreeSet<>()));
        }
        return byType;
    }

    private static void markedPaths(JsonNode schema, String path, Set<String> into) {
        if (schema.has("x-translatable")) {
            into.add(path);
        }
        schema.path("properties").properties().forEach(property ->
                markedPaths(property.getValue(), path.isEmpty() ? property.getKey() : path + "." + property.getKey(), into));
        if (schema.path("items").isObject()) {
            markedPaths(schema.get("items"), path.isEmpty() ? "*" : path + ".*", into);
        }
    }

    /** {@code items.0.title} as {@code items.*.title}: the way the schema names a text inside a list. */
    private static String pattern(String path) {
        return Arrays.stream(path.split("\\.")).map(part -> part.chars().allMatch(Character::isDigit) ? "*" : part)
                .collect(Collectors.joining("."));
    }

    /** A mark on a list ({@code paragraphs}) covers its items ({@code paragraphs.*}); any other mark covers exactly its own path. */
    private static boolean covers(String mark, String path) {
        return path.equals(mark) || path.startsWith(mark + ".");
    }

    /**
     * A text the schema offers for translation that the legacy site never had, so no legacy translation can reach it and the
     * mapper has nothing to carry: the picture of a hero (the legacy hero has none). Listing it is a decision, and the test below
     * fails once the complete site has the text, or the schema stops marking it: the entry is then to go.
     */
    private static final Set<String> ONLY_IN_THE_SCHEMA = Set.of(
            "hero.image.alt",
            // New section types added in #39 have no legacy content to migrate:
            "gallery.sectionTitle", "gallery.images.*.alt",
            "rich-text.sectionTitle", "rich-text.content",
            "cta.sectionTitle", "cta.heading", "cta.text", "cta.button.label",
            "timeline.sectionTitle", "timeline.items.*.title", "timeline.items.*.text",
            "testimonials.sectionTitle", "testimonials.items.*.text",
            "faq.sectionTitle", "faq.items.*.question", "faq.items.*.answer",
            // Tags added in #50 are new, not migrated: the legacy site never had them either.
            "blog-post.tags"
    );

    /**
     * What the schema calls a translatable text and what the mapper can carry have to agree, or a legacy translation of a text
     * the editor offers for translation would silently stay behind. Every text of a complete site gets an English row; whatever
     * the schema marks must then have come out of the mapper as an entry of a snapshot.
     */
    @Test
    void everyTextTheSchemaMarksAsTranslatable_isOneThatALegacyTranslationReaches() throws IOException {
        Map<String, String> settings = completeSite();
        Map<String, Set<String>> exercised = new TreeMap<>();
        List<TranslationRow> rows = new ArrayList<>();
        for (MappedPage page : map(settings).pages()) {
            for (JsonNode section : page.draft().content()) {
                List<String[]> texts = new ArrayList<>();
                collect(section.get("content"), "", texts);
                for (String[] text : texts) {
                    rows.add(row(legacyKey(settings, page, section, text[0]), "en", text[1] + " EN"));
                    exercised.computeIfAbsent(section.get("type").stringValue(), type -> new TreeSet<>()).add(pattern(text[0]));
                }
            }
        }

        Map<String, Set<String>> routed = new TreeMap<>();
        for (MappedPage page : LegacyContentMapper.map(new Input(Map.copyOf(settings), rows)).pages()) {
            JsonNode english = page.draft().translationsSnapshot() == null ? null : page.draft().translationsSnapshot().get("en");
            for (JsonNode section : page.draft().content()) {
                String prefix = "section." + section.get("id").stringValue() + ".";
                if (english != null) {
                    english.propertyNames().stream().filter(key -> key.startsWith(prefix)).forEach(key ->
                            routed.computeIfAbsent(section.get("type").stringValue(), type -> new TreeSet<>()).add(pattern(key.substring(prefix.length()))));
                }
            }
        }

        Map<String, Set<String>> marked = translatableBySchema();
        assertEquals(Set.of("hero", "about", "services", "portfolio", "blog", "contact", "custom", "blog-post",
                "header", "footer", "gallery", "rich-text", "cta", "timeline", "testimonials", "faq"), marked.keySet());
        List<String> problems = new ArrayList<>();
        marked.forEach((type, marks) -> marks.forEach(mark -> {
            boolean inTheSite = exercised.getOrDefault(type, Set.of()).stream().anyMatch(path -> covers(mark, path));
            if (ONLY_IN_THE_SCHEMA.contains(type + "." + mark)) {
                if (inTheSite) {
                    problems.add(type + "." + mark + ": listed as one the legacy site never had, but the complete site has it (take it off the list)");
                }
            } else if (!inTheSite) {
                problems.add(type + "." + mark + ": the complete site has no such text (complete the fixture)");
            } else if (routed.getOrDefault(type, Set.of()).stream().noneMatch(path -> covers(mark, path))) {
                problems.add(type + "." + mark + ": a legacy translation of it reaches no snapshot");
            }
        }));
        ONLY_IN_THE_SCHEMA.forEach(entry -> assertTrue(
                marked.getOrDefault(entry.substring(0, entry.indexOf('.')), Set.of()).contains(entry.substring(entry.indexOf('.') + 1)),
                entry + " is not marked as translatable any more (take it off the list)"));
        assertEquals(List.of(), problems);
    }

    // ── Translations ──────────────────────────────────────────────────────────

    private static JsonNode snapshot(Result result, String legacyRef) {
        return page(result, legacyRef).draft().translationsSnapshot();
    }

    @Test
    void aLeafRow_becomesAnEntryInTheSnapshot_keyedBySectionIdAndPath() {
        Result result = map(site(),
                row("content.hero.title", "en", "Hero EN"),
                row("content.services.items.1.text", "en", "Fast EN"),
                row("content.about.paragraphs.0", "en", "Paragraph one EN"),
                row("content.hero.buttons.primary.label", "en", "Talk EN"));

        assertJsonEquals(json("{\"en\":{"
                + "\"section." + id("home", "hero") + ".title\":\"Hero EN\","
                + "\"section." + id("home", "hero") + ".buttons.primary.label\":\"Talk EN\","
                + "\"section." + id("home", "services") + ".items.1.text\":\"Fast EN\","
                + "\"section." + id("home", "about") + ".paragraphs.0\":\"Paragraph one EN\"}}"), snapshot(result, "home"));
        assertEquals(new LanguageStats(4, 0, List.of()), result.report().translations().get("en"));
    }

    @Test
    void aRowEqualToTheBaseText_isCountedButNotEmitted() {
        Result result = map(site(), row("content.hero.title", "en", "Hero title"), row("content.hero.subtitle", "en", "Sub EN"));

        assertJsonEquals(json("{\"en\":{\"section." + id("home", "hero") + ".subtitle\":\"Sub EN\"}}"), snapshot(result, "home"));
        assertEquals(new LanguageStats(1, 1, List.of()), result.report().translations().get("en"));
    }

    @Test
    void noTranslations_meansNoSnapshot() {
        assertNull(snapshot(map(site()), "home"));
        assertNull(snapshot(map(site(), row("content.hero.title", "en", "Hero title")), "home"), "identical rows add nothing");
    }

    @Test
    void theBaseLanguageAndTheHeaderAndFooter_areLeftAlone() {
        Result result = map(site(),
                row("content.hero.title", "de", "Anderer deutscher Text"),
                row("content.header.brand", "en", "Brand EN"),
                row("content.footer.brand", "en", "Footer EN"),
                row("content.footer.navLinks.0.label", "en", "x"),
                row("nav.home", "en", "Home"),
                row("hero.cta.primary", "en", "Get in touch"));

        assertNull(snapshot(result, "home"));
        assertTrue(result.report().translations().isEmpty() || result.report().translations().values().stream()
                .allMatch(l -> l.mapped() == 0 && l.unmapped().isEmpty()));
        assertEquals(1, result.report().baseLanguageRows());
    }

    @Test
    void rowsThatMatchNoBaseText_areReported_notDropped() {
        Result result = map(site(),
                row("content.services.items.9.title", "en", "stale index"),
                row("content.services.items.0.nothing", "en", "unknown path"),
                row("content.blog.posts.draft.0.title", "en", "temp row"),
                row("content.page.blockOrder.0.enabled", "en", "false"),
                row("content.mystery.key", "en", "unknown root"),
                row("content.hero.title.extra", "en", "below a text"),
                row("content.hero.subtitle", "en", null));

        assertNull(snapshot(result, "home"));
        assertEquals(List.of("content.blog.posts.draft.0.title", "content.hero.subtitle", "content.hero.title.extra",
                        "content.mystery.key", "content.page.blockOrder.0.enabled", "content.services.items.0.nothing",
                        "content.services.items.9.title"),
                result.report().translations().get("en").unmapped().stream().sorted().toList());
    }

    @Test
    void aWholeJsonRow_isReducedToItsLeaves_andTheWholeRowWinsOverLeafRows() {
        Result result = map(site(),
                row("content.about.paragraphs", "tr", "[\"Paragraf bir\",\"Paragraph two\"]"),
                row("content.about.paragraphs.1", "tr", "ignored, the site never applies it next to a whole row"));

        assertJsonEquals(json("{\"tr\":{\"section." + id("home", "about") + ".paragraphs.0\":\"Paragraf bir\"}}"), snapshot(result, "home"));
        LanguageStats tr = result.report().translations().get("tr");
        assertEquals(1, tr.mapped());
        assertEquals(1, tr.identical());
        assertEquals(List.of("content.about.paragraphs.1"), tr.unmapped());
    }

    @Test
    void aWholeRowThatChangesTheStructure_isReported_andOnlyItsOverlayIsEmitted() {
        Result result = map(site(),
                row("content.services.items", "en",
                        "[{\"title\":\"Design EN\",\"text\":\"Pretty\",\"icon\":\"fa-pen\"}]"));

        assertJsonEquals(json("{\"en\":{\"section." + id("home", "services") + ".items.0.title\":\"Design EN\"}}"), snapshot(result, "home"));
        assertEquals(List.of("content.services.items"), findings(result, "WHOLE_ROW_DIVERGES"));
    }

    @Test
    void aWholeRowWithMoreItemsThanTheBase_reportsTheExtraTexts() {
        Result result = map(site(),
                row("content.about.paragraphs", "en", "[\"One\",\"Two\",\"Three\"]"));

        assertEquals(List.of("content.about.paragraphs.2"), result.report().translations().get("en").unmapped());
        assertEquals(List.of("content.about.paragraphs"), findings(result, "WHOLE_ROW_DIVERGES"));
    }

    // ── What the cutover must not lose: translated text the site shows and the pages cannot carry ──

    @Test
    void anExtraTextOfAWholeRow_isNotCarried_perLanguage_andTheSiteShowsIt() {
        Result result = map(site(),
                row("content.about.paragraphs", "tr", "[\"Bir\",\"Paragraph two\",\"Üç\"]"),
                row("content.about.paragraphs", "en", "[\"One\",\"Two\",\"Three\"]"));

        assertEquals(List.of("content.about.paragraphs.2 (en)", "content.about.paragraphs.2 (tr)"),
                findings(result, "TRANSLATION_TEXT_NOT_CARRIED"));
        List<Finding> notCarried = result.report().findings().stream().filter(f -> f.code().equals("TRANSLATION_TEXT_NOT_CARRIED")).toList();
        assertTrue(notCarried.get(0).message().contains("für en"), notCarried.get(0).message());
        assertTrue(notCarried.get(1).message().contains("für tr"), notCarried.get(1).message());
    }

    @Test
    void whatTheSiteNeverShows_isNotReportedAsNotCarried_butStaysInTheUnmappedInventory() {
        Result result = map(site(),
                row("content.services.items.9.title", "en", "stale index"),
                row("content.services.items.0.nothing", "en", "unknown path"),
                row("content.blog.posts.draft.0.title", "en", "temp row"),
                row("content.page.blockOrder.0.enabled", "en", "false"),
                row("content.mystery.key", "en", "unknown root"),
                row("content.hero.title.extra", "en", "below a text"),
                row("content.hero.subtitle", "en", null),
                row("content.about.paragraphs", "tr", "[\"Paragraf bir\",\"Paragraph two\"]"),
                row("content.about.paragraphs.1", "tr", "ignored, the site never applies it next to a whole row"),
                row("content.services.items", "fr", "just some text"));

        assertEquals(List.of(), findings(result, "TRANSLATION_TEXT_NOT_CARRIED"));
        assertEquals(7, result.report().translations().get("en").unmapped().size(), "the operator's inventory is complete");
        assertEquals(List.of("content.about.paragraphs.1"), result.report().translations().get("tr").unmapped());
        assertEquals(List.of("content.services.items"), result.report().translations().get("fr").unmapped());
    }

    @Test
    void aWholeRowWithFewerTextsThanTheBase_losesNothing() {
        Result result = map(site(), row("content.about.paragraphs", "en", "[\"Only one\"]"));

        assertEquals(List.of("content.about.paragraphs"), findings(result, "WHOLE_ROW_DIVERGES"));
        assertEquals(List.of(), findings(result, "TRANSLATION_TEXT_NOT_CARRIED"));
    }

    @Test
    void aWholeRowThatIsNotJson_isReported_becauseTheSiteWouldShowTheEmptyFallback() {
        Result result = map(site(), row("content.services.items", "en", "just some text"));

        assertNull(snapshot(result, "home"));
        assertEquals(List.of("content.services.items"), findings(result, "WHOLE_ROW_INVALID"));
        assertEquals(List.of("content.services.items"), result.report().translations().get("en").unmapped());
    }

    @Test
    void aWholeRowForATextSetting_isTheTranslation() {
        Result result = map(site(), row("content.contact.heading", "en", "Talk to us EN"));

        assertJsonEquals(json("{\"en\":{\"section." + id("home", "contact") + ".heading\":\"Talk to us EN\"}}"), snapshot(result, "home"));
    }

    @Test
    void theBlogLabels_goIntoTheHomeAndTheIndexSnapshot() {
        Result result = map(site(), row("content.blog.sectionTitle", "en", "Blog EN"), row("content.blog.readMoreLabel", "en", "More"));

        assertJsonEquals(json("{\"en\":{\"section." + id("home", "blog") + ".sectionTitle\":\"Blog EN\","
                + "\"section." + id("home", "blog") + ".readMoreLabel\":\"More\"}}"), snapshot(result, "home"));
        assertJsonEquals(json("{\"en\":{\"section." + id("blog-index", "blog") + ".sectionTitle\":\"Blog EN\","
                + "\"section." + id("blog-index", "blog") + ".readMoreLabel\":\"More\"}}"), snapshot(result, "blog-index"));
        assertEquals(new LanguageStats(2, 0, List.of()), result.report().translations().get("en"));
    }

    @Test
    void postTranslations_landOnThePostsOwnPage_andADraftsStayInItsSnapshot() {
        Map<String, String> s = site();
        s.put("content.blog.posts", POSTS);

        Result result = map(s,
                row("content.blog.posts.0.title", "en", "Post zero EN"),
                row("content.blog.posts.0.excerpt", "en", "E0 EN"),
                row("content.blog.posts.1.excerpt", "en", "Secret draft text"));

        assertJsonEquals(json("{\"en\":{\"section." + id("blog-post:0", "blog-post") + ".title\":\"Post zero EN\","
                + "\"section." + id("blog-post:0", "blog-post") + ".excerpt\":\"E0 EN\"}}"), snapshot(result, "blog-post:0"));
        assertJsonEquals(json("{\"en\":{\"section." + id("blog-post:1", "blog-post") + ".excerpt\":\"Secret draft text\"}}"),
                snapshot(result, "blog-post:1"));
        for (MappedPage other : result.pages()) {
            if (!other.legacyRef().equals("blog-post:1")) {
                assertFalse(String.valueOf(other.draft().translationsSnapshot()).contains("Secret draft text"),
                        "a draft's text must not appear on " + other.legacyRef());
            }
        }
        assertNull(snapshot(result, "home"));
    }

    @Test
    void customSectionTranslations_followTheSectionNotItsArrayIndex() {
        Map<String, String> s = site();
        s.put("content.page.customSections", "[" + TEAM + "," + NOTE + "]");
        s.put("content.page.blockOrder", "[{\"id\":\"custom-note-5678\",\"enabled\":true},{\"id\":\"custom-team-1234\",\"enabled\":true},"
                + "{\"id\":\"hero\",\"enabled\":true},{\"id\":\"about\",\"enabled\":true},{\"id\":\"services\",\"enabled\":true},"
                + "{\"id\":\"portfolio\",\"enabled\":true},{\"id\":\"blog\",\"enabled\":true},{\"id\":\"contact\",\"enabled\":true}]");

        Result result = map(s,
                row("content.page.customSections.0.title", "en", "Our team EN"),
                row("content.page.customSections.0.cards.0.text", "en", "Lead EN"),
                row("content.page.customSections.1.text", "en", "Note EN"),
                row("content.page.customSections.0.id", "en", "custom-team-9999"),
                row("content.page.customSections.0.template", "en", "text"));

        assertJsonEquals(json("{\"en\":{"
                + "\"section." + id("home", "custom-team-1234") + ".title\":\"Our team EN\","
                + "\"section." + id("home", "custom-team-1234") + ".cards.0.text\":\"Lead EN\","
                + "\"section." + id("home", "custom-note-5678") + ".text\":\"Note EN\"}}"), snapshot(result, "home"));
        assertEquals(List.of("content.page.customSections.0.id", "content.page.customSections.0.template"),
                result.report().translations().get("en").unmapped().stream().sorted().toList(),
                "the id and the template are not content");
    }

    @Test
    void translationsOfASkippedCustomSection_areReported() {
        Map<String, String> s = site();
        s.put("content.page.customSections", "[{\"title\":\"No id\"}]");

        Result result = map(s, row("content.page.customSections.0.title", "en", "No id EN"));

        assertNull(snapshot(result, "home"));
        assertEquals(List.of("content.page.customSections.0.title"), result.report().translations().get("en").unmapped());
    }

    @Test
    void severalLanguages_getTheirOwnEntries_inAStableOrder() {
        Result result = map(site(),
                row("content.hero.title", "tr", "Hero TR"),
                row("content.hero.title", "en", "Hero EN"),
                row("content.hero.title", "fr", "Hero FR"));

        JsonNode snapshot = snapshot(result, "home");
        List<String> languages = new ArrayList<>();
        snapshot.propertyNames().forEach(languages::add);
        assertEquals(List.of("en", "fr", "tr"), languages);
        assertEquals(List.of("en", "fr", "tr"), new ArrayList<>(result.report().translations().keySet()));
    }

    /**
     * The equivalence the migration promises: for every language and every text of the base content, what the
     * site shows today (the leaf rows laid over the base text, found by the full Settings key and the path) is what the
     * new model shows (the snapshot entry of the section, else the base text). Written without the mapper's code:
     * it walks the produced documents and asks the rows.
     */
    @Test
    void forEveryLanguageAndText_thePageModelShowsWhatTheSiteShowsToday() {
        Map<String, String> s = site();
        s.put("content.blog.posts", POSTS);
        s.put("content.page.customSections", "[" + TEAM + "," + NOTE + "]");
        s.put("content.page.blockOrder", blocks("hero", "about", "custom-team-1234", "services", "portfolio", "blog",
                "custom-note-5678", "contact"));
        Map<String, String> rows = new LinkedHashMap<>();
        rows.put("content.hero.title", "Hero EN");
        rows.put("content.hero.buttons.primary.label", "Talk EN");
        rows.put("content.about.heading", "About heading EN");
        rows.put("content.about.paragraphs.1", "Paragraph two EN");
        rows.put("content.about.stats.0.label", "Years EN");
        rows.put("content.services.items.0.title", "Design EN");
        rows.put("content.services.items.1.text", "Fast EN");
        rows.put("content.portfolio.slides.0.subtitle", "CMS EN");
        rows.put("content.blog.readMoreLabel", "More EN");
        rows.put("content.contact.info.address", "Berlin EN");
        rows.put("content.contact.form.submitLabel", "Send EN");
        rows.put("content.page.customSections.0.cards.0.title", "Ann EN");
        rows.put("content.page.customSections.1.text", "Note EN");
        rows.put("content.blog.posts.0.excerpt", "E0 EN");
        rows.put("content.blog.posts.2.excerpt", "E2 EN");
        rows.put("content.blog.posts.4.title", "Blog EN");
        List<TranslationRow> all = new ArrayList<>();
        rows.forEach((k, v) -> all.add(row(k, "en", v)));
        Result result = LegacyContentMapper.map(new Input(Map.copyOf(s), List.copyOf(all)));

        int checked = 0;
        for (MappedPage page : result.pages()) {
            JsonNode snapshot = page.draft().translationsSnapshot() == null ? null : page.draft().translationsSnapshot().get("en");
            for (JsonNode section : page.draft().content()) {
                String sectionId = section.get("id").stringValue();
                List<String[]> texts = new ArrayList<>();
                collect(section.get("content"), "", texts);
                for (String[] text : texts) {
                    String path = text[0];
                    String base = text[1];
                    String shownByTheModel = snapshot != null && snapshot.has("section." + sectionId + "." + path)
                            ? snapshot.get("section." + sectionId + "." + path).stringValue() : base;
                    String shownToday = shownToday(s, page, section, path, base, rows);
                    assertEquals(shownToday, shownByTheModel, page.legacyRef() + " " + section.get("type").stringValue() + " " + path);
                    checked++;
                }
            }
        }
        assertTrue(checked >= 50, "the fixture must actually exercise the texts: " + checked);
    }

    /** What the site shows for a text: the row for the legacy Settings key and path, else the base text. */
    private static String shownToday(Map<String, String> settings, MappedPage page, JsonNode section, String path,
                                     String base, Map<String, String> rows) {
        return rows.getOrDefault(legacyKey(settings, page, section, path), base);
    }

    /** The Settings key a translation row of a text in a section has: the inverse of where the mapper puts the text. */
    private static String legacyKey(Map<String, String> settings, MappedPage page, JsonNode section, String path) {
        String type = section.get("type").stringValue();
        if (type.equals("custom")) {
            return "content.page.customSections." + customIndex(settings, section.get("anchor").stringValue()) + "." + path;
        } else if (type.equals("blog-post")) {
            return "content.blog.posts." + page.legacyRef().substring("blog-post:".length()) + "." + path;
        }
        return "content." + type + "." + path;
    }

    private static int customIndex(Map<String, String> settings, String id) {
        JsonNode sections = json(settings.get("content.page.customSections"));
        for (int i = 0; i < sections.size(); i++) {
            if (id.equals(sections.get(i).get("id").stringValue())) {
                return i;
            }
        }
        throw new AssertionError(id);
    }

    private static void collect(JsonNode node, String path, List<String[]> out) {
        if (node.isString()) {
            if (!path.isEmpty()) {
                out.add(new String[]{path, node.stringValue()});
            }
        } else if (node.isArray()) {
            for (int i = 0; i < node.size(); i++) {
                collect(node.get(i), path.isEmpty() ? String.valueOf(i) : path + "." + i, out);
            }
        } else if (node.isObject()) {
            node.properties().forEach(e -> collect(e.getValue(), path.isEmpty() ? e.getKey() : path + "." + e.getKey(), out));
        }
    }

    // ── Purity ────────────────────────────────────────────────────────────────

    @Test
    void theMapperTouchesNothing_andIsRepeatable() {
        Map<String, String> s = site();
        s.put("content.blog.posts", POSTS);
        Input input = new Input(Map.copyOf(s), List.of(row("content.hero.title", "en", "Hero EN")));

        Result first = LegacyContentMapper.map(input);
        Result second = LegacyContentMapper.map(input);

        assertEquals(first, second);
        assertNotNull(first.report());
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static List<String> types(JsonNode content) {
        List<String> types = new ArrayList<>();
        content.forEach(section -> types.add(section.get("type").stringValue()));
        return types;
    }

    private static List<Boolean> visibility(JsonNode content) {
        List<Boolean> visible = new ArrayList<>();
        content.forEach(section -> visible.add(section.get("visible").booleanValue()));
        return visible;
    }
}
