package de.creativespace.backend.pages;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.Arrays;
import java.util.Comparator;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertTrue;

/** JSON helpers for the page tests, on Jackson 3: the node type the service and the entities use. */
final class PageTestJson {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    /** Numbers compare by value (jsonb stores 1e2 as 100, the same JSON number); everything else by equals. */
    private static final Comparator<JsonNode> BY_VALUE = (a, b) -> {
        if (a.isNumber() && b.isNumber()) {
            return a.decimalValue().compareTo(b.decimalValue());
        }
        return a.equals(b) ? 0 : 1;
    };

    private PageTestJson() {}

    static JsonNode json(String text) {
        return MAPPER.readTree(text);
    }

    /**
     * A section that satisfies the section schema (#34), for the tests that need some content and do not care which: a
     * custom text section whose id and anchor are {@code id}. Every page write is checked against the schema, so a test
     * that saves {@code [{"id":"a"}]} or {@code ["draft"]} is refused.
     */
    static String section(String id) {
        return section(id, "{}");
    }

    /** The same, with {@code content} (JSON text) as the section's content: the content types of the schema are open. */
    static String section(String id, String content) {
        return "{\"id\":\"" + id + "\",\"type\":\"custom\",\"variant\":\"text\",\"visible\":true,\"anchor\":\"" + id + "\",\"content\":" + content + "}";
    }

    /** The content of a page: a valid section per id, in that order. */
    static JsonNode sections(String... ids) {
        return json("[" + Arrays.stream(ids).map(PageTestJson::section).collect(Collectors.joining(",")) + "]");
    }

    /**
     * Semantic JSON equality, as opposed to comparing the text: jsonb does not keep whitespace, the order
     * of object keys or the spelling of numbers, so a revision is equal to what was saved, not identical.
     * The order of array elements does matter.
     */
    static void assertJsonEquals(JsonNode expected, JsonNode actual) {
        assertTrue(expected.equals(BY_VALUE, actual), "expected JSON " + expected + " but was " + actual);
    }
}
