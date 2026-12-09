package de.creativespace.backend.common;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Which URLs a stored value may carry (#XSS). The site writes admin-editable values into {@code href}, {@code src}
 * and CSS {@code url()}, and a {@code javascript:} link stored there runs in the site's origin when a visitor clicks
 * it. The frontend checks every URL when it renders it (utils/safeUrl.ts); this is the second layer, applied when a
 * value is written, so an invalid value is refused with a message instead of being stored.
 * <p>
 * An allowlist by usage context, not a blocklist of bad schemes:
 * <ul>
 *   <li>{@link Context#LINK}: relative URLs, {@code #anchors}, http, https, mailto, tel</li>
 *   <li>{@link Context#MEDIA}: relative URLs, http, https (images, CSS backgrounds)</li>
 * </ul>
 * A value with control characters, a backslash or invisible characters is refused outright: a browser drops a tab
 * or newline inside {@code java<TAB>script:} and still sees the script scheme, so such a value is not cleaned up
 * but refused. Values that are already stored are never changed here: {@code UrlSafetyAudit} reports them.
 * <p>
 * Which values are URLs is decided by the name of the field ({@code href}, {@code image}, {@code bg}, {@code src},
 * ...), because the content is free-form JSON. For a translation row the last segment of its key is the field
 * ({@code content.hero.buttons.primary.href}); a value that is itself a JSON object or array is walked.
 * <p>
 * The same cases are tested in {@code UrlSafetyTest} and in {@code safeUrl.test.ts}: keep the rules in step.
 */
public final class UrlSafety {

    public enum Context {
        LINK("http, https, mailto, tel", Set.of("http", "https", "mailto", "tel")),
        MEDIA("http, https", Set.of("http", "https"));

        private final String allowed;
        private final Set<String> schemes;

        Context(String allowed, Set<String> schemes) {
            this.allowed = allowed;
            this.schemes = schemes;
        }
    }

    /**
     * A value that is not allowed. {@code pointer} is a JSON pointer into the stored value ({@code /primary/href}),
     * empty when the whole value is the URL; {@code value} is a short, printable excerpt, for a log or a report.
     */
    public record Violation(String pointer, Context context, String reason, String value) {
        public String describe() {
            return (pointer.isEmpty() ? "" : pointer + ": ") + reason;
        }
    }

    private static final int MAX_LENGTH = 2048;
    private static final int EXCERPT_LENGTH = 80;

    /** Spaces and line breaks around a value are ignored, as a browser does; the same set as JavaScript's trim(). */
    private static final Pattern SURROUNDING_SPACE = Pattern.compile("^[\\p{Z}\\s\\ufeff]+|[\\p{Z}\\s\\ufeff]+$");

    /** C0/C1 controls, the backslash (read as "/"), the soft hyphen, zero-width and bidirectional characters. */
    private static final Pattern FORBIDDEN =
            Pattern.compile("[\\u0000-\\u001f\\u007f-\\u009f\\\\\\u00ad\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u2069\\ufeff]");

    private static final Pattern SCHEME = Pattern.compile("^([A-Za-z][A-Za-z0-9+.\\-]*):");

    /** http(s) with nothing where the host should be ("http://", "https:///"). */
    private static final Pattern NO_HOST = Pattern.compile("^(?i:https?):/*+(?:[/?#]|$)");

    private static final Pattern MEDIA_FIELD = Pattern.compile(
            "^(src|image|img|bg|poster|thumbnail|thumb|avatar|logo|favicon)$|(image|imageurl|logourl|faviconurl|src)$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern LINK_FIELD = Pattern.compile("^(href|link|url)$|(href|link|linkurl)$", Pattern.CASE_INSENSITIVE);

    /** Like {@code JSON.parse}: text after the value is an error. */
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    private UrlSafety() {}

    /** Why this URL may not be used in this context; empty when it may (or when there is nothing to follow). */
    public static Optional<String> reasonToRefuse(String value, Context context) {
        if (value == null) {
            return Optional.empty();
        }
        String url = SURROUNDING_SPACE.matcher(value).replaceAll("");
        if (url.isEmpty()) {
            return Optional.empty();
        }
        if (url.length() > MAX_LENGTH) {
            return Optional.of("länger als " + MAX_LENGTH + " Zeichen");
        }
        if (FORBIDDEN.matcher(url).find()) {
            return Optional.of("enthält ein Steuerzeichen, einen Backslash oder ein unsichtbares Zeichen");
        }
        Matcher scheme = SCHEME.matcher(url);
        if (scheme.find()) {
            String name = scheme.group(1).toLowerCase(Locale.ROOT);
            if (!context.schemes.contains(name)) {
                return Optional.of("das Schema '" + name + ":' ist hier nicht erlaubt (erlaubt: " + context.allowed
                        + " oder ein relativer Link)");
            }
            if (NO_HOST.matcher(url).find()) {
                return Optional.of("die Adresse hat keinen Host");
            }
        }
        return Optional.empty();
    }

    /** The URL fields of a setting. A draft is stored under {@code key + ".draft"} and is read as the setting itself. */
    public static List<Violation> inSetting(String key, String value) {
        return scan(key != null && key.endsWith(".draft") ? key.substring(0, key.length() - ".draft".length()) : key, value);
    }

    /** The URL fields of a translation row: its key names the field of a leaf, a JSON value is walked. */
    public static List<Violation> inTranslation(String key, String value) {
        return scan(key, value);
    }

    /** The message for the first violation of a value, or null when there is none. */
    public static String firstError(String key, List<Violation> violations) {
        return violations.isEmpty() ? null : "Ungültige URL in '" + key + "'" + (violations.get(0).pointer().isEmpty() ? ": " : " bei ")
                + violations.get(0).describe();
    }

    /** The usage a field name stands for, or null when the name is no URL field. Media wins: {@code logoUrl} is not a link. */
    public static Context contextOfField(String name) {
        if (name == null) {
            return null;
        }
        if (MEDIA_FIELD.matcher(name).find()) {
            return Context.MEDIA;
        }
        return LINK_FIELD.matcher(name).find() ? Context.LINK : null;
    }

    private static List<Violation> scan(String key, String value) {
        if (value == null) {
            return List.of();
        }
        List<Violation> found = new ArrayList<>();
        JsonNode json = structured(value);
        if (json != null) {
            walk(json, "", found);
        } else {
            Context context = contextOfField(lastSegment(key));
            if (context != null) {
                check(value, context, "", found);
            }
        }
        return found;
    }

    private static void walk(JsonNode node, String pointer, List<Violation> found) {
        if (node.isObject()) {
            for (Map.Entry<String, JsonNode> property : node.properties()) {
                String child = pointer + "/" + property.getKey().replace("~", "~0").replace("/", "~1");
                Context context = property.getValue().isString() ? contextOfField(property.getKey()) : null;
                if (context != null) {
                    check(property.getValue().stringValue(), context, child, found);
                } else {
                    walk(property.getValue(), child, found);
                }
            }
        } else if (node.isArray()) {
            for (int i = 0; i < node.size(); i++) {
                walk(node.get(i), pointer + "/" + i, found);
            }
        }
    }

    private static void check(String value, Context context, String pointer, List<Violation> found) {
        reasonToRefuse(value, context).ifPresent(reason -> found.add(new Violation(pointer, context, reason, excerpt(value))));
    }

    /** The parsed value when it is a JSON object or array, otherwise null (a URL, or free text). */
    private static JsonNode structured(String value) {
        String text = SURROUNDING_SPACE.matcher(value).replaceAll("");
        if (!(text.startsWith("{") || text.startsWith("["))) {
            return null;
        }
        try {
            JsonNode node = JSON.readTree(text);
            return node != null && (node.isObject() || node.isArray()) ? node : null;
        } catch (JacksonException e) {
            return null;
        }
    }

    private static String lastSegment(String key) {
        return key == null ? "" : key.substring(key.lastIndexOf('.') + 1);
    }

    /** A printable excerpt: controls and invisible characters shown as \\uXXXX, so a value cannot forge a log line. */
    public static String excerpt(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder out = new StringBuilder();
        value.codePoints().limit(EXCERPT_LENGTH).forEach(cp -> {
            if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || Character.getType(cp) == Character.FORMAT || Character.isWhitespace(cp) && cp != ' ') {
                out.append(String.format("\\u%04x", cp));
            } else {
                out.appendCodePoint(cp);
            }
        });
        return value.codePointCount(0, value.length()) > EXCERPT_LENGTH ? out + "…" : out.toString();
    }
}
