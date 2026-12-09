package de.creativespace.backend.pages;

import de.creativespace.backend.pages.PageService.PageDraft;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The pure part of the Settings-to-Pages migration (#33): what the public site renders today, read from the
 * legacy Settings values and translation rows, as page drafts. No database, no clock, no randomness: the same
 * input gives byte-identical documents, which is what lets a rebuild be a no-op and keeps the translation
 * keys ({@code section.<id>.<path>}) stable.
 *
 * <p>Every rule here copies what the site does (see {@code ContentContext.buildContent}, {@code MainSite},
 * {@code Blog}, {@code BlogDetailPage}, {@code translationUtils}); where the new model cannot hold something
 * exactly, the mapper keeps the nearest thing and says so in the {@link Report}. It never throws on legacy data
 * and never changes a legacy value: a text the database cannot store is repaired in the output only.
 */
public final class LegacyContentMapper {

    /** One row of the {@code translations} table. {@code value} may be null (the column is nullable). */
    record TranslationRow(String key, String lang, String value) {}

    /** {@code settings}: key to value, as stored; {@code translations}: the rows whose key starts with {@code content.}. */
    record Input(Map<String, String> settings, List<TranslationRow> translations) {}

    /** A page to create: {@code published} says whether the migration publishes it (draft posts are never published). */
    record MappedPage(String legacyRef, boolean published, PageDraft draft) {}

    /** Something an operator should know. {@code code} is stable (tests and the verify endpoint use it), {@code message} is German text. */
    public record Finding(String code, String subject, String message) {}

    /** Per language: rows carried into snapshots, rows equal to the base text, rows that could not be carried (by key). */
    public record LanguageStats(int mapped, int identical, List<String> unmapped) {}

    /** {@code baseLanguageRows}: the {@code de} rows, which the site never applies (German is the base language). */
    public record Report(List<Finding> findings, Map<String, LanguageStats> translations, int baseLanguageRows) {}

    record Result(List<MappedPage> pages, Report report) {}

    static final String HOME = "home";
    static final String BLOG_INDEX = "blog-index";
    static final String POST_PREFIX = "blog-post:";
    /** The finding for a translated text that the site shows and the pages cannot carry (the cutover gate blocks on it). */
    static final String TEXT_NOT_CARRIED = "TRANSLATION_TEXT_NOT_CARRIED";

    private static final String HOME_TITLE = "Startseite";
    private static final String BLOG_SLUG = "blog";
    private static final String POST_TYPE = "blog-post";
    private static final String POST_ANCHOR = "blog-post";
    private static final String CUSTOM_SECTIONS_KEY = "content.page.customSections";
    private static final String POSTS_KEY = "content.blog.posts";
    private static final String BLOCK_ORDER_KEY = "content.page.blockOrder";
    private static final String NAV_LINKS_KEY = "content.header.navLinks";
    private static final String BLOG_FEATURE_KEY = "feature.blog.enabled";

    private static final List<String> BUILT_IN = List.of("hero", "about", "services", "portfolio", "blog", "contact");

    private enum Kind { TEXT, ARRAY, OBJECT }

    private record Field(String name, Kind kind) {}

    /** The fields of every built-in section, in the shape {@code buildContent} gives them. */
    private static final Map<String, List<Field>> FIELDS = Map.of(
            "hero", List.of(new Field("title", Kind.TEXT), new Field("subtitle", Kind.TEXT), new Field("buttons", Kind.OBJECT)),
            "about", List.of(new Field("sectionTitle", Kind.TEXT), new Field("heading", Kind.TEXT),
                    new Field("badge", Kind.TEXT), new Field("paragraphs", Kind.ARRAY), new Field("stats", Kind.ARRAY),
                    new Field("button", Kind.OBJECT), new Field("image", Kind.OBJECT)),
            "services", List.of(new Field("sectionTitle", Kind.TEXT), new Field("items", Kind.ARRAY)),
            "portfolio", List.of(new Field("sectionTitle", Kind.TEXT), new Field("slides", Kind.ARRAY)),
            "blog", List.of(new Field("sectionTitle", Kind.TEXT), new Field("readMoreLabel", Kind.TEXT)),
            "contact", List.of(new Field("sectionTitle", Kind.TEXT), new Field("heading", Kind.TEXT),
                    new Field("subtext", Kind.TEXT), new Field("info", Kind.OBJECT), new Field("socials", Kind.ARRAY),
                    new Field("form", Kind.OBJECT)));

    /** The Settings keys of the SEO fields and the page SEO key each one becomes. */
    private static final Map<String, String> SEO_TEXT_KEYS = new LinkedHashMap<>();

    static {
        SEO_TEXT_KEYS.put("seo.metaTitle", "title");
        SEO_TEXT_KEYS.put("seo.metaDescription", "description");
        SEO_TEXT_KEYS.put("seo.keywords", "keywords");
        SEO_TEXT_KEYS.put("seo.ogTitle", "ogTitle");
        SEO_TEXT_KEYS.put("seo.ogDescription", "ogDescription");
        SEO_TEXT_KEYS.put("seo.ogImage", "ogImage");
        SEO_TEXT_KEYS.put("seo.canonicalUrl", "canonicalUrl");
    }

    private static final String SEO_ROBOTS_KEY = "seo.robotsIndex";

    /**
     * Like {@code JSON.parse}: duplicate keys are allowed (the last wins) and text after the value is an
     * error. Not {@link PageJson}'s strict mapper, which refuses what an editor sends but the site accepts.
     */
    private static final JsonMapper LEGACY = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

    private static final Pattern COMBINING_MARKS = Pattern.compile("[\\u0300-\\u036f]");
    private static final Pattern NOT_ALPHANUMERIC = Pattern.compile("[^a-z0-9]+");
    private static final Pattern EDGE_HYPHENS = Pattern.compile("^-+|-+$");
    private static final Pattern HYPHEN_RUNS = Pattern.compile("-{2,}");

    private LegacyContentMapper() {}

    static Result map(Input input) {
        return new Mapping(input).run();
    }

    /** {@code src/utils/slug.js}, ported character for character. */
    static String slugify(String input) {
        String s = Normalizer.normalize(input.toLowerCase(Locale.ROOT), Normalizer.Form.NFD);
        s = COMBINING_MARKS.matcher(s).replaceAll("");
        s = NOT_ALPHANUMERIC.matcher(s).replaceAll("-");
        s = EDGE_HYPHENS.matcher(s).replaceAll("");
        return HYPHEN_RUNS.matcher(s).replaceAll("-");
    }

    /** The id of a section: stable for the same page and anchor, so translation keys survive a rebuild. */
    static String sectionId(String legacyRef, String anchor) {
        return UUID.nameUUIDFromBytes((legacyRef + "/" + anchor).getBytes(StandardCharsets.UTF_8)).toString();
    }

    // ── Routing of translations ───────────────────────────────────────────────

    /** A section, and the content field of it that a legacy setting feeds. */
    private record Target(String pageRef, String sectionId, String contentName) {}

    /** Where the texts of one legacy Settings key end up. */
    private sealed interface Route permits Direct, Indexed {}

    /** The whole setting is one field of one or more sections (a text, or a JSON value that is that field). */
    private record Direct(boolean text, List<Target> targets) implements Route {}

    /** The setting is an array whose element {@code i} is the content of the section registered for {@code i}. */
    private record Indexed(Map<Integer, Target> byIndex, Set<String> notContent) implements Route {}

    private record Custom(int index, ObjectNode node) {}

    private record Occurrence(int position, String id, boolean enabled) {}

    private record Spec(String ref, String slug, String title, boolean home, PageType type, boolean navVisible,
                        int navOrder, JsonNode seo, ArrayNode content, boolean published) {}

    private static final class Mapping {

        private final Map<String, String> settings;
        private final List<TranslationRow> rows;
        private final List<Finding> findings = new ArrayList<>();
        private final Map<String, Route> routes = new LinkedHashMap<>();
        /** The parsed value of every JSON setting that became content, as the site reads it. */
        private final Map<String, JsonNode> bases = new HashMap<>();

        Mapping(Input input) {
            this.settings = input.settings();
            this.rows = input.translations();
        }

        Result run() {
            List<Spec> specs = new ArrayList<>();
            specs.add(homeSpec());
            specs.add(blogIndexSpec());
            specs.addAll(postSpecs());

            Map<String, TreeMap<String, TreeMap<String, String>>> snapshots = new HashMap<>();
            Map<String, LanguageStats> stats = new TreeMap<>();
            int baseLanguageRows = translate(snapshots, stats);

            List<MappedPage> pages = new ArrayList<>();
            for (Spec spec : specs) {
                pages.add(assemble(spec, snapshots.get(spec.ref())));
            }
            return new Result(List.copyOf(pages), new Report(List.copyOf(findings), new TreeMap<>(stats), baseLanguageRows));
        }

        // ── Reading the legacy values ─────────────────────────────────────────

        private String text(String key) {
            return Objects.requireNonNullElse(settings.get(key), "");
        }

        /** Parsed like the site does; null when the value is absent or not JSON (the latter is reported). */
        private JsonNode parsed(String key) {
            String raw = settings.get(key);
            if (raw == null) {
                return null;
            }
            try {
                JsonNode node = LEGACY.readTree(raw);
                if (node != null && !node.isMissingNode()) {
                    return node;
                }
            } catch (JacksonException ignored) {
                // reported below, the same as an empty value
            }
            finding("INVALID_JSON", key, "Der Wert ist kein gültiges JSON; die Website zeigt dafür den leeren Standardwert.");
            return null;
        }

        /** A JSON setting as the site reads it: the parsed value, or the empty value of its kind. */
        private JsonNode json(String key, Kind kind) {
            JsonNode node = parsed(key);
            if (node == null) {
                return kind == Kind.ARRAY ? NODES.arrayNode() : NODES.objectNode();
            }
            if (kind == Kind.ARRAY ? !node.isArray() : !node.isObject()) {
                finding("UNEXPECTED_JSON_TYPE", key, "Der Wert ist JSON, aber nicht vom erwarteten Typ ("
                        + (kind == Kind.ARRAY ? "Liste" : "Objekt") + "); er wird unverändert übernommen.");
            }
            return node;
        }

        private void finding(String code, String subject, String message) {
            findings.add(new Finding(code, subject, message));
        }

        // ── The home page ─────────────────────────────────────────────────────

        private Spec homeSpec() {
            Map<String, Custom> customs = customSections();
            ArrayNode content = NODES.arrayNode();
            Map<Integer, Target> customTargets = new HashMap<>();
            for (Occurrence placed : placements(customs)) {
                Custom custom = customs.get(placed.id());
                if (custom == null) {
                    content.add(builtIn(placed.id(), HOME, placed.enabled()));
                } else {
                    content.add(customSection(custom, placed.id(), placed.enabled(), customTargets));
                }
            }
            routes.put(CUSTOM_SECTIONS_KEY, new Indexed(customTargets, Set.of("id", "template")));
            return new Spec(HOME, HOME, HOME_TITLE, true, PageType.STANDARD, true, 0, seo(), content, true);
        }

        /** The valid custom sections by id; the last of a repeated id wins, as in the site's lookup table. */
        private Map<String, Custom> customSections() {
            JsonNode all = json(CUSTOM_SECTIONS_KEY, Kind.ARRAY);
            bases.put(CUSTOM_SECTIONS_KEY, all);
            Map<String, Custom> byId = new LinkedHashMap<>();
            if (!all.isArray()) {
                return byId;
            }
            for (int i = 0; i < all.size(); i++) {
                JsonNode element = all.get(i);
                String subject = CUSTOM_SECTIONS_KEY + "[" + i + "]";
                JsonNode id = element.isObject() ? element.get("id") : null;
                if (id == null || !id.isString() || id.stringValue().isEmpty()) {
                    finding("CUSTOM_INVALID", subject, "Die Sektion ist kein Objekt mit einer Id und rendert heute nichts; sie wird übersprungen.");
                } else if (BUILT_IN.contains(id.stringValue())) {
                    finding("CUSTOM_ID_SHADOWED", id.stringValue(), "Die Id gehört einer eingebauten Sektion; die eingebaute gewinnt, "
                            + "die benutzerdefinierte rendert heute nie und wird übersprungen.");
                } else {
                    if (byId.remove(id.stringValue()) != null) {
                        finding("CUSTOM_DUPLICATE_ID", id.stringValue(), "Die Id kommt mehrfach vor; wie auf der Website gilt die letzte.");
                    }
                    byId.put(id.stringValue(), new Custom(i, (ObjectNode) element));
                }
            }
            return byId;
        }

        /**
         * The sections of the home page in render order. What the site shows: {@code blockOrder} if it is a
         * non-empty array, else the six built-ins; an entry counts when {@code enabled} is truthy. What it does
         * not show (an unknown id, a section that is missing from the order) is kept hidden where the content
         * exists, and reported where it does not.
         */
        private List<Occurrence> placements(Map<String, Custom> customs) {
            Map<String, Occurrence> chosen = new LinkedHashMap<>();
            JsonNode order = parsed(BLOCK_ORDER_KEY);
            if (order == null || !order.isArray() || order.isEmpty()) {
                if (settings.containsKey(BLOCK_ORDER_KEY)) {
                    finding("BLOCK_ORDER_FALLBACK", BLOCK_ORDER_KEY, "Die Block-Reihenfolge ist leer oder keine Liste; "
                            + "wie die Website nimmt die Migration die sechs eingebauten Sektionen in Standardreihenfolge.");
                }
                for (int i = 0; i < BUILT_IN.size(); i++) {
                    chosen.put(BUILT_IN.get(i), new Occurrence(i, BUILT_IN.get(i), true));
                }
            } else {
                Set<String> repeated = new HashSet<>();
                for (int i = 0; i < order.size(); i++) {
                    JsonNode entry = order.get(i);
                    JsonNode id = entry.isObject() ? entry.get("id") : null;
                    if (id == null || !id.isString() || id.stringValue().isEmpty()) {
                        finding("BLOCK_INVALID_ENTRY", BLOCK_ORDER_KEY + "[" + i + "]", "Der Eintrag ist kein Objekt mit einer Id und wird übersprungen.");
                        continue;
                    }
                    String blockId = id.stringValue();
                    if (!BUILT_IN.contains(blockId) && !customs.containsKey(blockId)) {
                        finding("BLOCK_UNKNOWN_ID", blockId, "Die Id ist weder eingebaut noch eine benutzerdefinierte Sektion; "
                                + "der Block rendert heute nichts und wird übersprungen.");
                        continue;
                    }
                    Occurrence occurrence = new Occurrence(i, blockId, truthy(entry.get("enabled")));
                    Occurrence before = chosen.get(blockId);
                    if (before == null) {
                        chosen.put(blockId, occurrence);
                        continue;
                    }
                    if (repeated.add(blockId)) {
                        finding("BLOCK_DUPLICATE", blockId, "Die Id steht mehrfach in der Reihenfolge; sie wird einmal übernommen, "
                                + "dort, wo die Website sie zuerst zeigen würde.");
                    }
                    if (!before.enabled() && occurrence.enabled()) {
                        chosen.put(blockId, occurrence);
                    }
                }
            }

            List<Occurrence> placed = new ArrayList<>(chosen.values());
            placed.sort((a, b) -> Integer.compare(a.position(), b.position()));
            List<String> missing = new ArrayList<>(BUILT_IN);
            customs.values().stream().sorted((a, b) -> Integer.compare(a.index(), b.index()))
                    .forEach(custom -> missing.add(custom.node().get("id").stringValue()));
            for (String id : missing) {
                if (!chosen.containsKey(id)) {
                    finding("BLOCK_APPENDED_HIDDEN", id, "Die Sektion fehlt in der Reihenfolge und wird heute nicht gezeigt; "
                            + "sie wird unsichtbar angehängt, ihr Inhalt bleibt erhalten.");
                    placed.add(new Occurrence(placed.size(), id, false));
                }
            }
            return placed;
        }

        /** JavaScript truthiness: that is what {@code blockOrder.filter(b => b.enabled)} applies. */
        private static boolean truthy(JsonNode value) {
            if (value == null || value.isNull() || value.isMissingNode()) {
                return false;
            }
            if (value.isBoolean()) {
                return value.booleanValue();
            }
            if (value.isNumber()) {
                double number = value.doubleValue();
                return number != 0 && !Double.isNaN(number);
            }
            if (value.isString()) {
                return !value.stringValue().isEmpty();
            }
            return true;
        }

        private ObjectNode builtIn(String id, String pageRef, boolean visible) {
            ObjectNode content = NODES.objectNode();
            String sectionId = sectionId(pageRef, id);
            for (Field field : FIELDS.get(id)) {
                String key = "content." + id + "." + field.name();
                if (field.kind() == Kind.TEXT) {
                    content.put(field.name(), text(key));
                } else {
                    JsonNode value = json(key, field.kind());
                    bases.putIfAbsent(key, value);
                    content.set(field.name(), value);
                }
                Route route = routes.computeIfAbsent(key, k -> new Direct(field.kind() == Kind.TEXT, new ArrayList<>()));
                ((Direct) route).targets().add(new Target(pageRef, sectionId, field.name()));
            }
            return section(sectionId, id, "default", visible, id, content);
        }

        private ObjectNode customSection(Custom custom, String id, boolean visible, Map<Integer, Target> targets) {
            ObjectNode content = custom.node().deepCopy();
            content.remove("id");
            JsonNode template = content.remove("template");
            String variant = "text";
            if (template != null) {
                if (template.isString() && (template.stringValue().equals("text") || template.stringValue().equals("cards"))) {
                    variant = template.stringValue();
                } else {
                    finding("CUSTOM_TEMPLATE_UNKNOWN", id, "Die Vorlage ist weder 'text' noch 'cards'; die Website zeigt sie wie 'text'.");
                }
            }
            String sectionId = sectionId(HOME, id);
            targets.put(custom.index(), new Target(HOME, sectionId, null));
            return section(sectionId, "custom", variant, visible, id, content);
        }

        private static ObjectNode section(String id, String type, String variant, boolean visible, String anchor, JsonNode content) {
            ObjectNode section = NODES.objectNode();
            section.put("id", id);
            section.put("type", type);
            section.put("variant", variant);
            section.put("visible", visible);
            section.put("anchor", anchor);
            section.set("content", content);
            return section;
        }

        // ── SEO ───────────────────────────────────────────────────────────────

        private JsonNode seo() {
            ObjectNode seo = NODES.objectNode();
            SEO_TEXT_KEYS.forEach((settingKey, name) -> {
                String value = settings.get(settingKey);
                if (value == null || value.isBlank()) {
                    return;
                }
                int limit = PageService.SEO_TEXT_LIMITS.get(name);
                if (value.length() > limit) {
                    finding("SEO_TRUNCATED", settingKey, "Der Wert ist länger als " + limit + " Zeichen und wird gekürzt.");
                    value = cut(value, limit);
                }
                seo.put(name, value);
            });
            String robots = settings.get(SEO_ROBOTS_KEY);
            if (robots != null && !robots.isBlank()) {
                seo.put("robotsIndex", !robots.trim().equalsIgnoreCase("false"));
            }
            return seo.isEmpty() ? null : seo;
        }

        // ── The blog ──────────────────────────────────────────────────────────

        private Spec blogIndexSpec() {
            String title = text("content.blog.sectionTitle").trim();
            ArrayNode content = NODES.arrayNode();
            content.add(builtIn("blog", BLOG_INDEX, true));

            // The site shows the blog when the flag is absent or reads "true" in any case, nothing else.
            String flag = settings.get(BLOG_FEATURE_KEY);
            boolean featureOn = flag == null || flag.toLowerCase(Locale.ROOT).equals("true");
            if (!featureOn) {
                finding("BLOG_FEATURE_OFF", BLOG_INDEX, "Das Blog ist in den Einstellungen ausgeschaltet; die Blog-Seite wird als Entwurf angelegt.");
            }
            int navPosition = blogNavPosition();
            return new Spec(BLOG_INDEX, BLOG_SLUG, cut(title.isEmpty() ? "Blog" : title, PageService.MAX_TITLE_LENGTH),
                    false, PageType.BLOG_INDEX, navPosition >= 0, Math.max(navPosition, 0), null, content, featureOn);
        }

        /** The place of the first header link that points at the blog, or -1: the header stays a Setting, this only seeds the page's nav entry. */
        private int blogNavPosition() {
            String raw = settings.get(NAV_LINKS_KEY);
            if (raw == null) {
                return -1;
            }
            JsonNode links;
            try {
                links = LEGACY.readTree(raw);
            } catch (JacksonException e) {
                return -1;
            }
            if (links == null || !links.isArray()) {
                return -1;
            }
            for (int i = 0; i < links.size(); i++) {
                JsonNode href = links.get(i).isObject() ? links.get(i).get("href") : null;
                if (href != null && href.isString() && (href.stringValue().trim().equals("#blog") || href.stringValue().trim().equals("/blog"))) {
                    return i;
                }
            }
            return -1;
        }

        private List<Spec> postSpecs() {
            JsonNode all = json(POSTS_KEY, Kind.ARRAY);
            JsonNode posts = all.isArray() ? all : NODES.arrayNode();
            bases.put(POSTS_KEY, posts);

            // The numbers the site uses: BlogDetailPage counts a post's place among the visible ones.
            Map<Integer, Integer> visibleIndex = new HashMap<>();
            List<Integer> published = new ArrayList<>();
            List<Integer> drafts = new ArrayList<>();
            for (int i = 0; i < posts.size(); i++) {
                if (isPublished(posts.get(i))) {
                    visibleIndex.put(i, published.size());
                    published.add(i);
                } else {
                    drafts.add(i);
                }
            }

            Set<String> taken = new HashSet<>(List.of(HOME, BLOG_SLUG));
            Map<Integer, String> slugs = new HashMap<>();
            Map<Integer, Target> targets = new HashMap<>();
            List<Integer> order = new ArrayList<>(published);
            order.addAll(drafts);
            for (int i : order) {
                JsonNode post = posts.get(i);
                if (!post.isObject()) {
                    continue;
                }
                int number = visibleIndex.getOrDefault(i, i);
                String ref = POST_PREFIX + i;
                String base = slugify(titleText(post));
                if (base.isEmpty()) {
                    base = "post-" + number;
                }
                String slug = base;
                if (slug.length() > PageService.MAX_SLUG_LENGTH) {
                    slug = fit(slug, "");
                    finding("SLUG_TRUNCATED", ref, "Der Slug war länger als " + PageService.MAX_SLUG_LENGTH + " Zeichen und wird gekürzt.");
                }
                String candidate = slug;
                for (int suffix = 2; taken.contains(candidate); suffix++) {
                    candidate = fit(slug, "-" + suffix);
                }
                if (!candidate.equals(slug)) {
                    finding("SLUG_COLLISION", ref, "Der Slug '" + slug + "' ist schon vergeben; die Seite bekommt '" + candidate + "'.");
                }
                taken.add(candidate);
                slugs.put(i, candidate);
                targets.put(i, new Target(ref, sectionId(ref, POST_ANCHOR), null));
            }
            routes.put(POSTS_KEY, new Indexed(targets, Set.of("published")));

            List<Spec> specs = new ArrayList<>();
            for (int i = 0; i < posts.size(); i++) {
                JsonNode post = posts.get(i);
                String ref = POST_PREFIX + i;
                if (!post.isObject()) {
                    finding("POST_INVALID", ref, "Der Beitrag ist kein Objekt und wird übersprungen.");
                    continue;
                }
                ObjectNode content = (ObjectNode) post.deepCopy();
                content.remove("published");
                ArrayNode sections = NODES.arrayNode();
                sections.add(section(sectionId(ref, POST_ANCHOR), POST_TYPE, "default", true, POST_ANCHOR, content));
                specs.add(new Spec(ref, slugs.get(i), postTitle(post, ref, visibleIndex.getOrDefault(i, i)), false,
                        PageType.BLOG_POST, false, 0, null, sections, isPublished(post)));
            }
            return specs;
        }

        /** {@code post?.published !== false}: only the boolean false hides a post, on the site as here. */
        private static boolean isPublished(JsonNode post) {
            JsonNode flag = post.isObject() ? post.get("published") : null;
            return !(flag != null && flag.isBoolean() && !flag.booleanValue());
        }

        private static String titleText(JsonNode post) {
            JsonNode title = post.get("title");
            if (title == null) {
                return "";
            }
            return title.isString() ? title.stringValue() : title.isNumber() ? title.asString() : "";
        }

        private String postTitle(JsonNode post, String ref, int number) {
            String title = titleText(post).trim();
            if (title.isEmpty()) {
                finding("POST_TITLE_FALLBACK", ref, "Der Beitrag hat keinen Titel; die Seite heißt 'Beitrag " + number + "'.");
                return "Beitrag " + number;
            }
            if (title.length() > PageService.MAX_TITLE_LENGTH) {
                finding("POST_TITLE_TRUNCATED", ref, "Der Titel ist länger als " + PageService.MAX_TITLE_LENGTH + " Zeichen und wird gekürzt.");
                return cut(title, PageService.MAX_TITLE_LENGTH);
            }
            return title;
        }

        /** {@code base} plus {@code suffix} within the slug limit: the base is cut at a hyphen when that falls inside a word. */
        private static String fit(String base, String suffix) {
            int room = PageService.MAX_SLUG_LENGTH - suffix.length();
            if (base.length() <= room) {
                return base + suffix;
            }
            String cut = base.substring(0, room);
            if (base.charAt(room) != '-' && cut.indexOf('-') >= 0) {
                cut = cut.substring(0, cut.lastIndexOf('-'));
            }
            return EDGE_HYPHENS.matcher(cut).replaceAll("") + suffix;
        }

        /** At most {@code max} characters, never ending in half a surrogate pair. */
        private static String cut(String text, int max) {
            if (text.length() <= max) {
                return text;
            }
            return Character.isHighSurrogate(text.charAt(max - 1)) ? text.substring(0, max - 1) : text.substring(0, max);
        }

        // ── Translations ──────────────────────────────────────────────────────

        /**
         * Carries the {@code content.*} rows of every language but the base into the snapshots of the pages
         * their text now lives on. A row counts as {@code mapped} when it changes a text, {@code identical}
         * when it equals the base text, and {@code unmapped} when no text of the new model corresponds to it.
         * Returns the number of base-language rows (which the site never applies).
         */
        private int translate(Map<String, TreeMap<String, TreeMap<String, String>>> snapshots, Map<String, LanguageStats> stats) {
            int baseRows = 0;
            Map<String, Map<String, String>> byLanguage = new TreeMap<>();
            for (TranslationRow row : rows) {
                if (row.key() == null || row.lang() == null || !row.key().startsWith("content.")) {
                    continue;
                }
                if (row.lang().equals("de")) {
                    baseRows++;
                } else if (!row.key().startsWith("content.header.") && !row.key().startsWith("content.footer.")) {
                    byLanguage.computeIfAbsent(row.lang(), l -> new LinkedHashMap<>()).put(row.key(), row.value());
                }
            }
            byLanguage.forEach((lang, languageRows) -> stats.put(lang, translateLanguage(lang, languageRows, snapshots)));
            return baseRows;
        }

        private LanguageStats translateLanguage(String lang, Map<String, String> languageRows,
                                                Map<String, TreeMap<String, TreeMap<String, String>>> snapshots) {
            int mapped = 0;
            int identical = 0;
            List<String> unmapped = new ArrayList<>();
            Set<String> consumed = new HashSet<>();

            for (Map.Entry<String, Route> root : routes.entrySet()) {
                String key = root.getKey();
                Route route = root.getValue();
                boolean isText = route instanceof Direct direct && direct.text();
                Map<String, String> baseLeaves = isText ? Map.of("", text(key)) : leaves(bases.getOrDefault(key, NODES.arrayNode()));
                Map<String, String> effective = new LinkedHashMap<>();   // path -> the language's value, row key for the report
                Map<String, String> labels = new HashMap<>();
                Set<String> fromWholeRow = new HashSet<>();   // the paths of `effective` that the site takes from the whole row
                boolean broken = false;

                if (languageRows.containsKey(key)) {
                    consumed.add(key);
                    String whole = languageRows.get(key);
                    if (whole == null) {
                        unmapped.add(key);
                    } else if (isText) {
                        effective.put("", whole);
                        labels.put("", key);
                    } else {
                        JsonNode value = parseWhole(whole);
                        if (value == null) {
                            finding("WHOLE_ROW_INVALID", key, "Die ganze Zeile für " + lang + " ist kein gültiges JSON; die Website zeigt "
                                    + "dafür den leeren Standardwert. Sie wird nicht übernommen.");
                            unmapped.add(key);
                            broken = true;
                        } else {
                            Map<String, String> wholeLeaves = leaves(value);
                            wholeLeaves.forEach((path, v) -> {
                                effective.put(path, v);
                                labels.put(path, key + "." + path);
                                fromWholeRow.add(path);
                            });
                            if (!wholeLeaves.keySet().equals(baseLeaves.keySet())) {
                                finding("WHOLE_ROW_DIVERGES", key, "Die ganze Zeile für " + lang + " hat einen anderen Aufbau als der Basistext; "
                                        + "nur die Texte an übereinstimmenden Stellen werden übernommen.");
                            }
                        }
                    }
                    // Leaf rows next to a whole row are never applied by the site.
                    for (String other : languageRows.keySet()) {
                        if (other.startsWith(key + ".")) {
                            consumed.add(other);
                            unmapped.add(other);
                        }
                    }
                } else if (!isText) {
                    for (Map.Entry<String, String> leaf : languageRows.entrySet()) {
                        if (leaf.getKey().startsWith(key + ".")) {
                            consumed.add(leaf.getKey());
                            String path = leaf.getKey().substring(key.length() + 1);
                            if (leaf.getValue() == null) {
                                unmapped.add(leaf.getKey());
                            } else {
                                effective.put(path, leaf.getValue());
                                labels.put(path, leaf.getKey());
                            }
                        }
                    }
                }
                if (broken) {
                    continue;
                }

                for (Map.Entry<String, String> entry : effective.entrySet()) {
                    String path = entry.getKey();
                    String value = entry.getValue();
                    String baseValue = baseLeaves.get(path);
                    if (baseValue == null) {
                        unmapped.add(labels.get(path));
                        if (fromWholeRow.contains(path)) {
                            // The site shows the structure of a whole translated row, so this text is on the site in this
                            // language, and the pages (the base structure plus a text overlay) have no place for it. A leaf
                            // row without a base leaf is not shown by the site, which renders the base structure.
                            finding(TEXT_NOT_CARRIED, labels.get(path) + " (" + lang + ")",
                                    "Der Text steht in der ganzen Zeile für " + lang + " und die Website zeigt ihn, der deutsche Text hat "
                                            + "diese Stelle nicht: die Seiten können ihn nicht übernehmen. Vor dem Umstieg klären.");
                        }
                    } else if (value.equals(baseValue)) {
                        identical++;
                    } else {
                        List<String[]> destinations = destinations(route, path);   // {pageRef, snapshot key}
                        if (destinations.isEmpty()) {
                            unmapped.add(labels.get(path));
                        } else {
                            for (String[] destination : destinations) {
                                snapshots.computeIfAbsent(destination[0], p -> new TreeMap<>())
                                        .computeIfAbsent(lang, l -> new TreeMap<>()).put(destination[1], value);
                            }
                            mapped++;
                        }
                    }
                }
            }

            for (String key : languageRows.keySet()) {
                if (!consumed.contains(key)) {
                    unmapped.add(key);
                }
            }
            return new LanguageStats(mapped, identical, unmapped.stream().sorted().toList());
        }

        private static JsonNode parseWhole(String json) {
            try {
                JsonNode node = LEGACY.readTree(json);
                return node == null || node.isMissingNode() ? null : node;
            } catch (JacksonException e) {
                return null;
            }
        }

        /** The snapshot keys, with their page, a text of a legacy setting ends up under. Empty when it has no home in the new model. */
        private static List<String[]> destinations(Route route, String path) {
            List<String[]> destinations = new ArrayList<>();
            if (route instanceof Direct direct) {
                for (Target target : direct.targets()) {
                    String within = direct.text() ? target.contentName() : target.contentName() + "." + path;
                    destinations.add(new String[]{target.pageRef(), "section." + target.sectionId() + "." + within});
                }
            } else if (route instanceof Indexed indexed) {
                int dot = path.indexOf('.');
                if (dot > 0 && path.substring(0, dot).chars().allMatch(Character::isDigit)) {
                    Target target = indexed.byIndex().get(Integer.parseInt(path.substring(0, dot)));
                    String within = path.substring(dot + 1);
                    if (target != null && !indexed.notContent().contains(within)) {
                        destinations.add(new String[]{target.pageRef(), "section." + target.sectionId() + "." + within});
                    }
                }
            }
            return destinations;
        }

        /** The string leaves of a JSON value by dotted path ({@code items.0.title}), as {@code collectStringLeaves} finds them. */
        private static Map<String, String> leaves(JsonNode root) {
            Map<String, String> leaves = new LinkedHashMap<>();
            collect(root, "", leaves);
            return leaves;
        }

        private static void collect(JsonNode node, String path, Map<String, String> into) {
            if (node.isString()) {
                if (!path.isEmpty()) {
                    into.put(path, node.stringValue());
                }
            } else if (node.isArray()) {
                for (int i = 0; i < node.size(); i++) {
                    collect(node.get(i), path.isEmpty() ? String.valueOf(i) : path + "." + i, into);
                }
            } else if (node.isObject()) {
                node.properties().forEach(e -> collect(e.getValue(), path.isEmpty() ? e.getKey() : path + "." + e.getKey(), into));
            }
        }

        // ── Assembling the pages ──────────────────────────────────────────────

        private MappedPage assemble(Spec spec, TreeMap<String, TreeMap<String, String>> snapshot) {
            String title = repaired(spec.title(), spec.ref() + "/title");
            JsonNode seo = spec.seo() == null ? null : cleaned(spec.seo(), spec.ref() + "/seo");
            JsonNode content = cleaned(spec.content(), spec.ref() + "/content");
            JsonNode translations = null;
            if (snapshot != null && !snapshot.isEmpty()) {
                ObjectNode languages = NODES.objectNode();
                snapshot.forEach((lang, entries) -> {
                    ObjectNode node = NODES.objectNode();
                    entries.forEach((key, value) -> node.put(key, value));
                    languages.set(lang, node);
                });
                translations = cleaned(languages, spec.ref() + "/translations");
            }
            PageDraft draft = new PageDraft(spec.slug(), title, spec.home(), spec.type(), spec.navVisible(), spec.navOrder(),
                    seo, content, translations);
            return new MappedPage(spec.ref(), spec.published(), draft);
        }

        private String repaired(String text, String subject) {
            String repaired = repairText(text);
            if (!repaired.equals(text)) {
                finding("SANITIZED", subject, "Der Text enthielt ein Zeichen, das nicht gespeichert werden kann; es wurde durch U+FFFD ersetzt.");
            }
            return repaired;
        }

        /** A copy of the document that the database can keep (see {@link PageService#storableText}); reports a change. */
        private JsonNode cleaned(JsonNode document, String subject) {
            boolean[] changed = {false};
            JsonNode copy = repair(document, changed);
            if (changed[0]) {
                finding("SANITIZED", subject, "Das Dokument enthielt Zeichen, die nicht gespeichert werden können "
                        + "(U+0000, ein unvollständiges Unicode-Zeichen oder eine Zahl außerhalb des Zahlenbereichs); sie wurden ersetzt.");
            }
            return copy;
        }

        private static JsonNode repair(JsonNode node, boolean[] changed) {
            if (node.isString()) {
                String repaired = repairText(node.stringValue());
                if (!repaired.equals(node.stringValue())) {
                    changed[0] = true;
                    return NODES.stringNode(repaired);
                }
                return node;
            }
            if (node.isFloatingPointNumber() && !Double.isFinite(node.doubleValue())) {
                changed[0] = true;
                return NODES.nullNode();
            }
            if (node.isObject()) {
                ObjectNode copy = NODES.objectNode();
                node.properties().forEach(e -> {
                    String key = repairText(e.getKey());
                    changed[0] |= !key.equals(e.getKey());
                    copy.set(key, repair(e.getValue(), changed));
                });
                return copy;
            }
            if (node.isArray()) {
                ArrayNode copy = NODES.arrayNode();
                node.values().forEach(element -> copy.add(repair(element, changed)));
                return copy;
            }
            return node;
        }

        private static String repairText(String text) {
            if (PageService.storableText(text)) {
                return text;
            }
            StringBuilder out = new StringBuilder(text.length());
            for (int i = 0; i < text.length(); i++) {
                char c = text.charAt(i);
                if (c == '\0' || Character.isLowSurrogate(c)) {
                    out.append('�');
                } else if (Character.isHighSurrogate(c)) {
                    if (i + 1 < text.length() && Character.isLowSurrogate(text.charAt(i + 1))) {
                        out.append(c).append(text.charAt(++i));
                    } else {
                        out.append('�');
                    }
                } else {
                    out.append(c);
                }
            }
            return out.toString();
        }
    }
}
