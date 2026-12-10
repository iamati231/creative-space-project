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
 * What the stored pages hold that a page write would refuse today, for the report of the migration: sections that break the
 * section schema (#34) and URLs that may not be used (#83). Every write checks both, but a page can hold what was stored
 * before: the migration copies what the Settings hold, a page was written before a rule existed, and an import takes the
 * history of a backup as it is. They are reported here and nothing is changed or deleted, whatever the page; the page is
 * judged by what it holds, never by whether it has a {@code legacy_ref}.
 * <p>
 * A revision a page points at (its draft, its published revision) is {@link #SCHEMA_VIOLATION} or {@link #UNSAFE_URL}: the
 * site serves it or an editor opens it, and the cutover gate holds back until it is fixed. A revision that is only history is
 * {@link #SCHEMA_VIOLATION_IN_HISTORY} or {@link #UNSAFE_URL_IN_HISTORY}, one finding per page and rule: it is never served and
 * a restore checks it again before it becomes a draft, so it is reported and does not hold anything back.
 * <p>
 * shortcut: every revision is read and checked at every start and every verify (linear in the stored JSON, one row at a time; per
 * page and rule only the first three violating revisions are kept as text and the rest are counted, so the memory
 * does not grow with the history); fine for the pages of a site, upgrade to checking only the revisions newer than the last
 * clean audit when a history gets big enough to be felt at startup.
 */
@Component
class PageContentAudit {

    /** A revision a page points at breaks the section schema. */
    static final String SCHEMA_VIOLATION = "SCHEMA_VIOLATION";
    /** A revision that is only history does. */
    static final String SCHEMA_VIOLATION_IN_HISTORY = "SCHEMA_VIOLATION_IN_HISTORY";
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

    /**
     * The old revisions of one page that break one rule: the first ones are kept as text and the rest are only counted, so what
     * the audit holds per page and rule stays the same however long the history is.
     */
    static final class History {

        private final List<String> kept = new ArrayList<>(REVISIONS_SHOWN);
        private int total;

        void add(long revisionId, String problems) {
            total++;
            if (kept.size() < REVISIONS_SHOWN) {
                kept.add("Revision " + revisionId + ": " + problems);
            }
        }

        /** How many revisions are held as text. */
        int kept() {
            return kept.size();
        }

        /** How many revisions were found, held or not. */
        int total() {
            return total;
        }

        String message() {
            return shown(kept, total, "Revisionen");
        }
    }

    /** What one rule found: a revision a page points at is a finding of its own, the old ones are one finding per page. */
    private static final class Rule {

        private final String currentCode;
        private final String historyCode;
        private final List<Finding> current = new ArrayList<>();
        private final Map<Long, History> history = new LinkedHashMap<>();

        Rule(String currentCode, String historyCode) {
            this.currentCode = currentCode;
            this.historyCode = historyCode;
        }

        void found(long pageId, StoredPage page, long revisionId, String problems) {
            if (page.isCurrent(revisionId)) {
                current.add(new Finding(currentCode, page.subject(revisionId), problems));
            } else {
                history.computeIfAbsent(pageId, id -> new History()).add(revisionId, problems);
            }
        }

        List<Finding> historyFindings(Map<Long, StoredPage> pages) {
            return history.entrySet().stream()
                    .map(entry -> new Finding(historyCode, pages.get(entry.getKey()).name(), entry.getValue().message()))
                    .toList();
        }
    }

    private final JdbcTemplate jdbc;

    PageContentAudit(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * The findings for every stored page, the mirror of the Settings migration and the pages of the editors alike: first the
     * current revisions (the schema, then the URLs), then the history. Reads what the caller's transaction sees; a caller that has
     * written through JPA flushes first.
     */
    List<Finding> findings() {
        Map<Long, StoredPage> pages = new HashMap<>();
        jdbc.query(PAGES, rs -> {
            String legacyRef = rs.getString(2);
            String slug = rs.getString(5);
            String name = legacyRef != null ? legacyRef : "Seite " + rs.getLong(1) + (slug == null ? "" : " (" + slug + ")");
            pages.put(rs.getLong(1), new StoredPage(name, (Long) rs.getObject(3), (Long) rs.getObject(4)));
        });

        SectionSchemaValidator schema = SectionSchemaValidator.shared();
        Rule schemaRule = new Rule(SCHEMA_VIOLATION, SCHEMA_VIOLATION_IN_HISTORY);
        Rule urlRule = new Rule(UNSAFE_URL, UNSAFE_URL_IN_HISTORY);
        jdbc.query(con -> {
            var statement = con.prepareStatement(REVISIONS);
            statement.setFetchSize(FETCH_SIZE);
            return statement;
        }, (ResultSet rs) -> {
            long id = rs.getLong(1);
            long pageId = rs.getLong(2);
            StoredPage page = pages.get(pageId);
            if (page == null) {
                return;
            }
            JsonNode content = parse(rs.getString(4));
            List<String> schemaProblems = schema.violations(content, PROBLEMS_SHOWN);
            if (!schemaProblems.isEmpty()) {
                schemaRule.found(pageId, page, id, String.join("; ", schemaProblems));
            }
            List<PageUrls.Problem> urlProblems = PageUrls.problems(parse(rs.getString(3)), content, parse(rs.getString(5)));
            if (!urlProblems.isEmpty()) {
                List<String> places = urlProblems.stream().limit(PROBLEMS_SHOWN).map(PageUrls.Problem::message).toList();
                urlRule.found(pageId, page, id, shown(places, urlProblems.size(), "Stellen"));
            }
        });

        List<Finding> findings = new ArrayList<>(schemaRule.current);
        findings.addAll(urlRule.current);
        findings.addAll(schemaRule.historyFindings(pages));
        findings.addAll(urlRule.historyFindings(pages));
        return findings;
    }

    /** The items that were kept, and how many more there were of them in all. */
    private static String shown(List<String> kept, int total, String plural) {
        return total <= kept.size() ? String.join("; ", kept)
                : String.join("; ", kept) + "; … und " + (total - kept.size()) + " weitere " + plural;
    }

    private static JsonNode parse(String json) {
        return json == null ? null : JSON.readTree(json);
    }
}
