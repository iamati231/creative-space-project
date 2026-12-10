package de.creativespace.backend.pages;

import de.creativespace.backend.common.UrlSafety;
import de.creativespace.backend.pages.PageService.PageValidationException;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.List;

/**
 * The URLs of a page revision (#83). A revision holds three documents the site renders: the sections ({@code content}), the
 * SEO fields and the translation snapshot. A {@code javascript:} link in any of them runs in the site's origin when a visitor
 * clicks it, so every write that makes a revision current (create, save a draft, publish, restore, import) refuses one, and
 * names where it is. What a URL may be is {@link UrlSafety}'s business, shared with the Settings and the frontend.
 */
final class PageUrls {

    static final String CONTENT = "content";
    static final String SEO = "seo";
    static final String TRANSLATIONS = "translationsSnapshot";

    /** A URL that may not be used, and the document it is in. */
    record Problem(String document, UrlSafety.Violation violation) {

        /** {@code Ungültige URL in 'content' bei /0/content/buttons/primary/href: das Schema 'javascript:' ist hier nicht erlaubt ...} */
        String message() {
            return UrlSafety.firstError(document, List.of(violation));
        }
    }

    private PageUrls() {}

    /** Every URL of the revision that may not be used: first the sections, then the SEO fields, then the translations. */
    static List<Problem> problems(JsonNode seo, JsonNode content, JsonNode translations) {
        List<Problem> found = new ArrayList<>();
        add(found, CONTENT, content);
        add(found, SEO, seo);
        add(found, TRANSLATIONS, translations);
        return found;
    }

    /** @throws PageValidationException (400) naming the first URL that may not be used and where it is */
    static void require(JsonNode seo, JsonNode content, JsonNode translations) {
        List<Problem> found = problems(seo, content, translations);
        if (!found.isEmpty()) {
            throw new PageValidationException(found.get(0).message());
        }
    }

    private static void add(List<Problem> found, String document, JsonNode value) {
        UrlSafety.inDocument(value).forEach(violation -> found.add(new Problem(document, violation)));
    }
}
