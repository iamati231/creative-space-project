package de.creativespace.backend.pages;

import org.springframework.web.util.HtmlUtils;
import tools.jackson.databind.JsonNode;

/**
 * Stamps a page's SEO fields (#43) into the frontend's built index.html: title, description, Open
 * Graph tags, canonical link, and a noindex robots tag when the page opts out. Pure string work, no
 * HTML parser - the shell's &lt;head&gt; always has exactly one &lt;title&gt;...&lt;/title&gt; and one
 * &lt;/head&gt; (CRA's HtmlWebpackPlugin), so slicing on those markers is simpler and safer than
 * driving a parser for a document this project already controls byte-for-byte.
 */
final class SeoHtml {

    private SeoHtml() {}

    /** @return the shell with per-page tags stamped in, or null if it has no title to replace (caller falls back) */
    static String render(String shell, String pageTitle, JsonNode seo, String defaultCanonical) {
        int titleStart = shell.indexOf("<title>");
        int titleEnd = titleStart < 0 ? -1 : shell.indexOf("</title>", titleStart);
        int headClose = titleEnd < 0 ? -1 : shell.indexOf("</head>", titleEnd);
        if (headClose < 0) {
            return null;
        }

        String title = text(seo, "title", pageTitle);
        String description = text(seo, "description", null);
        String canonical = text(seo, "canonicalUrl", defaultCanonical);

        StringBuilder tags = new StringBuilder();
        appendMeta(tags, "name", "description", description);
        appendMeta(tags, "name", "keywords", text(seo, "keywords", null));
        appendMeta(tags, "property", "og:title", text(seo, "ogTitle", title));
        appendMeta(tags, "property", "og:description", text(seo, "ogDescription", description));
        appendMeta(tags, "property", "og:image", text(seo, "ogImage", null));
        appendMeta(tags, "property", "og:url", canonical);
        if (canonical != null) {
            tags.append("<link rel=\"canonical\" href=\"").append(HtmlUtils.htmlEscape(canonical)).append("\">\n");
        }
        if (isExplicitlyFalse(seo, "robotsIndex")) {
            tags.append("<meta name=\"robots\" content=\"noindex\">\n");
        }

        return shell.substring(0, titleStart)
                + "<title>" + HtmlUtils.htmlEscape(title) + "</title>\n"
                + shell.substring(titleEnd + "</title>".length(), headClose)
                + tags
                + shell.substring(headClose);
    }

    private static String text(JsonNode seo, String key, String fallback) {
        if (seo == null) {
            return fallback;
        }
        JsonNode value = seo.get(key);
        if (value == null || !value.isString() || value.stringValue().isBlank()) {
            return fallback;
        }
        return value.stringValue();
    }

    private static boolean isExplicitlyFalse(JsonNode seo, String key) {
        if (seo == null) {
            return false;
        }
        JsonNode value = seo.get(key);
        return value != null && value.isBoolean() && !value.booleanValue();
    }

    private static void appendMeta(StringBuilder tags, String attribute, String name, String content) {
        if (content == null) {
            return;
        }
        tags.append("<meta ").append(attribute).append("=\"").append(name).append("\" content=\"")
                .append(HtmlUtils.htmlEscape(content)).append("\">\n");
    }
}
