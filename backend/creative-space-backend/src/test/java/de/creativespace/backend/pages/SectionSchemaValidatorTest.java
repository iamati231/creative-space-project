package de.creativespace.backend.pages;

import de.creativespace.backend.pages.PageService.PageValidationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;

import java.util.Collections;
import java.util.List;
import java.util.Locale;

import static de.creativespace.backend.pages.PageTestJson.json;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The validator against the packaged schema, which is generated from frontend/src/sections/schema.ts. What the rules
 * are is decided there; these tests pin what the backend does with them: select the alternative, point at the
 * violation, accept and keep unknown content fields, refuse everything else. Messages of the schema library are not
 * compared in full (they change with its version and locale), only where they point and what they name.
 */
class SectionSchemaValidatorTest {

    private final SectionSchemaValidator validator = SectionSchemaValidator.shared();

    private static JsonNode section(String type, String variant, String content) {
        return section("s", type, variant, content);
    }

    private static JsonNode section(String id, String type, String variant, String content) {
        return json("{\"id\":\"" + id + "\",\"type\":\"" + type + "\",\"variant\":\"" + variant + "\",\"visible\":true,\"anchor\":\"" + id + "\",\"content\":" + content + "}");
    }

    private List<String> violations(String sections) {
        return validator.violations(json(sections), 100);
    }

    // ── What passes ───────────────────────────────────────────────────────────

    @ParameterizedTest
    @CsvSource({"hero,default", "hero,split", "hero,editorial", "hero,bento", "about,default", "services,default", "portfolio,default",
            "blog,default", "contact,default", "custom,text", "custom,cards", "blog-post,default"})
    void everyTypeAndVariant_isAccepted_withEmptyContent(String type, String variant) {
        JsonNode sections = json("[" + section(type, variant, "{}") + "]");
        assertEquals(List.of(), validator.violations(sections, 10));
        validator.check(sections);
    }

    @Test
    void aSectionOfEveryTypeWithRealisticContent_isAccepted() {
        String sections = "[" + String.join(",",
                "{\"id\":\"hero\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"hero\",\"content\":{\"title\":\"T\",\"subtitle\":\"S\","
                        + "\"buttons\":{\"primary\":{\"label\":\"A\",\"href\":\"#contact\"},\"secondary\":{\"label\":\"B\",\"href\":\"#about\"}}}}",
                "{\"id\":\"about\",\"type\":\"about\",\"variant\":\"default\",\"visible\":false,\"anchor\":\"about\",\"content\":{\"sectionTitle\":\"A\",\"heading\":\"H\","
                        + "\"badge\":\"B\",\"paragraphs\":[\"p1\",\"p2\"],\"stats\":[{\"value\":\"150+\",\"label\":\"Projekte\"}],"
                        + "\"button\":{\"label\":\"x\",\"href\":\"#\"},\"image\":{\"src\":\"/a.png\",\"alt\":\"a\"}}}",
                "{\"id\":\"services\",\"type\":\"services\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"services\",\"content\":{\"sectionTitle\":\"L\","
                        + "\"items\":[{\"icon\":\"fas fa-x\",\"title\":\"T\",\"text\":\"X\",\"delay\":100},{\"title\":\"no delay\"}]}}",
                "{\"id\":\"portfolio\",\"type\":\"portfolio\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"portfolio\",\"content\":{\"sectionTitle\":\"P\","
                        + "\"slides\":[{\"bg\":\"/b.jpg\",\"title\":\"T\",\"subtitle\":\"S\",\"tag\":\"G\"}]}}",
                "{\"id\":\"blog\",\"type\":\"blog\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"blog\",\"content\":{\"sectionTitle\":\"B\",\"readMoreLabel\":\"R\"}}",
                "{\"id\":\"contact\",\"type\":\"contact\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"contact\",\"content\":{\"sectionTitle\":\"C\",\"heading\":\"H\","
                        + "\"subtext\":\"S\",\"info\":{\"address\":\"a\",\"phone\":\"p\",\"email\":\"e\"},\"socials\":[{\"icon\":\"fab fa-x\",\"href\":\"#\",\"label\":\"X\"}],"
                        + "\"form\":{\"namePlaceholder\":\"N\",\"submitLabel\":\"S\"}}}",
                "{\"id\":\"team\",\"type\":\"custom\",\"variant\":\"cards\",\"visible\":true,\"anchor\":\"team\",\"content\":{\"title\":\"T\",\"heading\":\"H\","
                        + "\"cards\":[{\"title\":\"A\",\"text\":\"a\",\"image\":\"/i.png\"}],\"button\":{\"label\":\"b\",\"href\":\"#\"}}}",
                "{\"id\":\"post\",\"type\":\"blog-post\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"blog-post\",\"content\":{\"title\":\"T\",\"excerpt\":\"E\","
                        + "\"content\":\"C\",\"image\":\"/p.jpg\",\"date\":\"01.01.2026\",\"author\":\"A\",\"tags\":[\"Design\",\"Tipps\"]}}") + "]";
        assertEquals(List.of(), violations(sections));
    }

    @Test
    void unknownContentFields_areAccepted_atEveryDepth_andNothingIsChanged() {
        JsonNode sections = json("[{\"id\":\"s\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"s\",\"content\":{"
                + "\"title\":\"T\",\"mystery\":{\"deep\":[1,{\"x\":null}]},\"buttons\":{\"primary\":{\"label\":\"A\",\"rel\":\"nofollow\"},\"tertiary\":{\"label\":\"C\"}}}},"
                + "{\"id\":\"sv\",\"type\":\"services\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"sv\",\"content\":{\"items\":[{\"title\":\"T\",\"price\":null,\"badge\":{\"a\":1}}],\"layout\":\"grid\"}}]");
        JsonNode before = sections.deepCopy();

        validator.check(sections);

        assertEquals(before, sections);
    }

    @Test
    void checkingNeverChangesWhatItIsGiven_evenWhenItRefuses() {
        JsonNode sections = json("[{\"id\":\"s\",\"type\":\"nope\",\"extra\":1}]");
        JsonNode before = sections.deepCopy();

        assertThrows(PageValidationException.class, () -> validator.check(sections));

        assertEquals(before, sections);
    }

    // ── What is refused, and where it points ──────────────────────────────────

    @ParameterizedTest
    @ValueSource(strings = {"1", "\"x\"", "null", "[]", "true"})
    void aSectionThatIsNotAnObject_isRefused(String element) {
        assertEquals(List.of("/1: muss ein JSON-Objekt sein"), violations("[" + section("hero", "default", "{}") + "," + element + "]"));
    }

    @Test
    void anUnknownType_isRefused_withTheAllowedTypes() {
        List<String> violations = violations("[" + section("carousel", "default", "{}") + "]");

        assertEquals(1, violations.size());
        assertEquals("/0/type: unbekannter Typ 'carousel' (erlaubt: hero, about, services, portfolio, blog, contact, custom, blog-post, header, footer, gallery, rich-text, cta, timeline, testimonials, faq)", violations.get(0));
    }

    @Test
    void aHeroPicture_isAccepted_withTheSideOfItOnLeftOrRight() {
        for (String side : List.of("left", "right")) {
            String content = "{\"title\":\"T\",\"image\":{\"src\":\"/uploads/a.jpg\",\"alt\":\"A\"},\"imagePosition\":\"" + side + "\"}";
            assertEquals(List.of(), violations("[" + section("hero", "split", content) + "]"), side);
        }
    }

    @Test
    void aSideThatIsNeitherLeftNorRight_andAPictureThatIsNoObject_areRefused_atTheirPointers() {
        List<String> violations = violations("[" + section("a", "hero", "split", "{\"imagePosition\":\"center\"}") + ","
                + section("b", "hero", "bento", "{\"image\":\"/uploads/a.jpg\"}") + "]");

        assertEquals(2, violations.size(), violations.toString());
        assertTrue(violations.get(0).startsWith("/0/content/imagePosition: "), violations.get(0));
        assertTrue(violations.get(1).startsWith("/1/content/image: "), violations.get(1));
    }

    @Test
    void aMissingOrNonTextType_isRefused() {
        assertTrue(violations("[{\"id\":\"s\",\"variant\":\"default\"}]").get(0).startsWith("/0/type: fehlt"));
        assertTrue(violations("[{\"id\":\"s\",\"type\":7,\"variant\":\"default\"}]").get(0).startsWith("/0/type: unbekannter Typ '7'"));
    }

    @Test
    void aVariantOfAnotherType_isRefused_withTheVariantsOfThisOne() {
        assertEquals(List.of("/0/variant: unbekannte Variante 'text' für den Typ 'hero' (erlaubt: default, split, editorial, bento)"),
                violations("[" + section("hero", "text", "{}") + "]"));
        // The variants of the hero are the hero's: another type that is offered one is refused, with the variants it has.
        assertEquals(List.of("/0/variant: unbekannte Variante 'bento' für den Typ 'about' (erlaubt: default, editorial, statistics)"),
                violations("[" + section("about", "bento", "{}") + "]"));
        assertEquals(List.of("/0/variant: unbekannte Variante 'default' für den Typ 'custom' (erlaubt: text, cards)"),
                violations("[" + section("custom", "default", "{}") + "]"));
        assertTrue(violations("[{\"id\":\"s\",\"type\":\"hero\"}]").get(0).startsWith("/0/variant: fehlt"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"id", "visible", "anchor", "content"})
    void aMissingEnvelopeKey_isRefused_byName(String key) {
        JsonNode section = section("hero", "default", "{}");
        ((tools.jackson.databind.node.ObjectNode) section).remove(key);

        List<String> violations = validator.violations(json("[" + section + "]"), 10);

        assertEquals(1, violations.size(), violations.toString());
        assertTrue(violations.get(0).startsWith("/0"), violations.get(0));
        assertTrue(violations.get(0).contains(key), violations.get(0));
    }

    @Test
    void aTypoInTheEnvelope_isRefused_becauseTheEnvelopeIsClosed() {
        List<String> violations = violations("[{\"id\":\"s\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"s\",\"content\":{},\"visble\":false}]");

        assertEquals(1, violations.size(), violations.toString());
        assertTrue(violations.get(0).startsWith("/0"), violations.get(0));
        assertTrue(violations.get(0).contains("visble"), violations.get(0));
    }

    @Test
    void aWrongKindInTheContent_isRefused_atItsPointer_andOnlyThere() {
        List<String> violations = violations("[" + section("a", "hero", "default", "{}") + "," + section("b", "about", "default", "{}") + ","
                + section("c", "services", "default", "{\"items\":[{\"title\":\"ok\"},{\"title\":\"A\",\"delay\":\"fast\"}]}") + "]");

        // One violation, not the errors of the seven other types a plain anyOf would add.
        assertEquals(1, violations.size(), violations.toString());
        assertTrue(violations.get(0).startsWith("/2/content/items/1/delay: "), violations.get(0));
    }

    @Test
    void severalWrongKinds_areAllReported_inDocumentOrder() {
        List<String> violations = violations("[" + section("a", "hero", "default", "{\"title\":5}") + ","
                + section("b", "about", "default", "{\"paragraphs\":\"not a list\"}") + ","
                + section("c", "contact", "default", "[]") + "]");

        assertEquals(3, violations.size(), violations.toString());
        assertTrue(violations.get(0).startsWith("/0/content/title: "), violations.get(0));
        assertTrue(violations.get(1).startsWith("/1/content/paragraphs: "), violations.get(1));
        assertTrue(violations.get(2).startsWith("/2/content: "), violations.get(2));
    }

    @Test
    void anEmptyOrTooLongAnchorAndAnEmptyId_areRefused() {
        String tooLong = "a".repeat(101);
        assertEquals(1, violations("[{\"id\":\"s\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"\",\"content\":{}}]").size());
        assertEquals(1, violations("[{\"id\":\"s\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"" + tooLong + "\",\"content\":{}}]").size());
        assertEquals(1, violations("[{\"id\":\"\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"s\",\"content\":{}}]").size());
        assertEquals(List.of(), violations("[{\"id\":\"s\",\"type\":\"hero\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"" + "a".repeat(100) + "\",\"content\":{}}]"));
    }

    @Test
    void aDuplicateId_isRefused_atTheSecondOccurrence() {
        List<String> violations = violations("[" + section("hero", "default", "{}") + ","
                + "{\"id\":\"other\",\"type\":\"blog\",\"variant\":\"default\",\"visible\":true,\"anchor\":\"b\",\"content\":{}},"
                + section("about", "default", "{}") + "]");

        assertEquals(List.of("/2/id: 's' kommt schon in /0 vor"), violations);
    }

    @Test
    void aDuplicateIdOfASectionThatFailsOtherwise_isStillReported() {
        List<String> violations = violations("[" + section("hero", "default", "{}") + "," + section("hero", "nope", "{}") + "]");

        assertEquals(2, violations.size(), violations.toString());
        assertTrue(violations.get(0).startsWith("/1/variant: "));
        assertEquals("/1/id: 's' kommt schon in /0 vor", violations.get(1));
    }

    // ── The message ───────────────────────────────────────────────────────────

    @Test
    void aMessageNamesAtMostTenViolations_andSaysThereAreMore() {
        StringBuilder many = new StringBuilder("[");
        for (int i = 0; i < 15; i++) {
            many.append(i == 0 ? "" : ",").append("{\"id\":\"s").append(i).append("\",\"type\":\"nope\"}");
        }
        PageValidationException e = assertThrows(PageValidationException.class, () -> validator.check(json(many + "]")));

        assertTrue(e.getMessage().startsWith("'content' verletzt das Schema der Abschnitte: /0/type: "), e.getMessage());
        assertTrue(e.getMessage().contains("/9/type: "), e.getMessage());
        assertTrue(!e.getMessage().contains("/10/type: "), e.getMessage());
        assertTrue(e.getMessage().endsWith("; …."), e.getMessage());
    }

    @Test
    void theLimitOfViolations_isHonoured() {
        StringBuilder many = new StringBuilder("[");
        for (int i = 0; i < 6; i++) {
            many.append(i == 0 ? "" : ",").append("1");
        }
        assertEquals(3, validator.violations(json(many + "]"), 3).size());
        assertEquals(6, validator.violations(json(many + "]"), 100).size());
    }

    @Test
    void oneSectionWithManyViolations_isCutAtTheLimitToo() {
        String items = String.join(",", Collections.nCopies(6, "{\"delay\":\"x\"}"));
        String sections = "[" + section("services", "default", "{\"items\":[" + items + "]}") + "]";

        assertEquals(3, validator.violations(json(sections), 3).size());
        assertEquals(6, validator.violations(json(sections), 100).size());
    }

    @Test
    void aValueFromTheRequest_isCutAndCleanedWhenTheMessageNamesIt() {
        String hostile = "x\n\u0007".repeat(100);
        List<String> violations = violations("[{\"id\":\"s\",\"type\":\"" + hostile.replace("\n", "\\n").replace("\u0007", "\\u0007") + "\",\"variant\":\"default\"}]");

        assertEquals(1, violations.size());
        assertTrue(!violations.get(0).contains("\n") && !violations.get(0).contains("\u0007"), violations.get(0));
        assertTrue(violations.get(0).length() < 350, violations.get(0));
    }

    @Test
    void theMessagesDoNotDependOnTheDefaultLocaleOfTheJvm() {
        String body = "[" + section("services", "default", "{\"items\":[{\"delay\":\"fast\"}]}") + "]";
        Locale before = Locale.getDefault();
        try {
            Locale.setDefault(Locale.FRANCE);
            List<String> underFrench = new SectionSchemaValidator(SectionSchemaValidator.RESOURCE).violations(json(body), 10);
            Locale.setDefault(Locale.US);
            List<String> underEnglish = new SectionSchemaValidator(SectionSchemaValidator.RESOURCE).violations(json(body), 10);

            assertEquals(1, underFrench.size(), underFrench.toString());
            assertEquals(underFrench, underEnglish);
        } finally {
            Locale.setDefault(before);
        }
    }

    // ── The schema itself has to be usable ────────────────────────────────────

    @Test
    void aMissingSchema_stopsTheStart() {
        IllegalStateException e = assertThrows(IllegalStateException.class, () -> new SectionSchemaValidator("sections/does-not-exist.json"));

        assertTrue(e.getMessage().contains("sections/does-not-exist.json"), e.getMessage());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{}",                                                    // no anyOf
            "{\"anyOf\":[]}",                                        // no alternative
            "{\"anyOf\":[{\"properties\":{}}]}",                     // an alternative without type and variant
            "{\"anyOf\":[{\"properties\":{\"type\":{\"const\":\"a\"}}}]}",    // without a variant
            "{\"anyOf\":[{\"properties\":{\"type\":{\"type\":\"string\"},\"variant\":{\"const\":\"x\"}}}]}"   // type is not a const
    })
    void aSchemaOfTheWrongShape_stopsTheStart(String schema) {
        assertThrows(IllegalStateException.class, () -> new SectionSchemaValidator(json(schema), "test"));
    }

    @Test
    void theTypesOfThePackagedSchema_areTheSixteenTheServiceKnows() {
        List<String> violations = validator.violations(json("[{\"id\":\"s\",\"type\":\"x\"}]"), 10);

        assertEquals("/0/type: unbekannter Typ 'x' (erlaubt: hero, about, services, portfolio, blog, contact, custom, blog-post, header, footer, gallery, rich-text, cta, timeline, testimonials, faq)", violations.get(0));
        assertSame(SectionSchemaValidator.shared(), SectionSchemaValidator.shared());
    }
}
