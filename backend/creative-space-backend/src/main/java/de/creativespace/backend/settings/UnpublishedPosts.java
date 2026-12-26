package de.creativespace.backend.settings;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Keeps unpublished blog posts off the public endpoints (#33). The site stores all posts as one JSON array
 * in {@code content.blog.posts} and hides the ones with {@code published:false} in the browser, so
 * {@code /api/public/content} and {@code /api/public/translations/{lang}} handed every draft (title, excerpt,
 * full text, in every language) to anyone who asked.
 * <p>
 * A hidden post stays in the array as {@code {"published":false}}: the translation keys count positions
 * ({@code content.blog.posts.2.title}) and the site filters on {@code post?.published !== false}, so the
 * visible posts keep their numbers and the site looks the same. A post is hidden when the German original
 * says {@code published:false} (what the Blog manager writes, and what the page migration follows), or when
 * the language's own whole-row translation does. Only the boolean {@code false} hides, exactly as on the site.
 * The rows of a hidden post, and the Blog manager's scratch rows ({@code content.blog.posts.draft.*}, written
 * while a post is being translated), are not served at all. A whole row that is not a post array shows no
 * posts on the site, so it is served as {@code []}.
 */
public final class UnpublishedPosts {

    public static final String POSTS_KEY = "content.blog.posts";

    /** The keys a whole post list is stored under in a language: the settings key, or its leaf path. */
    private static final Set<String> WHOLE_ROWS = Set.of(POSTS_KEY, "blog.posts");

    private static final Pattern SCRATCH_ROW = Pattern.compile("^(?:content\\.)?blog\\.posts\\.draft(?:\\..*)?$");
    private static final Pattern POST_ROW = Pattern.compile("^(?:content\\.)?blog\\.posts\\.(\\d{1,9})(?:\\..*)?$");

    /** Like {@code JSON.parse}: text after the value is an error. */
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    private static final JsonNodeFactory NODES = JsonNodeFactory.instance;
    private static final JsonNode TOMBSTONE = NODES.objectNode().put("published", false);

    private UnpublishedPosts() {}

    /**
     * Whether the list still shows a post of this title and none of that title is unpublished. A title is what tells a post
     * from the others: a position shifts when an earlier post is deleted.
     * <p>
     * shortcut: posts of one title count as one: an unpublished one hides the published one too, and deleting one of them
     * keeps its mirror page public until the next migration run; compare more of the post if titles ever repeat.
     */
    public static boolean publishes(String postsJson, JsonNode title) {
        JsonNode posts = parse(postsJson);
        if (posts == null || !posts.isArray()) {
            return false;
        }
        boolean found = false;
        for (JsonNode post : posts) {
            if (post.isObject() && Objects.equals(post.get("title"), title)) {
                if (isUnpublished(post)) {
                    return false;
                }
                found = true;
            }
        }
        return found;
    }

    /** The positions the German original marks as unpublished. */
    public static Set<Integer> hiddenIn(String postsJson) {
        Set<Integer> hidden = new HashSet<>();
        JsonNode posts = parse(postsJson);
        if (posts != null && posts.isArray()) {
            for (int i = 0; i < posts.size(); i++) {
                if (isUnpublished(posts.get(i))) {
                    hidden.add(i);
                }
            }
        }
        return hidden;
    }

    /**
     * A post list for the public: every hidden post reduced to {@code {"published":false}}. A value that is
     * not a post array comes back as {@code []}; a list with nothing to hide comes back as the same string.
     */
    public static String redact(String postsJson, Set<Integer> hidden) {
        JsonNode parsed = parse(postsJson);
        if (parsed == null || !parsed.isArray()) {
            return "[]";
        }
        ArrayNode posts = (ArrayNode) parsed;
        boolean changed = false;
        for (int i = 0; i < posts.size(); i++) {
            JsonNode post = posts.get(i);
            if ((hidden.contains(i) || isUnpublished(post)) && !TOMBSTONE.equals(post)) {
                posts.set(i, TOMBSTONE.deepCopy());
                changed = true;
            }
        }
        return changed ? posts.toString() : postsJson;
    }

    /**
     * The translation rows of one language for the public: the rows of hidden posts and the scratch rows are
     * dropped, a whole post list loses the text of its hidden posts. {@code basePostsJson} is the German original.
     */
    public static Map<String, String> redactTranslations(Map<String, String> rows, String basePostsJson) {
        Set<Integer> hidden = hiddenIn(basePostsJson);
        for (String key : WHOLE_ROWS) {
            if (rows.containsKey(key)) {
                hidden.addAll(hiddenIn(rows.get(key)));
            }
        }
        Map<String, String> served = new LinkedHashMap<>();
        for (Map.Entry<String, String> row : rows.entrySet()) {
            String key = row.getKey();
            if (SCRATCH_ROW.matcher(key).matches()) {
                continue;
            }
            Matcher post = POST_ROW.matcher(key);
            if (post.matches() && hidden.contains(Integer.parseInt(post.group(1)))) {
                continue;
            }
            served.put(key, WHOLE_ROWS.contains(key) ? redact(row.getValue(), hidden) : row.getValue());
        }
        return served;
    }

    /** Hidden means the boolean false and nothing else ({@code post?.published !== false} on the site). */
    private static boolean isUnpublished(JsonNode post) {
        JsonNode flag = post.isObject() ? post.get("published") : null;
        return flag != null && flag.isBoolean() && !flag.booleanValue();
    }

    private static JsonNode parse(String json) {
        if (json == null) {
            return null;
        }
        try {
            return JSON.readTree(json);
        } catch (JacksonException e) {
            return null;
        }
    }
}
