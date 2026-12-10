package de.creativespace.backend.pages;

import de.creativespace.backend.audit.AuditLogService;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageValidationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

import java.sql.Types;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Export and import of the page tables (#33): the way back after the cutover. Content that is created in the
 * new CMS exists nowhere else, so before a rollback it is exported, and after the fix it is imported again.
 * <p>
 * The export is one JSON document ({@code formatVersion}, all pages with their ids, pointers, {@code legacyRef}
 * and timestamps, all revisions with their documents). The import restores it in one transaction with the same
 * ids (so links and the pointers stay valid), puts the id sequences behind the highest id, and either refuses a
 * database that already has pages or, with {@code replace}, empties the tables first. The document is checked
 * completely before the first write, with the rules a page write follows ({@link PageService#validated}) and the
 * invariants the tables keep (pointers, the published slug, one home page); a document that is not a consistent
 * export changes nothing. The two rules about what the sections say (the section schema, the URLs) apply to the
 * revisions the pages point at; the ones that are only history are taken over as they are.
 * <p>
 * Plain JDBC on purpose: the entities take their ids from the database, and a copy of the rows needs none of
 * the page rules. The tables are locked in {@code EXCLUSIVE} mode as the first statement: readers (the public
 * site) are not blocked, every writer waits. {@code SHARE ROW EXCLUSIVE} would not do: it does not conflict
 * with the row lock an editor's save holds (SELECT ... FOR UPDATE), so that save and this import could wait for
 * each other's locks (a deadlock); {@code EXCLUSIVE} makes the import wait for the save instead.
 */
@Service
public class PagesTransfer {

    public static final int FORMAT_VERSION = 1;

    /** The document is not a consistent export: nothing was changed. */
    public static class ImportRejectedException extends RuntimeException {
        ImportRejectedException(String message) {
            super(message);
        }

    }

    /** The page tables are not empty and {@code replace} was not asked for: nothing was changed. */
    public static class ImportRefusedException extends RuntimeException {
        ImportRefusedException(String message) {
            super(message);
        }
    }

    public record ImportResult(int pages, int revisions, boolean replaced) {}

    private record PageRow(long id, String legacyRef, long version, Long draftRevisionId, Long publishedRevisionId,
                           LocalDateTime publishedAt, String activeSlug, boolean activeIsHome,
                           LocalDateTime createdAt, LocalDateTime updatedAt) {}

    private record RevisionRow(long id, long pageId, PageDraft draft, LocalDateTime createdAt) {}

    private record Parsed(List<PageRow> pages, List<RevisionRow> revisions) {}

    private static final Set<String> DOCUMENT_FIELDS = Set.of("formatVersion", "pages", "revisions");
    private static final Set<String> PAGE_FIELDS = Set.of("id", "legacyRef", "version", "draftRevisionId",
            "publishedRevisionId", "publishedAt", "activeSlug", "activeIsHome", "createdAt", "updatedAt");
    private static final Set<String> REVISION_FIELDS = Set.of("id", "pageId", "slug", "title", "home", "pageType",
            "navVisible", "navOrder", "seo", "content", "translationsSnapshot", "createdAt");

    private static final JsonMapper JSONB = JsonMapper.builder().build();

    private static final String INSERT_PAGE = "INSERT INTO pages (id, draft_revision_id, published_revision_id, published_at, "
            + "active_slug, active_is_home, legacy_ref, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
    private static final String INSERT_REVISION = "INSERT INTO page_revisions (id, page_id, slug, title, is_home, page_type, "
            + "nav_visible, nav_order, seo, content, translations_snapshot, created_at) "
            + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?::jsonb, ?)";

    private final JdbcTemplate jdbc;
    private final AuditLogService auditLogService;

    public PagesTransfer(JdbcTemplate jdbc, AuditLogService auditLogService) {
        this.jdbc = jdbc;
        this.auditLogService = auditLogService;
    }

    // ── Export ────────────────────────────────────────────────────────────────

    /** Both tables in full, from one snapshot (a publish between the two reads cannot leave a pointer without its revision). */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public JsonNode export() {
        ObjectNode document = JsonNodeFactory.instance.objectNode();
        document.put("formatVersion", FORMAT_VERSION);

        ArrayNode pages = document.putArray("pages");
        jdbc.query("SELECT id, legacy_ref, version, draft_revision_id, published_revision_id, published_at, active_slug, "
                + "active_is_home, created_at, updated_at FROM pages ORDER BY id", rs -> {
            ObjectNode page = pages.addObject();
            page.put("id", rs.getLong("id"));
            page.put("legacyRef", rs.getString("legacy_ref"));
            page.put("version", rs.getLong("version"));
            page.put("draftRevisionId", rs.getObject("draft_revision_id", Long.class));
            page.put("publishedRevisionId", rs.getObject("published_revision_id", Long.class));
            page.put("publishedAt", timestamp(rs.getObject("published_at", LocalDateTime.class)));
            page.put("activeSlug", rs.getString("active_slug"));
            page.put("activeIsHome", rs.getBoolean("active_is_home"));
            page.put("createdAt", timestamp(rs.getObject("created_at", LocalDateTime.class)));
            page.put("updatedAt", timestamp(rs.getObject("updated_at", LocalDateTime.class)));
        });

        ArrayNode revisions = document.putArray("revisions");
        jdbc.query("SELECT id, page_id, slug, title, is_home, page_type, nav_visible, nav_order, seo::text AS seo, "
                + "content::text AS content, translations_snapshot::text AS snapshot, created_at FROM page_revisions ORDER BY id", rs -> {
            ObjectNode revision = revisions.addObject();
            revision.put("id", rs.getLong("id"));
            revision.put("pageId", rs.getLong("page_id"));
            revision.put("slug", rs.getString("slug"));
            revision.put("title", rs.getString("title"));
            revision.put("home", rs.getBoolean("is_home"));
            revision.put("pageType", rs.getString("page_type"));
            revision.put("navVisible", rs.getBoolean("nav_visible"));
            revision.put("navOrder", rs.getInt("nav_order"));
            revision.set("seo", document(rs.getString("seo")));
            revision.set("content", document(rs.getString("content")));
            revision.set("translationsSnapshot", document(rs.getString("snapshot")));
            revision.put("createdAt", timestamp(rs.getObject("created_at", LocalDateTime.class)));
        });
        return document;
    }

    private static String timestamp(LocalDateTime value) {
        return value == null ? null : value.toString();
    }

    private static JsonNode document(String jsonb) {
        return jsonb == null ? JsonNodeFactory.instance.nullNode() : JSONB.readTree(jsonb);
    }

    // ── Import ────────────────────────────────────────────────────────────────

    /**
     * Restores an export. Without {@code replace} the page tables must be empty; with it they are emptied first
     * (every page and revision there now is gone: that is what "restore the export" means).
     *
     * @throws ImportRejectedException the document is not a consistent export (nothing changed)
     * @throws ImportRefusedException  the tables are not empty and {@code replace} is false (nothing changed)
     */
    @Transactional
    public ImportResult importDocument(JsonNode document, boolean replace) {
        Parsed parsed = parse(document);

        // First statement of the transaction (see the class comment for why EXCLUSIVE).
        jdbc.execute("LOCK TABLE pages, page_revisions IN EXCLUSIVE MODE");
        Long existing = jdbc.queryForObject("SELECT count(*) FROM pages", Long.class);
        if (existing != null && existing > 0) {
            if (!replace) {
                throw new ImportRefusedException("Die Seiten-Tabellen sind nicht leer (" + existing + " Seiten). "
                        + "Mit mode=REPLACE werden sie vor dem Import geleert.");
            }
            // revisions first: a revision references its page (the pages' pointer FKs are deferred)
            jdbc.update("DELETE FROM page_revisions");
            jdbc.update("DELETE FROM pages");
        }

        jdbc.batchUpdate(INSERT_PAGE, parsed.pages(), 500, (ps, page) -> {
            ps.setLong(1, page.id());
            nullableLong(ps, 2, page.draftRevisionId());
            nullableLong(ps, 3, page.publishedRevisionId());
            ps.setObject(4, page.publishedAt(), Types.TIMESTAMP);
            ps.setString(5, page.activeSlug());
            ps.setBoolean(6, page.activeIsHome());
            ps.setString(7, page.legacyRef());
            ps.setLong(8, page.version());
            ps.setObject(9, page.createdAt(), Types.TIMESTAMP);
            ps.setObject(10, page.updatedAt(), Types.TIMESTAMP);
        });
        jdbc.batchUpdate(INSERT_REVISION, parsed.revisions(), 200, (ps, revision) -> {
            PageDraft draft = revision.draft();
            ps.setLong(1, revision.id());
            ps.setLong(2, revision.pageId());
            ps.setString(3, draft.slug());
            ps.setString(4, draft.title());
            ps.setBoolean(5, draft.home());
            ps.setString(6, draft.type().name());
            ps.setBoolean(7, draft.navVisible());
            ps.setInt(8, draft.navOrder());
            ps.setString(9, draft.seo() == null ? null : draft.seo().toString());
            ps.setString(10, draft.content().toString());
            ps.setString(11, draft.translationsSnapshot() == null ? null : draft.translationsSnapshot().toString());
            ps.setObject(12, revision.createdAt(), Types.TIMESTAMP);
        });

        // the rows carry their ids, so the sequences must continue behind the highest one
        jdbc.queryForObject("SELECT setval(pg_get_serial_sequence('pages', 'id'), COALESCE((SELECT max(id) FROM pages), 0) + 1, false)", Long.class);
        jdbc.queryForObject("SELECT setval(pg_get_serial_sequence('page_revisions', 'id'), COALESCE((SELECT max(id) FROM page_revisions), 0) + 1, false)", Long.class);

        auditLogService.log("PAGES_IMPORT", "PAGE", "all", parsed.pages().size() + " Seiten, " + parsed.revisions().size()
                + " Revisionen " + (replace ? "ersetzend " : "") + "importiert");
        return new ImportResult(parsed.pages().size(), parsed.revisions().size(), replace);
    }

    private static void nullableLong(java.sql.PreparedStatement ps, int index, Long value) throws java.sql.SQLException {
        if (value == null) {
            ps.setNull(index, Types.BIGINT);
        } else {
            ps.setLong(index, value);
        }
    }

    // ── Checking a document (no database access) ──────────────────────────────

    private static Parsed parse(JsonNode document) {
        if (document == null || !document.isObject()) {
            throw reject("Das Dokument ist kein Export (ein JSON-Objekt wird erwartet).");
        }
        onlyKnownFields(document, DOCUMENT_FIELDS, "Dokument");
        JsonNode version = document.get("formatVersion");
        if (version == null || !version.isIntegralNumber() || version.longValue() != FORMAT_VERSION) {
            throw reject("Unbekanntes Exportformat: formatVersion muss " + FORMAT_VERSION + " sein.");
        }
        JsonNode pageNodes = document.get("pages");
        JsonNode revisionNodes = document.get("revisions");
        if (pageNodes == null || !pageNodes.isArray() || revisionNodes == null || !revisionNodes.isArray()) {
            throw reject("'pages' und 'revisions' müssen JSON-Arrays sein.");
        }

        List<PageRow> pages = new ArrayList<>();
        for (int i = 0; i < pageNodes.size(); i++) {
            pages.add(pageRow(pageNodes.get(i), "pages[" + i + "]"));
        }
        // What a page points at is current: the site serves it or an editor opens it, so the import checks it like any write.
        // A revision that is only history is taken over as it is: it may predate the section schema and the URL rules (the
        // migration copies what the Settings hold and reports it), and a backup must not be refused later than it was written.
        // A restore checks a revision again before it becomes the draft.
        Set<Long> current = new HashSet<>();
        for (PageRow page : pages) {
            if (page.draftRevisionId() != null) {
                current.add(page.draftRevisionId());
            }
            if (page.publishedRevisionId() != null) {
                current.add(page.publishedRevisionId());
            }
        }
        List<RevisionRow> revisions = new ArrayList<>();
        for (int i = 0; i < revisionNodes.size(); i++) {
            revisions.add(revisionRow(revisionNodes.get(i), "revisions[" + i + "]", current));
        }
        crossCheck(pages, revisions);
        return new Parsed(pages, revisions);
    }

    private static PageRow pageRow(JsonNode node, String path) {
        if (!node.isObject()) {
            throw reject(path + ": ein JSON-Objekt wird erwartet.");
        }
        onlyKnownFields(node, PAGE_FIELDS, path);
        long id = positiveLong(node, "id", path);
        long version = nonNegativeLong(node, "version", path);
        String legacyRef = optionalText(node, "legacyRef", path);
        if (legacyRef != null && legacyRef.isBlank()) {
            throw reject(path + ".legacyRef: darf nicht leer sein.");
        }
        Long draft = optionalPositiveLong(node, "draftRevisionId", path);
        Long published = optionalPositiveLong(node, "publishedRevisionId", path);
        LocalDateTime publishedAt = timestamp(node, "publishedAt", path, false);
        String activeSlug = optionalText(node, "activeSlug", path);
        boolean activeIsHome = bool(node, "activeIsHome", path);
        LocalDateTime createdAt = timestamp(node, "createdAt", path, true);
        LocalDateTime updatedAt = timestamp(node, "updatedAt", path, true);

        if (published != null && draft == null) {
            throw reject(path + ": eine veröffentlichte Seite braucht eine Entwurfs-Revision.");
        }
        if ((activeSlug == null) != (published == null)) {
            throw reject(path + ": activeSlug ist genau dann gesetzt, wenn die Seite veröffentlicht ist.");
        }
        if (activeIsHome && published == null) {
            throw reject(path + ": nur eine veröffentlichte Seite kann die Startseite sein.");
        }
        if (published != null && publishedAt == null) {
            throw reject(path + ".publishedAt: eine veröffentlichte Seite hat einen Veröffentlichungszeitpunkt.");
        }
        return new PageRow(id, legacyRef, version, draft, published, publishedAt, activeSlug, activeIsHome, createdAt, updatedAt);
    }

    private static RevisionRow revisionRow(JsonNode node, String path, Set<Long> current) {
        if (!node.isObject()) {
            throw reject(path + ": ein JSON-Objekt wird erwartet.");
        }
        onlyKnownFields(node, REVISION_FIELDS, path);
        long id = positiveLong(node, "id", path);
        long pageId = positiveLong(node, "pageId", path);
        String typeName = requiredText(node, "pageType", path);
        PageType type;
        try {
            type = PageType.valueOf(typeName);
        } catch (IllegalArgumentException e) {
            throw reject(path + ".pageType: unbekannter Seitentyp.");
        }
        JsonNode navOrder = node.get("navOrder");
        if (navOrder == null || !navOrder.isIntegralNumber() || !navOrder.canConvertToInt()) {
            throw reject(path + ".navOrder: eine ganze Zahl wird erwartet.");
        }
        LocalDateTime createdAt = timestamp(node, "createdAt", path, true);
        // A stored revision always has its documents ('seo' and 'translationsSnapshot' may be null, 'content' is an
        // array); the page rules would fill in an absent one, an export never leaves it out.
        present(node, "seo", path);
        present(node, "translationsSnapshot", path);
        if (!present(node, "content", path).isArray()) {
            throw reject(path + ".content: muss ein JSON-Array sein.");
        }
        PageDraft draft = new PageDraft(optionalText(node, "slug", path), optionalText(node, "title", path),
                bool(node, "home", path), type, bool(node, "navVisible", path), navOrder.intValue(),
                node.get("seo"), node.get("content"), node.get("translationsSnapshot"));
        try {
            draft = PageService.validated(draft, current.contains(id));
        } catch (PageValidationException e) {
            throw reject(path + ": " + e.getMessage());
        }
        return new RevisionRow(id, pageId, draft, createdAt);
    }

    /** What the tables guarantee, checked on the document so that a violation names its place. */
    private static void crossCheck(List<PageRow> pages, List<RevisionRow> revisions) {
        Map<Long, PageRow> pageById = new HashMap<>();
        Set<String> legacyRefs = new HashSet<>();
        for (int i = 0; i < pages.size(); i++) {
            PageRow page = pages.get(i);
            if (pageById.put(page.id(), page) != null) {
                throw reject("pages[" + i + "].id: " + page.id() + " kommt doppelt vor.");
            }
            if (page.legacyRef() != null && !legacyRefs.add(page.legacyRef())) {
                throw reject("pages[" + i + "].legacyRef: '" + page.legacyRef() + "' kommt doppelt vor.");
            }
        }
        Map<Long, RevisionRow> revisionById = new HashMap<>();
        for (int i = 0; i < revisions.size(); i++) {
            RevisionRow revision = revisions.get(i);
            if (revisionById.put(revision.id(), revision) != null) {
                throw reject("revisions[" + i + "].id: " + revision.id() + " kommt doppelt vor.");
            }
            if (!pageById.containsKey(revision.pageId())) {
                throw reject("revisions[" + i + "].pageId: die Seite " + revision.pageId() + " gibt es im Export nicht.");
            }
        }

        Set<String> activeSlugs = new HashSet<>();
        boolean homeSeen = false;
        for (int i = 0; i < pages.size(); i++) {
            PageRow page = pages.get(i);
            String path = "pages[" + i + "]";
            checkPointer(path + ".draftRevisionId", page.draftRevisionId(), page, revisionById);
            checkPointer(path + ".publishedRevisionId", page.publishedRevisionId(), page, revisionById);
            if (page.publishedRevisionId() != null) {
                PageDraft published = revisionById.get(page.publishedRevisionId()).draft();
                if (!page.activeSlug().equals(published.slug())) {
                    throw reject(path + ".activeSlug: muss der Slug der veröffentlichten Revision sein.");
                }
                if (page.activeIsHome() != published.home()) {
                    throw reject(path + ".activeIsHome: muss dem 'home' der veröffentlichten Revision entsprechen.");
                }
                if (!activeSlugs.add(page.activeSlug())) {
                    throw reject(path + ".activeSlug: '" + page.activeSlug() + "' ist schon von einer anderen Seite veröffentlicht.");
                }
                if (page.activeIsHome()) {
                    if (homeSeen) {
                        throw reject(path + ".activeIsHome: es kann nur eine Startseite veröffentlicht sein.");
                    }
                    homeSeen = true;
                }
            }
        }
    }

    private static void checkPointer(String path, Long revisionId, PageRow page, Map<Long, RevisionRow> revisionById) {
        if (revisionId == null) {
            return;
        }
        RevisionRow revision = revisionById.get(revisionId);
        if (revision == null) {
            throw reject(path + ": die Revision " + revisionId + " gibt es im Export nicht.");
        }
        if (revision.pageId() != page.id()) {
            throw reject(path + ": die Revision " + revisionId + " gehört zu einer anderen Seite.");
        }
    }

    private static ImportRejectedException reject(String message) {
        return new ImportRejectedException(message);
    }

    private static void onlyKnownFields(JsonNode node, Set<String> allowed, String path) {
        for (String name : node.propertyNames()) {
            if (!allowed.contains(name)) {
                String shown = name.length() > 40 ? name.substring(0, 40) + "…" : name;
                throw reject(path + ": unbekanntes Feld '" + shown + "'.");
            }
        }
    }

    /** An id: the sequences continue behind the highest one, so Long.MAX_VALUE itself cannot be taken. */
    private static long positiveLong(JsonNode node, String name, String path) {
        JsonNode value = node.get(name);
        if (value == null || !value.isIntegralNumber() || !value.canConvertToLong()
                || value.longValue() <= 0 || value.longValue() == Long.MAX_VALUE) {
            throw reject(path + "." + name + ": eine positive ganze Zahl (höchstens " + (Long.MAX_VALUE - 1) + ") wird erwartet.");
        }
        return value.longValue();
    }

    private static long nonNegativeLong(JsonNode node, String name, String path) {
        JsonNode value = node.get(name);
        if (value == null || !value.isIntegralNumber() || !value.canConvertToLong() || value.longValue() < 0) {
            throw reject(path + "." + name + ": eine ganze Zahl ab 0 wird erwartet.");
        }
        return value.longValue();
    }

    /** The field must be there (an export always writes it); JSON null is a value. */
    private static JsonNode present(JsonNode node, String name, String path) {
        JsonNode value = node.get(name);
        if (value == null) {
            throw reject(path + "." + name + ": fehlt (null ist erlaubt).");
        }
        return value;
    }

    private static Long optionalPositiveLong(JsonNode node, String name, String path) {
        return present(node, name, path).isNull() ? null : positiveLong(node, name, path);
    }

    private static String optionalText(JsonNode node, String name, String path) {
        JsonNode value = present(node, name, path);
        if (value.isNull()) {
            return null;
        }
        if (!value.isString()) {
            throw reject(path + "." + name + ": ein Text wird erwartet.");
        }
        return value.stringValue();
    }

    private static String requiredText(JsonNode node, String name, String path) {
        String value = optionalText(node, name, path);
        if (value == null) {
            throw reject(path + "." + name + ": ein Text wird erwartet.");
        }
        return value;
    }

    private static boolean bool(JsonNode node, String name, String path) {
        JsonNode value = node.get(name);
        if (value == null || !value.isBoolean()) {
            throw reject(path + "." + name + ": true oder false wird erwartet.");
        }
        return value.booleanValue();
    }

    private static LocalDateTime timestamp(JsonNode node, String name, String path, boolean required) {
        JsonNode value = node.get(name);
        if (value == null || (value.isNull() && required) || (!value.isNull() && !value.isString())) {
            throw reject(path + "." + name + ": ein Zeitpunkt (ISO-8601, ohne Zeitzone) wird erwartet.");
        }
        if (value.isNull()) {
            return null;
        }
        try {
            return LocalDateTime.parse(value.stringValue());
        } catch (DateTimeParseException e) {
            throw reject(path + "." + name + ": kein gültiger Zeitpunkt (ISO-8601, ohne Zeitzone).");
        }
    }
}
