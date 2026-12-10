package de.creativespace.backend.common;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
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
 * http stays allowed for compatibility with existing content; https is preferred.
 * <p>
 * The order matters. First the whole value is searched for control characters, a backslash and invisible characters:
 * a browser drops a tab or newline inside {@code java<TAB>script:} and still sees the script scheme, so such a value is
 * not cleaned up but refused, and that includes one around the URL. Only after that are the normal spaces around the
 * URL removed. Then the scheme is checked, and for http, https and protocol-relative URLs the address: a host name,
 * an IPv4 address or an IPv6 address in brackets, and a port that is a number up to 65535. The frontend applies
 * the same address rules, so the two sides agree on what a malformed host is.
 * <p>
 * Which values are URLs is decided by the name of the field ({@code href}, {@code image}, {@code bg}, {@code src},
 * {@code canonicalUrl}, ...), because the content is free-form JSON. A generic {@code url} belongs to what contains
 * it: {@code logo.url} is an image, {@code button.url} a link. For a translation row the key names the field
 * ({@code content.hero.buttons.primary.href}); a value that is itself a JSON object or array is walked.
 * <p>
 * Values that are already stored are never changed here: {@code UrlSafetyAudit} reports them.
 * <p>
 * The cases are in {@code shared/url-safety-vectors.json}, which {@code UrlSafetyTest} and the frontend's
 * {@code safeUrl.test.ts} both read: keep the rules in step.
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

    /**
     * Characters that have no business in a URL and are used to disguise one, as ranges of code points: the C0 and C1
     * controls, the backslash (read as "/"), every space and separator but the normal space, and invisible,
     * zero-width, bidirectional and tag characters. The same list is in shared/url-safety-vectors.json, which both
     * test suites check this code against.
     */
    private static final int[][] FORBIDDEN = {
            {0x0000, 0x001F}, {0x005C, 0x005C}, {0x007F, 0x009F}, {0x00A0, 0x00A0}, {0x00AD, 0x00AD}, {0x034F, 0x034F},
            {0x061C, 0x061C}, {0x115F, 0x1160}, {0x1680, 0x1680}, {0x17B4, 0x17B5}, {0x180B, 0x180F}, {0x2000, 0x200F},
            {0x2028, 0x202F}, {0x205F, 0x206F}, {0x3000, 0x3000}, {0x3164, 0x3164}, {0xFE00, 0xFE0F}, {0xFEFF, 0xFEFF},
            {0xFFA0, 0xFFA0}, {0xFFF9, 0xFFFC}, {0xE0000, 0xE007F},
    };

    /** What JavaScript's trim() removes: only used to find out whether a value is a JSON object or array. */
    private static final Pattern JS_TRIM = Pattern.compile("^[\\p{Z}\\s\\ufeff]+|[\\p{Z}\\s\\ufeff]+$");

    private static final Pattern SCHEME = Pattern.compile("^([A-Za-z][A-Za-z0-9+.\\-]*):");
    private static final Pattern HEX_GROUP = Pattern.compile("[0-9A-Fa-f]{1,4}");
    private static final Pattern IPV4_PART = Pattern.compile("0|[1-9][0-9]{0,2}");
    /** A last label that a parser reads as a number: the name is then an IPv4 address, or no address at all. */
    private static final Pattern NUMERIC_LABEL = Pattern.compile("[0-9]+|0[xX][0-9A-Fa-f]*");

    private static final String NO_HOST = "die Adresse hat keinen Host";
    private static final String BAD_HOST = "der Host ist ungültig";
    private static final String BAD_PORT = "der Port ist ungültig";

    private static final Pattern MEDIA_FIELD = Pattern.compile(
            "^(src|image|img|bg|poster|thumbnail|thumb|avatar|logo|favicon)$|(image|imageurl|logourl|faviconurl|src)$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern LINK_FIELD = Pattern.compile("^(href|link|url|uri)$|(href|link|url|uri)$", Pattern.CASE_INSENSITIVE);
    /** Names that do not say what kind of URL they hold: that depends on what they belong to. */
    private static final Pattern GENERIC_FIELD = Pattern.compile("^(url|uri)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern MEDIA_OWNER = Pattern.compile(
            "^(logos?|images?|imgs?|photos?|pictures?|avatars?|thumbnails?|thumbs?|posters?|favicons?|banners?|covers?|backgrounds?|bg|gallery|media)$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern LINK_OWNER = Pattern.compile("^(links?|buttons?|cta|ctas|actions?|socials?|nav|navlinks?|menu)$", Pattern.CASE_INSENSITIVE);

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
        if (hasForbiddenCharacter(value)) {
            return Optional.of("enthält ein Steuerzeichen, einen Backslash oder ein unsichtbares Zeichen");
        }
        String url = withoutSurroundingSpaces(value);
        if (url.isEmpty()) {
            return Optional.empty();
        }
        if (url.length() > MAX_LENGTH) {
            return Optional.of("länger als " + MAX_LENGTH + " Zeichen");
        }
        Matcher scheme = SCHEME.matcher(url);
        if (scheme.find()) {
            String name = scheme.group(1).toLowerCase(Locale.ROOT);
            if (!context.schemes.contains(name)) {
                return Optional.of("das Schema '" + name + ":' ist hier nicht erlaubt (erlaubt: " + context.allowed
                        + " oder ein relativer Link)");
            }
            return name.equals("http") || name.equals("https") ? problemWithAddress(url, scheme.end()) : Optional.empty();
        }
        return url.startsWith("//") ? problemWithAddress(url, 0) : Optional.empty();
    }

    private static boolean hasForbiddenCharacter(String value) {
        return value.codePoints().anyMatch(codePoint -> {
            for (int[] range : FORBIDDEN) {
                if (codePoint >= range[0] && codePoint <= range[1]) {
                    return true;
                }
            }
            return false;
        });
    }

    /** Only the normal space is removed: any other white space is a character that was refused before. */
    private static String withoutSurroundingSpaces(String value) {
        int start = 0;
        int end = value.length();
        while (start < end && value.charAt(start) == ' ') {
            start++;
        }
        while (end > start && value.charAt(end - 1) == ' ') {
            end--;
        }
        return value.substring(start, end);
    }

    /** The address after "http:" or "//": a browser ignores extra slashes there. */
    private static Optional<String> problemWithAddress(String url, int from) {
        int start = from;
        while (start < url.length() && url.charAt(start) == '/') {
            start++;
        }
        int end = start;
        while (end < url.length() && "/?#".indexOf(url.charAt(end)) < 0) {
            end++;
        }
        String authority = url.substring(start, end);
        String hostAndPort = authority.substring(authority.lastIndexOf('@') + 1); // the last @ ends the credentials
        if (hostAndPort.isEmpty()) {
            return Optional.of(NO_HOST);
        }
        String port;
        if (hostAndPort.startsWith("[")) {
            int close = hostAndPort.indexOf(']');
            if (close < 0 || !isIpv6(hostAndPort.substring(1, close))) {
                return Optional.of(BAD_HOST);
            }
            String rest = hostAndPort.substring(close + 1);
            if (!rest.isEmpty() && rest.charAt(0) != ':') {
                return Optional.of(BAD_HOST);
            }
            port = rest.isEmpty() ? null : rest.substring(1);
        } else {
            int colon = hostAndPort.indexOf(':');
            String host = colon < 0 ? hostAndPort : hostAndPort.substring(0, colon);
            if (host.isEmpty()) {
                return Optional.of(NO_HOST);
            }
            if (!isHostName(host)) {
                return Optional.of(BAD_HOST);
            }
            port = colon < 0 ? null : hostAndPort.substring(colon + 1);
        }
        return port != null && !isPort(port) ? Optional.of(BAD_PORT) : Optional.empty();
    }

    /**
     * A name of dot-separated labels (letters, digits, hyphen, underscore, any non-ASCII letter), checked the way
     * the browser reads it: after Unicode normalisation, so a fullwidth slash or at sign cannot hide, and a name
     * that ends in a number has to be a full IPv4 address (no octal, hex or single-number forms).
     */
    private static boolean isHostName(String host) {
        StringBuilder folded = new StringBuilder();
        for (char c : Normalizer.normalize(host, Normalizer.Form.NFKC).toCharArray()) {
            folded.append(c == 0x3002 || c == 0xFF0E || c == 0xFF61 ? '.' : c); // the dots of East Asian text
        }
        String name = folded.toString();
        if (name.endsWith(".")) {
            name = name.substring(0, name.length() - 1);
        }
        if (name.isEmpty() || name.length() > 253) {
            return false;
        }
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            boolean allowed = c >= 0x80 || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.';
            if (!allowed) {
                return false;
            }
        }
        String[] labels = name.split("\\.", -1);
        for (String label : labels) {
            if (label.isEmpty()) {
                return false;
            }
        }
        return !NUMERIC_LABEL.matcher(labels[labels.length - 1]).matches() || isIpv4(name);
    }

    /** Four decimal numbers up to 255, without leading zeros (a leading zero reads as octal in some parsers). */
    private static boolean isIpv4(String text) {
        String[] parts = text.split("\\.", -1);
        if (parts.length != 4) {
            return false;
        }
        for (String part : parts) {
            if (!IPV4_PART.matcher(part).matches() || Integer.parseInt(part) > 255) {
                return false;
            }
        }
        return true;
    }

    /** Groups of 1-4 hex digits: eight of them, or fewer around one "::"; the last 32 bits may be an IPv4 address. */
    private static boolean isIpv6(String text) {
        if (text.isEmpty()) {
            return false;
        }
        int gap = text.indexOf("::");
        if (gap >= 0 && text.indexOf("::", gap + 1) >= 0) {
            return false;
        }
        String head = gap < 0 ? text : text.substring(0, gap);
        String tail = gap < 0 ? "" : text.substring(gap + 2);
        List<String> tokens = new ArrayList<>();
        if (!head.isEmpty()) {
            tokens.addAll(Arrays.asList(head.split(":", -1)));
        }
        if (!tail.isEmpty()) {
            tokens.addAll(Arrays.asList(tail.split(":", -1)));
        }
        int groups = 0;
        for (int i = 0; i < tokens.size(); i++) {
            String token = tokens.get(i);
            boolean endOfAddress = i == tokens.size() - 1 && (gap < 0 || !tail.isEmpty());
            if (endOfAddress && token.indexOf('.') >= 0) {
                if (!isIpv4(token)) {
                    return false;
                }
                groups += 2;
            } else if (HEX_GROUP.matcher(token).matches()) {
                groups += 1;
            } else {
                return false;
            }
        }
        return gap < 0 ? groups == 8 : groups <= 7;
    }

    /** Nothing, or digits up to 65535. */
    private static boolean isPort(String port) {
        for (int i = 0; i < port.length(); i++) {
            if (port.charAt(i) < '0' || port.charAt(i) > '9') {
                return false;
            }
        }
        String digits = port.replaceFirst("^0+", "");
        return digits.length() <= 5 && (digits.isEmpty() || Integer.parseInt(digits) <= 65535);
    }

    /** The URL fields of a setting. A draft is stored under {@code key + ".draft"} and is read as the setting itself. */
    public static List<Violation> inSetting(String key, String value) {
        return scan(key != null && key.endsWith(".draft") ? key.substring(0, key.length() - ".draft".length()) : key, value);
    }

    /** The URL fields of a translation row: its key names the field of a leaf, a JSON value is walked. */
    public static List<Violation> inTranslation(String key, String value) {
        return scan(key, value);
    }

    /**
     * The URL fields of a JSON document that is not a setting: the sections of a page, its SEO fields, the translation snapshot
     * of a revision. The pointer of a violation is a JSON pointer into the document ({@code /0/content/buttons/primary/href});
     * a key with dots is a path ({@code section.hero.bg}), as in a translation row, and its last part names the field.
     */
    public static List<Violation> inDocument(JsonNode document) {
        List<Violation> found = new ArrayList<>();
        if (document != null) {
            walk(document, List.of(), "", found);
        }
        return found;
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

    /**
     * Like {@link #contextOfField(String)}, for a field inside others ({@code ancestors}, outermost first). A name
     * that does not say what it holds ({@code url}) takes it from the nearest owner that does: {@code logo.url} is an
     * image, {@code image.link.url} is a link, {@code buttons.primary.url} is a link.
     */
    public static Context contextOfField(List<String> ancestors, String name) {
        Context own = contextOfField(name);
        if (own != Context.LINK || !GENERIC_FIELD.matcher(name).matches()) {
            return own;
        }
        for (int i = ancestors.size() - 1; i >= 0; i--) {
            String owner = ancestors.get(i);
            if (MEDIA_FIELD.matcher(owner).find() || MEDIA_OWNER.matcher(owner).matches()) {
                return Context.MEDIA;
            }
            if (LINK_FIELD.matcher(owner).find() || LINK_OWNER.matcher(owner).matches()) {
                return Context.LINK;
            }
        }
        return Context.LINK;
    }

    private static List<Violation> scan(String key, String value) {
        if (value == null) {
            return List.of();
        }
        List<Violation> found = new ArrayList<>();
        List<String> names = new ArrayList<>(key == null ? List.of() : Arrays.asList(key.split("\\.")));
        JsonNode json = structured(value);
        if (json != null) {
            walk(json, names, "", found);
        } else if (!names.isEmpty()) {
            String name = names.remove(names.size() - 1);
            Context context = contextOfField(names, name);
            if (context != null) {
                check(value, context, "", found);
            }
        }
        return found;
    }

    /**
     * {@code owners} are the names of the fields around the node, outermost first (array indexes are not names). A key with
     * dots is a path: its parts are owners too and the last one names the field, so {@code section.logo.url} is an image.
     */
    private static void walk(JsonNode node, List<String> owners, String pointer, List<Violation> found) {
        if (node.isObject()) {
            for (Map.Entry<String, JsonNode> property : node.properties()) {
                String child = pointer + "/" + inPointer(property.getKey());
                List<String> path = new ArrayList<>(owners);
                path.addAll(Arrays.asList(property.getKey().split("\\.", -1)));
                Context context = property.getValue().isString()
                        ? contextOfField(path.subList(0, path.size() - 1), path.get(path.size() - 1)) : null;
                if (context != null) {
                    check(property.getValue().stringValue(), context, child, found);
                } else {
                    walk(property.getValue(), path, child, found);
                }
            }
        } else if (node.isArray()) {
            for (int i = 0; i < node.size(); i++) {
                walk(node.get(i), owners, pointer + "/" + i, found);
            }
        }
    }

    /** A key as a segment of a JSON pointer, printable and short: a key comes from stored content, and a message may end up in a log. */
    private static String inPointer(String key) {
        return printable(key.replace("~", "~0").replace("/", "~1"), EXCERPT_LENGTH);
    }

    private static void check(String value, Context context, String pointer, List<Violation> found) {
        reasonToRefuse(value, context).ifPresent(reason -> found.add(new Violation(pointer, context, reason, excerpt(value))));
    }

    /** The parsed value when it is a JSON object or array, otherwise null (a URL, or free text). */
    private static JsonNode structured(String value) {
        String text = JS_TRIM.matcher(value).replaceAll("");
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

    /** A printable excerpt: controls and invisible characters shown as \\uXXXX, so a value cannot forge a log line. */
    public static String excerpt(String value) {
        return value == null ? "" : printable(value, EXCERPT_LENGTH);
    }

    private static String printable(String text, int limit) {
        StringBuilder out = new StringBuilder();
        text.codePoints().limit(limit).forEach(cp -> {
            if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || Character.getType(cp) == Character.FORMAT || Character.isWhitespace(cp) && cp != ' ') {
                out.append(String.format("\\u%04x", cp));
            } else {
                out.appendCodePoint(cp);
            }
        });
        return text.codePointCount(0, text.length()) > limit ? out + "…" : out.toString();
    }
}
