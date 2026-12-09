package de.creativespace.backend.pages;

import de.creativespace.backend.pages.PageService.PageValidationException;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.cfg.EnumFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads the bodies of the page API that carry documents. The documents are parsed here, once, into
 * trees that are then validated, stored as jsonb and returned as they are. The parse is strict where the
 * default one would quietly lose data: a duplicate object key is an error (Jackson keeps the last one,
 * and so does jsonb), and so is anything after the closing brace.
 *
 * <p>The body is taken as raw bytes instead of a typed {@code @RequestBody} so that this is the one
 * parse; Spring's own converter would already have collapsed duplicate keys by the time we see them.
 *
 * <p>A parse error is reported with a fixed message: the parser's own wording names library features,
 * our classes and byte offsets, none of which belongs in a response.
 */
final class PageJson {

    private static final JsonMapper STRICT = JsonMapper.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            // A number would otherwise select an enum constant by its position: "type": 1 is BLOG_POST.
            .enable(EnumFeature.FAIL_ON_NUMBERS_FOR_ENUMS)
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();

    private PageJson() {}

    static <T> T read(byte[] body, Class<T> type) {
        T value = null;
        if (body != null && body.length > 0) {
            try {
                value = STRICT.readValue(body, type);
            } catch (JacksonException e) {
                throw invalid();
            }
        }
        if (value == null) {
            throw new PageValidationException("Request-Body fehlt.");
        }
        return value;
    }

    /** The body as a tree, parsed as strictly as {@link #read}: for a document that is checked field by field afterwards. */
    static JsonNode readTree(byte[] body) {
        JsonNode value = null;
        if (body != null && body.length > 0) {
            try {
                value = STRICT.readTree(body);
            } catch (JacksonException e) {
                throw invalid();
            }
        }
        if (value == null || value.isMissingNode()) {
            throw new PageValidationException("Request-Body fehlt.");
        }
        return value;
    }

    private static PageValidationException invalid() {
        return new PageValidationException("Der Request-Body ist kein gültiges JSON-Dokument "
                + "(Syntaxfehler, doppelter Objektschlüssel, Inhalt nach dem Dokument oder falsche Struktur).");
    }
}
