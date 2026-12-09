package de.creativespace.backend.pages;

import com.networknt.schema.Error;
import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SchemaRegistryConfig;
import com.networknt.schema.SpecificationVersion;
import de.creativespace.backend.pages.PageService.PageValidationException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Checks the sections of a page against the schema generated from {@code frontend/src/sections/schema.ts} (#34, the
 * only definition of what a section is). The generated file is committed in this module because each image is built
 * from its own directory; the frontend CI fails when the two differ.
 * <p>
 * It only accepts or refuses: it never changes, completes or drops anything. The caller validates the {@link JsonNode}
 * it received and stores that same node, so what is stored is what was sent, unknown fields included (the content
 * types of the schema are open, only the envelope is closed).
 * <p>
 * The schema is an {@code anyOf} with one alternative per type. A section handed to all of them would answer a wrong
 * content kind with the errors of every other type, so the alternative is selected by {@code type} and {@code variant}
 * first, and an unknown pair is refused with the allowed values. {@code id} has to be unique within a page, which a
 * schema cannot say.
 */
final class SectionSchemaValidator {

    static final String RESOURCE = "sections/section-schema.json";
    /** At most this many violations go into one message: each is a JSON pointer into the document and the reason. */
    static final int MAX_VIOLATIONS = 10;
    /** A value that comes from the request is cut when a message names it. */
    private static final int MAX_ECHO = 60;

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private record Alternative(Set<String> variants, Schema schema) {}

    private final Map<String, List<Alternative>> byType = new LinkedHashMap<>();

    private static final class Holder {
        static final SectionSchemaValidator INSTANCE = new SectionSchemaValidator(RESOURCE);
    }

    /** The validator of the packaged schema. {@link PageService} loads it at class initialisation, so a missing or broken schema stops the start. */
    static SectionSchemaValidator shared() {
        return Holder.INSTANCE;
    }

    /** @throws IllegalStateException if the resource is missing or is not a schema of the expected shape */
    SectionSchemaValidator(String resource) {
        this(load(resource), resource);
    }

    /** {@code resource} only names the schema in the messages. */
    SectionSchemaValidator(JsonNode root, String resource) {
        JsonNode alternatives = root.get("anyOf");
        if (alternatives == null || !alternatives.isArray() || alternatives.isEmpty()) {
            throw new IllegalStateException(resource + ": 'anyOf' mit einer Alternative je Abschnittstyp erwartet.");
        }
        // The messages of the library follow the default locale of the JVM unless told otherwise: fixed to the language of the
        // service's own messages, so an answer reads the same on a developer machine and in the container.
        SchemaRegistry registry = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_7,
                builder -> builder.schemaRegistryConfig(SchemaRegistryConfig.builder().locale(Locale.GERMAN).build()));
        for (JsonNode alternative : alternatives.values()) {
            JsonNode properties = alternative.path("properties");
            JsonNode type = properties.path("type").path("const");
            Set<String> variants = variantsOf(properties.path("variant"));
            if (!type.isString() || variants.isEmpty()) {
                throw new IllegalStateException(resource + ": jede Alternative braucht 'type' und 'variant' als const oder enum.");
            }
            // Each alternative stands alone: it gets the dialect and the shared definitions of the root.
            ObjectNode standalone = (ObjectNode) alternative.deepCopy();
            if (root.has("$schema")) {
                standalone.set("$schema", root.get("$schema"));
            }
            if (root.has("definitions")) {
                standalone.set("definitions", root.get("definitions"));
            }
            Schema schema = registry.getSchema(standalone);
            schema.initializeValidators();
            byType.computeIfAbsent(type.stringValue(), t -> new ArrayList<>()).add(new Alternative(variants, schema));
        }
    }

    private static JsonNode load(String resource) {
        try (InputStream in = SectionSchemaValidator.class.getClassLoader().getResourceAsStream(resource)) {
            if (in == null) {
                throw new IllegalStateException("Das Schema der Abschnitte fehlt: " + resource);
            }
            return MAPPER.readTree(in);
        } catch (IOException e) {
            throw new UncheckedIOException("Das Schema der Abschnitte ist nicht lesbar: " + resource, e);
        }
    }

    private static Set<String> variantsOf(JsonNode variant) {
        Set<String> variants = new LinkedHashSet<>();
        if (variant.path("const").isString()) {
            variants.add(variant.get("const").stringValue());
        }
        variant.path("enum").values().forEach(value -> {
            if (value.isString()) {
                variants.add(value.stringValue());
            }
        });
        return variants;
    }

    /** @throws PageValidationException with at most {@link #MAX_VIOLATIONS} violations if a section does not match the schema */
    void check(JsonNode sections) {
        List<String> found = violations(sections, MAX_VIOLATIONS + 1);
        if (!found.isEmpty()) {
            boolean more = found.size() > MAX_VIOLATIONS;
            throw new PageValidationException("'content' verletzt das Schema der Abschnitte: "
                    + String.join("; ", more ? found.subList(0, MAX_VIOLATIONS) : found) + (more ? "; …" : "") + ".");
        }
    }

    /**
     * The violations of the sections of one page document, in document order and at most {@code limit}. Each is
     * {@code /2/content/items/0/delay: the reason}: a JSON pointer into the array that was given, then the reason.
     */
    List<String> violations(JsonNode sections, int limit) {
        List<String> found = new ArrayList<>();
        Map<String, Integer> firstOfId = new HashMap<>();
        for (int i = 0; i < sections.size() && found.size() < limit; i++) {
            JsonNode section = sections.get(i);
            String at = "/" + i;
            if (!section.isObject()) {
                found.add(at + ": muss ein JSON-Objekt sein");
                continue;
            }
            Alternative alternative = select(section, at, found);
            if (alternative != null) {
                for (Error error : alternative.schema().validate(section)) {
                    found.add(at + error.getInstanceLocation() + ": " + error.getMessage());
                }
            }
            JsonNode id = section.get("id");
            if (id != null && id.isString()) {
                Integer first = firstOfId.putIfAbsent(id.stringValue(), i);
                if (first != null) {
                    found.add(at + "/id: " + echo(id) + " kommt schon in /" + first + " vor");
                }
            }
        }
        return found.size() > limit ? found.subList(0, limit) : found;
    }

    /** The alternative for the section's type and variant; otherwise adds the violation that names the allowed values and returns null. */
    private Alternative select(JsonNode section, String at, List<String> found) {
        JsonNode type = section.get("type");
        List<Alternative> alternatives = type != null && type.isString() ? byType.get(type.stringValue()) : null;
        if (alternatives == null) {
            found.add(at + "/type: " + (type == null ? "fehlt" : "unbekannter Typ " + echo(type)) + " (erlaubt: " + String.join(", ", byType.keySet()) + ")");
            return null;
        }
        JsonNode variant = section.get("variant");
        Set<String> allowed = new LinkedHashSet<>();
        for (Alternative alternative : alternatives) {
            if (variant != null && variant.isString() && alternative.variants().contains(variant.stringValue())) {
                return alternative;
            }
            allowed.addAll(alternative.variants());
        }
        found.add(at + "/variant: " + (variant == null ? "fehlt" : "unbekannte Variante " + echo(variant)) + " für den Typ '"
                + type.stringValue() + "' (erlaubt: " + String.join(", ", allowed) + ")");
        return null;
    }

    private static String echo(JsonNode value) {
        String text = (value.isString() ? value.stringValue() : value.toString()).replaceAll("\\p{Cntrl}", " ");
        return "'" + (text.length() > MAX_ECHO ? text.substring(0, MAX_ECHO) + "…" : text) + "'";
    }
}
