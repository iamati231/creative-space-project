package de.creativespace.backend.common;

import de.creativespace.backend.common.UrlSafety.Context;
import de.creativespace.backend.common.UrlSafety.Violation;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The rules that keep a {@code javascript:} link out of stored content (#XSS). The cases of what a URL may be are not
 * in this class: they are in {@code shared/url-safety-vectors.json}, which the frontend's {@code safeUrl.test.ts} reads
 * too, so both sides give the same answer for every case. What is tested here is what only the backend does: which
 * fields of a stored value are URLs, and the messages.
 */
class UrlSafetyTest {

    /** A backslash, so the source needs no escape that Java reads as a unicode escape. */
    private static final String BS = String.valueOf((char) 92);

    // ── the shared cases ────────────────────────────────────────────────────

    private static final JsonNode VECTORS = readVectors();

    private static JsonNode readVectors() {
        Path dir = Path.of("").toAbsolutePath();
        for (; dir != null; dir = dir.getParent()) {
            Path file = dir.resolve("shared").resolve("url-safety-vectors.json");
            if (Files.exists(file)) {
                try {
                    return JsonMapper.builder().build().readTree(Files.readString(file));
                } catch (IOException e) {
                    throw new IllegalStateException(file + " cannot be read", e);
                }
            }
        }
        throw new IllegalStateException("shared/url-safety-vectors.json not found in any parent of " + Path.of("").toAbsolutePath());
    }

    /** {U+XXXX} in the file stands for one code point, so invisible characters stay visible there. */
    private static String expand(String text) {
        Matcher placeholder = Pattern.compile("\\{U\\+([0-9A-Fa-f]{4,6})}").matcher(text);
        StringBuilder out = new StringBuilder();
        while (placeholder.find()) {
            placeholder.appendReplacement(out, Matcher.quoteReplacement(new String(Character.toChars(Integer.parseInt(placeholder.group(1), 16)))));
        }
        placeholder.appendTail(out);
        return out.toString();
    }

    private static String outcome(JsonNode testCase, String context) {
        JsonNode own = testCase.get(context);
        return (own != null ? own : testCase.get("both")).stringValue();
    }

    static Stream<Arguments> sharedCases() {
        List<Arguments> cases = new ArrayList<>();
        for (JsonNode group : VECTORS.get("groups")) {
            for (JsonNode testCase : group.get("cases")) {
                String value = testCase.get("value").isNull() ? null : expand(testCase.get("value").stringValue());
                cases.add(Arguments.of(group.get("name").stringValue() + ": " + UrlSafety.excerpt(value), value,
                        outcome(testCase, "link"), outcome(testCase, "media")));
            }
        }
        return cases.stream();
    }

    private static void assertOutcome(String value, Context context, String expected) {
        Optional<String> reason = UrlSafety.reasonToRefuse(value, context);
        assertEquals("refuse".equals(expected), reason.isPresent(),
                context + " " + UrlSafety.excerpt(value) + " should be " + expected + ", but the answer is " + reason.orElse("allowed"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("sharedCases")
    void everySharedCase_hasTheOutcomeOfTheVectorsFile(String name, String value, String link, String media) {
        assertOutcome(value, Context.LINK, link);
        assertOutcome(value, Context.MEDIA, media);
    }

    private static boolean listedAsForbidden(int codePoint) {
        for (JsonNode range : VECTORS.get("forbiddenCodePointRanges")) {
            if (codePoint >= Integer.parseInt(range.get(0).stringValue(), 16) && codePoint <= Integer.parseInt(range.get(1).stringValue(), 16)) {
                return true;
            }
        }
        return false;
    }

    /** The ends of every listed range, the middle, and the code point on each side of it. */
    static Stream<Arguments> codePointsAroundTheForbiddenRanges() {
        TreeSet<Integer> probes = new TreeSet<>();
        for (JsonNode range : VECTORS.get("forbiddenCodePointRanges")) {
            int from = Integer.parseInt(range.get(0).stringValue(), 16);
            int to = Integer.parseInt(range.get(1).stringValue(), 16);
            for (int codePoint : new int[]{from - 1, from, (from + to) / 2, to, to + 1}) {
                if (codePoint >= 0) {
                    probes.add(codePoint);
                }
            }
        }
        return probes.stream().map(codePoint -> Arguments.of(String.format("%04X", codePoint), codePoint));
    }

    @ParameterizedTest(name = "U+{0}")
    @MethodSource("codePointsAroundTheForbiddenRanges")
    void aCodePoint_isRefusedInAUrlExactlyWhenTheVectorsFileListsIt(String hex, int codePoint) {
        String character = new String(Character.toChars(codePoint));
        boolean forbidden = listedAsForbidden(codePoint);
        for (Context context : Context.values()) {
            assertEquals(forbidden, UrlSafety.reasonToRefuse("https://example.org/a" + character + "b", context).isPresent(), "inside, " + context);
            if (forbidden) {
                // not removed as if it were a space: around a value it is refused as well
                assertTrue(UrlSafety.reasonToRefuse(character + "https://example.org/", context).isPresent(), "before, " + context);
                assertTrue(UrlSafety.reasonToRefuse("https://example.org/" + character, context).isPresent(), "after, " + context);
            }
        }
    }

    // ── what only the backend decides ───────────────────────────────────────

    @Test
    void aUrl_isRefusedWhenItIsLongerThan2048Characters() {
        for (Context context : Context.values()) {
            assertTrue(UrlSafety.reasonToRefuse("https://example.org/" + "a".repeat(2100), context).isPresent());
            assertFalse(UrlSafety.reasonToRefuse("https://example.org/" + "a".repeat(2000), context).isPresent());
            // the spaces around a value do not count
            assertFalse(UrlSafety.reasonToRefuse(" ".repeat(100) + "https://example.org/" + "a".repeat(2000) + " ".repeat(100), context).isPresent());
        }
    }

    @Test
    void theReason_names_theScheme_whatIsAllowed_andWhatIsWrongWithAnAddress() {
        assertEquals("das Schema 'javascript:' ist hier nicht erlaubt (erlaubt: http, https, mailto, tel oder ein relativer Link)",
                UrlSafety.reasonToRefuse("JaVaScRiPt:alert(1)", Context.LINK).orElseThrow());
        assertEquals("das Schema 'mailto:' ist hier nicht erlaubt (erlaubt: http, https oder ein relativer Link)",
                UrlSafety.reasonToRefuse("mailto:a@b.c", Context.MEDIA).orElseThrow());
        assertEquals("enthält ein Steuerzeichen, einen Backslash oder ein unsichtbares Zeichen",
                UrlSafety.reasonToRefuse("java\tscript:alert(1)", Context.LINK).orElseThrow());
        assertEquals("die Adresse hat keinen Host", UrlSafety.reasonToRefuse("http://", Context.LINK).orElseThrow());
        assertEquals("der Host ist ungültig", UrlSafety.reasonToRefuse("https://[::1", Context.LINK).orElseThrow());
        assertEquals("der Host ist ungültig", UrlSafety.reasonToRefuse("https://exa mple.org/", Context.MEDIA).orElseThrow());
        assertEquals("der Port ist ungültig", UrlSafety.reasonToRefuse("https://example.org:99999/", Context.LINK).orElseThrow());
    }

    // ── which fields are URLs ───────────────────────────────────────────────

    @Test
    void theFieldName_decidesWhetherAValueIsAUrl_andOfWhichKind() {
        for (String name : List.of("href", "HREF", "ctaHref", "link", "url", "buttonLink", "canonicalUrl", "ogUrl", "websiteUrl", "redirectUri")) {
            assertEquals(Context.LINK, UrlSafety.contextOfField(name), name);
        }
        for (String name : List.of("src", "image", "heroImage", "ogImage", "bg", "poster", "thumbnail", "logo", "logoUrl", "faviconUrl", "imageUrl")) {
            assertEquals(Context.MEDIA, UrlSafety.contextOfField(name), name);
        }
        for (String name : List.of("icon", "label", "title", "text", "description", "message", "author", "email", "phone", "alt", "id", "template", "draft",
                "linkColor", "logoText", "logoSize")) {
            assertNull(UrlSafety.contextOfField(name), name);
        }
    }

    @Test
    void aGenericUrlField_isMediaWhenItBelongsToALogoOrAnImage_otherwiseALink() {
        assertEquals(Context.MEDIA, UrlSafety.contextOfField(List.of("logo"), "url"));
        assertEquals(Context.MEDIA, UrlSafety.contextOfField(List.of("header", "logo"), "url"));
        assertEquals(Context.MEDIA, UrlSafety.contextOfField(List.of("logo", "dark"), "url"), "a variant of the logo");
        assertEquals(Context.MEDIA, UrlSafety.contextOfField(List.of("hero", "image"), "uri"));
        assertEquals(Context.MEDIA, UrlSafety.contextOfField(List.of("gallery", "0"), "url"), "an index is skipped");
        assertEquals(Context.MEDIA, UrlSafety.contextOfField(List.of("heroImage"), "url"));
        assertEquals(Context.LINK, UrlSafety.contextOfField(List.of("buttons", "primary"), "url"));
        assertEquals(Context.LINK, UrlSafety.contextOfField(List.of("site"), "url"));
        assertEquals(Context.LINK, UrlSafety.contextOfField(List.of(), "url"));
        assertEquals(Context.LINK, UrlSafety.contextOfField(List.of("image", "link"), "url"), "the nearer name decides: a link of an image is a link");
        assertEquals(Context.LINK, UrlSafety.contextOfField(List.of("logo"), "href"), "a field that names its own kind is not changed by its parent");
        assertEquals(Context.MEDIA, UrlSafety.contextOfField(List.of("buttons"), "src"));
        assertNull(UrlSafety.contextOfField(List.of("logo"), "alt"));
    }

    // ── settings, drafts, translations ──────────────────────────────────────

    @Test
    void aJsonSetting_isWalkedAndTheViolationNamesTheJsonPointer() {
        List<Violation> v = UrlSafety.inSetting("content.hero.buttons",
                "{\"primary\":{\"label\":\"A\",\"href\":\"javascript:alert(1)\"},\"secondary\":{\"label\":\"B\",\"href\":\"#portfolio\"}}");
        assertEquals(1, v.size());
        assertEquals("/primary/href", v.get(0).pointer());
        assertEquals(Context.LINK, v.get(0).context());
        assertEquals("javascript:alert(1)", v.get(0).value());
    }

    @Test
    void anArrayOfLinks_namesTheIndex() {
        List<Violation> v = UrlSafety.inSetting("content.contact.socials",
                "[{\"icon\":\"fab fa-x\",\"href\":\"https://example.org/ok\"},{\"icon\":\"fab fa-y\",\"href\":\"  JaVa\\tScRiPt:x\"}]");
        assertEquals(1, v.size());
        assertEquals("/1/href", v.get(0).pointer());
    }

    @Test
    void nestedImagesAndButtons_ofACustomSection_areFound() {
        List<Violation> v = UrlSafety.inSetting("content.page.customSections",
                "[{\"id\":\"x\",\"template\":\"cards\",\"cards\":[{\"title\":\"c\",\"image\":\"data:text/html,x\"}],"
                        + "\"button\":{\"label\":\"b\",\"href\":\"vbscript:x\"}}]");
        assertEquals(List.of("/0/cards/0/image", "/0/button/href"), v.stream().map(Violation::pointer).toList());
        assertEquals(List.of(Context.MEDIA, Context.LINK), v.stream().map(Violation::context).toList());
    }

    @Test
    void anImageObject_isWalkedToItsSrc() {
        List<Violation> v = UrlSafety.inSetting("content.about.image", "{\"src\":\"data:text/html,x\",\"alt\":\"Team\"}");
        assertEquals(1, v.size());
        assertEquals("/src", v.get(0).pointer());
        assertEquals(Context.MEDIA, v.get(0).context());
    }

    @Test
    void aNestedMediaField_isCheckedAsMedia_whatEverItIsCalledInside() {
        // a logo.url that is a mailto: link is no image: mailto is a link scheme, so it is refused as media
        List<Violation> logo = UrlSafety.inSetting("content.header", "{\"logo\":{\"url\":\"mailto:a@b.c\",\"alt\":\"Logo\"}}");
        assertEquals(List.of("/logo/url"), logo.stream().map(Violation::pointer).toList());
        assertEquals(Context.MEDIA, logo.get(0).context());

        List<Violation> variants = UrlSafety.inSetting("content.header",
                "{\"logo\":{\"light\":{\"url\":\"tel:123\"},\"dark\":{\"url\":\"https://example.org/dark.png\"}}}");
        assertEquals(List.of("/logo/light/url"), variants.stream().map(Violation::pointer).toList());

        // the setting key can name the logo as well
        assertEquals(1, UrlSafety.inSetting("content.header.logo", "{\"url\":\"mailto:a@b.c\"}").size());
        assertEquals(Context.MEDIA, UrlSafety.inSetting("branding.logo.url", "tel:123").get(0).context());

        List<Violation> gallery = UrlSafety.inSetting("content.x", "{\"gallery\":[{\"url\":\"data:text/html,x\"},{\"url\":\"/ok.png\"}]}");
        assertEquals(List.of("/gallery/0/url"), gallery.stream().map(Violation::pointer).toList());
        assertEquals(Context.MEDIA, gallery.get(0).context());
    }

    @Test
    void aGenericUrlField_thatIsALink_staysALink() {
        assertTrue(UrlSafety.inSetting("content.hero.buttons", "{\"primary\":{\"url\":\"mailto:a@b.c\"}}").isEmpty());
        assertTrue(UrlSafety.inSetting("content.x", "{\"image\":{\"src\":\"/a.png\",\"link\":{\"url\":\"tel:123\"}}}").isEmpty());
        assertTrue(UrlSafety.inSetting("site.url", "mailto:a@b.c").isEmpty(), "site.url is a link field: only the scheme list decides");
        assertEquals(1, UrlSafety.inSetting("content.hero.buttons", "{\"primary\":{\"url\":\"javascript:x\"}}").size());
    }

    @Test
    void aPointer_escapesSlashAndTilde() {
        List<Violation> v = UrlSafety.inSetting("content.x", "{\"a/b~c\":{\"href\":\"javascript:x\"}}");
        assertEquals("/a~1b~0c/href", v.get(0).pointer());
    }

    @Test
    void aPlainUrlSetting_isCheckedByTheLastSegmentOfItsKey() {
        for (String key : List.of("branding.logoUrl", "branding.faviconUrl", "seo.ogImage")) {
            List<Violation> v = UrlSafety.inSetting(key, "javascript:alert(1)");
            assertEquals(1, v.size(), key);
            assertEquals("", v.get(0).pointer(), key);
            assertEquals(Context.MEDIA, v.get(0).context(), key);
            assertTrue(UrlSafety.inSetting(key, "/api/public/assets/logo.png").isEmpty(), key);
            assertTrue(UrlSafety.inSetting(key, "").isEmpty(), key);
        }
        assertTrue(UrlSafety.inSetting("branding.logoUrl", null).isEmpty());
    }

    @Test
    void theAddressesOfTheSite_areLinkFieldsThatAreCheckedToo() {
        for (String key : List.of("site.url", "seo.canonicalUrl")) {
            List<Violation> v = UrlSafety.inSetting(key, "javascript:alert(1)");
            assertEquals(1, v.size(), key);
            assertEquals(Context.LINK, v.get(0).context(), key);
            assertTrue(UrlSafety.inSetting(key, "https://example.org/").isEmpty(), key);
            assertTrue(UrlSafety.inSetting(key, "http://localhost").isEmpty(), "the value of the seed: " + key);
            assertTrue(UrlSafety.inSetting(key, "").isEmpty(), key);
            assertEquals(1, UrlSafety.inSetting(key, "https://[::1").size(), "a malformed host: " + key);
        }
        assertEquals(1, UrlSafety.inSetting("content.page", "{\"seo\":{\"canonicalUrl\":\"javascript:x\"}}").size());
        assertEquals(1, UrlSafety.inSetting("content.page", "{\"seo\":{\"ogUrl\":\"data:text/html,x\"}}").size());
    }

    @Test
    void aDraft_isReadAsTheSettingItIsADraftOf() {
        assertEquals(1, UrlSafety.inSetting("content.hero.buttons.draft", "{\"primary\":{\"href\":\"javascript:x\"}}").size());
        assertEquals(1, UrlSafety.inSetting("branding.logoUrl.draft", "javascript:x").size());
        assertEquals(1, UrlSafety.inSetting("content.header.logo.draft", "{\"url\":\"mailto:a@b.c\"}").size());
    }

    @Test
    void aTranslationLeaf_isCheckedByItsKey_withOrWithoutThePrefix() {
        assertEquals(1, UrlSafety.inTranslation("content.hero.buttons.primary.href", "javascript:x").size());
        assertEquals(1, UrlSafety.inTranslation("hero.buttons.primary.href", "data:text/html,x").size());
        assertEquals(1, UrlSafety.inTranslation("content.blog.posts.2.image", "javascript:x").size());
        assertEquals(1, UrlSafety.inTranslation("seo.canonicalUrl", "javascript:x").size());
        assertTrue(UrlSafety.inTranslation("content.hero.buttons.primary.href", "https://example.org/en").isEmpty());
        assertTrue(UrlSafety.inTranslation("content.hero.buttons.primary.href", "#contact").isEmpty());
        // the parts of the key before the last one tell a logo from a link
        assertEquals(Context.MEDIA, UrlSafety.inTranslation("content.header.logo.url", "mailto:a@b.c").get(0).context());
        assertTrue(UrlSafety.inTranslation("content.hero.buttons.primary.url", "mailto:a@b.c").isEmpty());
    }

    @Test
    void aTranslationThatIsAWholeJsonValue_isWalked() {
        List<Violation> v = UrlSafety.inTranslation("content.hero.buttons", "{\"primary\":{\"label\":\"Contact\",\"href\":\"javascript:x\"}}");
        assertEquals("/primary/href", v.get(0).pointer());
    }

    @Test
    void freeText_isNotAUrl_whateverItSaysAndWhateverTheKey() {
        assertTrue(UrlSafety.inSetting("content.hero.subtitle", "Hinweis: javascript:alert(1)").isEmpty());
        assertTrue(UrlSafety.inTranslation("content.hero.title", "javascript:alert(1)").isEmpty());
        assertTrue(UrlSafety.inSetting("content.about.paragraphs", "[\"javascript:alert(1)\"]").isEmpty());
        assertTrue(UrlSafety.inSetting("content.hero.buttons", "{\"primary\":{\"label\":\"javascript:alert(1)\"}}").isEmpty());
        assertTrue(UrlSafety.inSetting("branding.linkColor", "javascript:alert(1)").isEmpty(), "a colour, not a link");
        assertTrue(UrlSafety.inSetting("branding.logoText", "javascript:alert(1)").isEmpty(), "the text of a logo, not its image");
    }

    @Test
    void aValueThatIsNoJson_isNotWalked_andNothingRendersItAsAStructure() {
        assertTrue(UrlSafety.inSetting("content.hero.buttons", "{\"primary\":{\"href\":\"javascript:x\"").isEmpty());
    }

    @Test
    void theValuesInTheSeed_areAllowed() {
        assertTrue(UrlSafety.inSetting("content.header.navLinks",
                "[{\"label\":\"Home\",\"href\":\"#hero\"},{\"label\":\"Kontakt\",\"href\":\"#contact\"}]").isEmpty());
        assertTrue(UrlSafety.inSetting("content.contact.socials", "[{\"icon\":\"fab fa-facebook-f\",\"href\":\"#\"}]").isEmpty());
        assertTrue(UrlSafety.inSetting("content.portfolio.slides",
                "[{\"bg\":\"https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80\",\"title\":\"x\"}]").isEmpty());
        assertTrue(UrlSafety.inSetting("content.about.image",
                "{\"src\":\"https://images.unsplash.com/photo-1522071820081-009f0129c71c?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80\",\"alt\":\"Team bei der Arbeit\"}").isEmpty());
    }

    // ── every URL field the site uses ───────────────────────────────────────

    @Test
    void everyUrlFieldTheSiteUses_isChecked_asTheKindOfUrlItHolds() {
        // The settings (SettingsContext, ThemeContext, the admin SEO preview) ...
        Map<String, Context> settings = Map.of(
                "site.url", Context.LINK,
                "seo.canonicalUrl", Context.LINK,
                "seo.ogImage", Context.MEDIA,
                "branding.logoUrl", Context.MEDIA,
                "branding.faviconUrl", Context.MEDIA);
        settings.forEach((key, context) -> {
            List<Violation> v = UrlSafety.inSetting(key, "javascript:alert(1)");
            assertEquals(1, v.size(), key);
            assertEquals(context, v.get(0).context(), key);
        });
        // ... and the leaves of the JSON content: navigation, footer, socials, buttons, images, slides, cards, posts
        Map<String, Context> leaves = Map.of(
                "href", Context.LINK,
                "src", Context.MEDIA,
                "bg", Context.MEDIA,
                "image", Context.MEDIA);
        leaves.forEach((name, context) -> {
            List<Violation> v = UrlSafety.inSetting("content.x", "[{\"" + name + "\":\"javascript:alert(1)\"}]");
            assertEquals(List.of("/0/" + name), v.stream().map(Violation::pointer).toList(), name);
            assertEquals(context, v.get(0).context(), name);
        });
    }

    /** The names of the properties of the page sections' content, at every depth (the section schema of the Pages API). */
    private static Set<String> propertyNamesOfTheSectionSchema() throws IOException {
        try (var schema = UrlSafetyTest.class.getResourceAsStream("/sections/section-schema.json")) {
            Set<String> names = new TreeSet<>();
            collectPropertyNames(JsonMapper.builder().build().readTree(schema), names);
            return names;
        }
    }

    private static void collectPropertyNames(JsonNode node, Set<String> names) {
        if (node.isObject()) {
            for (Map.Entry<String, JsonNode> field : node.properties()) {
                if (field.getKey().equals("properties") && field.getValue().isObject()) {
                    field.getValue().properties().forEach(property -> names.add(property.getKey()));
                }
                collectPropertyNames(field.getValue(), names);
            }
        } else if (node.isArray()) {
            node.forEach(child -> collectPropertyNames(child, names));
        }
    }

    /** A property of the section schema that is named like a URL but holds none. */
    private static final Set<String> NOT_A_URL = Set.of(
            "icon" /* a Font Awesome class */,
            "imagePosition" /* "left" or "right": the side of a picture */,
            "images" /* array of {src, alt} objects; the nested src fields are checked via MEDIA_FIELD */);

    private static final Pattern NAMED_LIKE_A_URL = Pattern.compile(
            "href|link|url|uri|src|image|img|bg|poster|thumb|avatar|logo|favicon|icon|background|video|media|cover|photo|picture|banner",
            Pattern.CASE_INSENSITIVE);

    @Test
    void everyPropertyOfTheSectionSchema_thatCouldHoldAUrl_isCheckedOrListedAsNone() throws IOException {
        Set<String> names = propertyNamesOfTheSectionSchema();
        assertTrue(names.containsAll(Set.of("href", "src", "image", "bg")), "the schema is read: " + names);

        List<String> unchecked = names.stream()
                .filter(name -> NAMED_LIKE_A_URL.matcher(name).find())
                .filter(name -> UrlSafety.contextOfField(name) == null && !NOT_A_URL.contains(name))
                .toList();
        assertEquals(List.of(), unchecked,
                "a section property that may hold a URL is not checked: add it to UrlSafety, or to NOT_A_URL when it holds none");
        NOT_A_URL.forEach(name -> assertNull(UrlSafety.contextOfField(name), name + " is listed as none, so it is not checked"));
    }

    // ── documents: the sections, the SEO fields and the translation snapshot of a page ─────────

    private static JsonNode json(String text) {
        return JsonMapper.builder().build().readTree(text);
    }

    private static List<String> pointers(List<Violation> violations) {
        return violations.stream().map(Violation::pointer).toList();
    }

    @Test
    void aDocument_isWalkedLikeASetting_andTheViolationNamesTheJsonPointerIntoIt() {
        List<Violation> v = UrlSafety.inDocument(json("[{\"id\":\"hero\",\"content\":{\"buttons\":{\"primary\":{\"href\":\"javascript:x\"}},"
                + "\"image\":{\"src\":\"data:text/html,x\"},\"title\":\"javascript:not a url field\"}}]"));

        assertEquals(List.of("/0/content/buttons/primary/href", "/0/content/image/src"), pointers(v));
        assertEquals(List.of(Context.LINK, Context.MEDIA), v.stream().map(Violation::context).toList());
    }

    @Test
    void noDocument_andAnEmptyOne_holdNoViolation() {
        assertEquals(List.of(), UrlSafety.inDocument(null));
        assertEquals(List.of(), UrlSafety.inDocument(json("{}")));
        assertEquals(List.of(), UrlSafety.inDocument(json("[]")));
    }

    @Test
    void aKeyWithDots_isAPath_itsLastPartNamesTheField_andTheOthersOwnIt() {
        // the key of a translation row names the field, and mailto: tells a link from an image
        assertEquals(List.of("/en/section.hero.bg"), pointers(UrlSafety.inDocument(json("{\"en\":{\"section.hero.bg\":\"javascript:x\"}}"))));
        assertEquals(List.of(), pointers(UrlSafety.inDocument(json("{\"en\":{\"section.hero.buttons.primary.url\":\"mailto:a@b.c\"}}"))));
        assertEquals(List.of("/en/section.hero.logo.url"), pointers(UrlSafety.inDocument(json("{\"en\":{\"section.hero.logo.url\":\"mailto:a@b.c\"}}"))));
        // no field, or a key that only looks like a path
        assertEquals(List.of(), pointers(UrlSafety.inDocument(json("{\"en\":{\"section.hero.title\":\"javascript:x\",\"a.\":\"javascript:x\","
                + "\"\":\"javascript:x\",\".\":\"javascript:x\"}}"))));
    }

    @Test
    void aPointer_isPrintableAndShort_aKeyComesFromStoredContent() {
        List<Violation> controls = UrlSafety.inDocument(json("{\"a" + BS + "nb" + BS + "u200bc\":{\"href\":\"javascript:x\"}}"));
        List<Violation> long_ = UrlSafety.inDocument(json("{\"" + "k".repeat(200) + "\":{\"href\":\"javascript:x\"}}"));

        assertEquals("/a" + BS + "u000ab" + BS + "u200bc/href", controls.get(0).pointer(), "no real line break in a log line");
        assertEquals("/" + "k".repeat(80) + "…/href", long_.get(0).pointer());
    }

    // ── messages and excerpts ───────────────────────────────────────────────

    @Test
    void theFirstError_names_theKey_theJsonPointer_andTheReason() {
        List<Violation> v = UrlSafety.inSetting("content.hero.buttons", "{\"primary\":{\"href\":\"javascript:x\"}}");
        assertEquals("Ungültige URL in 'content.hero.buttons' bei /primary/href: das Schema 'javascript:' ist hier nicht erlaubt "
                + "(erlaubt: http, https, mailto, tel oder ein relativer Link)", UrlSafety.firstError("content.hero.buttons", v));
        assertEquals("Ungültige URL in 'branding.logoUrl': das Schema 'javascript:' ist hier nicht erlaubt "
                        + "(erlaubt: http, https oder ein relativer Link)",
                UrlSafety.firstError("branding.logoUrl", UrlSafety.inSetting("branding.logoUrl", "javascript:x")));
        assertNull(UrlSafety.firstError("x", List.of()));
    }

    @Test
    void theExcerpt_isPrintable_andShort() {
        String value = "java\nscript:alert(1)" + new String(Character.toChars(0x200b)) + "a".repeat(200);
        Violation v = UrlSafety.inSetting("branding.logoUrl", value).get(0);
        assertFalse(v.value().contains("\n"), "no real line break in a log line");
        assertTrue(v.value().startsWith("java" + "\\" + "u000ascript:alert(1)" + "\\" + "u200b"), v.value());
        assertTrue(v.value().endsWith("…"));
        assertTrue(v.value().length() < 140);
    }
}
