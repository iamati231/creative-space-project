package de.creativespace.backend.pages;

import de.creativespace.backend.pages.LegacyContentMapper.Finding;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The URLs of the pages that are stored (#83), for the report of the migration. Every page write refuses a URL that may not
 * be used, but a page can hold one that was stored before: the migration copies what the Settings hold, and a page created
 * before the rule is still there. They are reported here and nothing is changed or deleted, whatever the page.
 * <p>
 * A revision a page points at (its draft, its published revision) is {@link #UNSAFE_URL}: the site serves it or an editor
 * opens it, and the cutover gate holds back until it is fixed. A revision that is only history is
 * {@link #UNSAFE_URL_IN_HISTORY}: it is never served and a restore refuses it, so it is reported and does not hold anything
 * back. The revisions are read one row at a time, so the size of the history does not decide the memory this needs.
 */
@Component
class PageUrlAudit {

    /** A revision a page points at holds a URL that may not be used. */
    static final String UNSAFE_URL = "URL_VIOLATION";
    /** A revision that is only history does. */
    static final String UNSAFE_URL_IN_HISTORY = "URL_VIOLATION_IN_HISTORY";

    /** Per revision, and revisions per page: the first ones are enough to find what is wrong. */
    private static final int PROBLEMS_SHOWN = 3;
    private static final int REVISIONS_SHOWN = 3;
    private static final int FETCH_SIZE = 100;

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static final String PAGES = "SELECT p.id, p.legacy_ref, p.draft_revision_id, p.published_revision_id, COALESCE(d.slug, v.slug) "
            + "FROM pages p LEFT JOIN page_revisions d ON d.id = p.draft_revision_id LEFT JOIN page_revisions v ON v.id = p.published_revision_id "
            + "ORDER BY p.id";
    private static final String REVISIONS = "SELECT id, page_id, seo::text, content::text, translations_snapshot::text "
            + "FROM page_revisions ORDER BY page_id, id DESC";

    private record StoredPage(String name, Long draftId, Long publishedId) {

        /** The draft and the published revision are one row until an editor saves: then they are told apart. */
        String subject(long revisionId) {
            boolean separate = publishedId != null && !publishedId.equals(draftId);
            if (!separate) {
                return name;
            }
            return name + (publishedId == revisionId ? " (veröffentlicht)" : " (Entwurf)");
        }

        boolean isCurrent(long revisionId) {
            return Long.valueOf(revisionId).equals(draftId) || Long.valueOf(revisionId).equals(publishedId);
        }
    }

    private final JdbcTemplate jdbc;

    PageUrlAudit(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * The findings for every stored page, the mirror of the Settings migration and the pages of the editors alike: first the
     * current revisions, then the history. Reads what the caller's transaction sees; a caller that has written through JPA
     * flushes first.
     */
    List<Finding> findings() {
        Map<Long, StoredPage> pages = new HashMap<>();
        jdbc.query(PAGES, rs -> {
            String legacyRef = rs.getString(2);
            String slug = rs.getString(5);
            String name = legacyRef != null ? legacyRef : "Seite " + rs.getLong(1) + (slug == null ? "" : " (" + slug + ")");
            pages.put(rs.getLong(1), new StoredPage(name, (Long) rs.getObject(3), (Long) rs.getObject(4)));
        });

        List<Finding> current = new ArrayList<>();
        Map<Long, List<String>> history = new LinkedHashMap<>();
        jdbc.query(con -> {
            var statement = con.prepareStatement(REVISIONS);
            statement.setFetchSize(FETCH_SIZE);
            return statement;
        }, (ResultSet rs) -> {
            long id = rs.getLong(1);
            long pageId = rs.getLong(2);
            List<PageUrls.Problem> problems = PageUrls.problems(parse(rs.getString(3)), parse(rs.getString(4)), parse(rs.getString(5)));
            StoredPage page = pages.get(pageId);
            if (problems.isEmpty() || page == null) {
                return;
            }
            if (page.isCurrent(id)) {
                current.add(new Finding(UNSAFE_URL, page.subject(id), described(problems)));
            } else {
                history.computeIfAbsent(pageId, key -> new ArrayList<>()).add("Revision " + id + ": " + described(problems));
            }
        });

        List<Finding> findings = new ArrayList<>(current);
        history.forEach((pageId, revisions) -> findings.add(new Finding(UNSAFE_URL_IN_HISTORY, pages.get(pageId).name(),
                shown(revisions, REVISIONS_SHOWN, "Revisionen"))));
        return findings;
    }

    private static String described(List<PageUrls.Problem> problems) {
        return shown(problems.stream().map(PageUrls.Problem::message).toList(), PROBLEMS_SHOWN, "Stellen");
    }

    private static String shown(List<String> items, int limit, String plural) {
        return items.size() <= limit ? String.join("; ", items)
                : String.join("; ", items.subList(0, limit)) + "; … und " + (items.size() - limit) + " weitere " + plural;
    }

    private static JsonNode parse(String json) {
        return json == null ? null : JSON.readTree(json);
    }
}
