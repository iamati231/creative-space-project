package de.creativespace.backend.pages;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static de.creativespace.backend.pages.PageTestJson.json;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** {@link SeoHtml} against a shell shaped like CRA's actual build output (#43). */
class SeoHtmlTest {

    private static final String SHELL = "<!DOCTYPE html><html lang=\"de\"><head>"
            + "<meta charset=\"utf-8\"/><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"/>"
            + "<title>Creative Space</title>"
            + "<script defer=\"defer\" src=\"/static/js/main.abc123.js\"></script>"
            + "<link href=\"/static/css/main.abc123.css\" rel=\"stylesheet\">"
            + "</head><body><div id=\"root\"></div></body></html>";

    @Test
    void replacesTitleAndAddsDefaultCanonicalWhenNoSeoIsSet() {
        String out = SeoHtml.render(SHELL, "Kontakt", null, "https://example.test/kontakt");

        assertTrue(out.contains("<title>Kontakt</title>"), out);
        assertFalse(out.contains("Creative Space"), out);
        assertTrue(out.contains("<link rel=\"canonical\" href=\"https://example.test/kontakt\">"), out);
        assertTrue(out.contains("property=\"og:url\" content=\"https://example.test/kontakt\""), out);
        assertFalse(out.contains("name=\"robots\""), out);
        // untouched asset tags
        assertTrue(out.contains("/static/js/main.abc123.js"), out);
        assertTrue(out.contains("/static/css/main.abc123.css"), out);
    }

    @Test
    void stampsEveryFieldAndFallsBackOgDescriptionToDescription() {
        JsonNode seo = json("""
                {"title":"Kontakt | Creative Space","description":"Nimm Kontakt auf.",
                 "keywords":"kontakt, formular","ogTitle":"Kontakt","ogImage":"https://example.test/og.png"}""");

        String out = SeoHtml.render(SHELL, "Kontakt", seo, "https://example.test/kontakt");

        assertTrue(out.contains("<title>Kontakt | Creative Space</title>"), out);
        assertTrue(out.contains("name=\"description\" content=\"Nimm Kontakt auf.\""), out);
        assertTrue(out.contains("name=\"keywords\" content=\"kontakt, formular\""), out);
        assertTrue(out.contains("property=\"og:title\" content=\"Kontakt\""), out);
        assertTrue(out.contains("property=\"og:description\" content=\"Nimm Kontakt auf.\""), out);
        assertTrue(out.contains("property=\"og:image\" content=\"https://example.test/og.png\""), out);
    }

    @Test
    void canonicalOverrideWinsOverDefault() {
        JsonNode seo = json("{\"canonicalUrl\":\"https://example.test/custom\"}");

        String out = SeoHtml.render(SHELL, "Kontakt", seo, "https://example.test/kontakt");

        assertTrue(out.contains("href=\"https://example.test/custom\""), out);
        assertFalse(out.contains("https://example.test/kontakt"), out);
    }

    @Test
    void explicitRobotsIndexFalseAddsNoindex() {
        JsonNode seo = json("{\"robotsIndex\":false}");

        String out = SeoHtml.render(SHELL, "Kontakt", seo, "https://example.test/kontakt");

        assertTrue(out.contains("<meta name=\"robots\" content=\"noindex\">"), out);
    }

    @Test
    void robotsIndexTrueOrAbsentAddsNoRobotsTag() {
        assertFalse(SeoHtml.render(SHELL, "Kontakt", json("{\"robotsIndex\":true}"), "https://example.test/kontakt")
                .contains("name=\"robots\""));
        assertFalse(SeoHtml.render(SHELL, "Kontakt", null, "https://example.test/kontakt")
                .contains("name=\"robots\""));
    }

    @Test
    void escapesHtmlInEveryStampedValue() {
        JsonNode seo = json("{\"description\":\"<script>alert(1)</script> & \\\"quoted\\\"\"}");

        String out = SeoHtml.render(SHELL, "<b>Kontakt</b>", seo, "https://example.test/kontakt");

        assertFalse(out.contains("<script>alert(1)</script>"), out);
        assertTrue(out.contains("&lt;script&gt;"), out);
        assertTrue(out.contains("&lt;b&gt;Kontakt&lt;/b&gt;"), out);
    }

    @Test
    void returnsNullWhenShellHasNoTitleToReplace() {
        String shellWithoutTitle = "<html><head></head><body></body></html>";
        assertNull(SeoHtml.render(shellWithoutTitle, "Kontakt", null, "https://example.test/kontakt"));
    }

    @Test
    void returnsNullWhenShellHasNoClosingHead() {
        String shellWithoutHeadClose = "<html><head><title>Creative Space</title><body></body></html>";
        assertNull(SeoHtml.render(shellWithoutHeadClose, "Kontakt", null, "https://example.test/kontakt"));
    }
}
