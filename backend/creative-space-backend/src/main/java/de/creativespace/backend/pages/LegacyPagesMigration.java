package de.creativespace.backend.pages;

import de.creativespace.backend.audit.AuditLogService;
import de.creativespace.backend.pages.LegacyContentMapper.Finding;
import de.creativespace.backend.pages.LegacyContentMapper.Input;
import de.creativespace.backend.pages.LegacyContentMapper.MappedPage;
import de.creativespace.backend.pages.LegacyContentMapper.Report;
import de.creativespace.backend.pages.LegacyContentMapper.Result;
import de.creativespace.backend.pages.LegacyContentMapper.TranslationRow;
import de.creativespace.backend.pages.PageService.PageConflictException;
import de.creativespace.backend.pages.PageService.PageDraft;
import de.creativespace.backend.pages.PageService.PageValidationException;
import de.creativespace.backend.pages.PageService.PageView;
import de.creativespace.backend.settings.AppSetting;
import de.creativespace.backend.settings.CutoverGate;
import de.creativespace.backend.settings.LegacyWriteLock;
import de.creativespace.backend.settings.SettingsService;
import de.creativespace.backend.translations.TranslationRepository;
import jakarta.persistence.EntityManager;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Stream;

/**
 * The Settings-to-Pages migration (#33): until the site is switched over, the page tables hold a mirror of
 * what the Settings render today, and this service is the only thing that writes it.
 *
 * <p><b>One mechanism for the first migration and every later sync: rebuild the mirror.</b> The mirror
 * is a derived copy that nothing reads or edits, so syncing means deleting the pages that carry a
 * {@code legacy_ref} and creating them again from {@link LegacyContentMapper}'s output through
 * {@link PageService} (its slug, size and audit rules apply). That avoids matching posts, which have no ids,
 * across runs. A run whose mapped output is the one stored last time does nothing.
 *
 * <p>Pages without a {@code legacy_ref} (created in the new CMS) are never touched. A mirror page that was
 * changed in the new CMS is not overwritten either, unless the operator says so ({@code discardEdits}): the run
 * records, per mirror page, the state it left (version and revision pointers; {@link #STATE_KEY}) and refuses
 * to rebuild while any page differs from that, naming the pages. A page of unknown origin (an import carries the
 * pages but not the markers) counts as changed. Once {@code system.pages.cutover} is set the page tables hold
 * content that exists nowhere else, and a rebuild is refused.
 *
 * <p>The Settings and translation rows are only read, never written; the only Settings rows this class writes
 * are its own markers (category {@code MIGRATION}, which no public endpoint serves).
 */
@Service
public class LegacyPagesMigration implements CutoverGate {

    /** "true" once the site reads the page tables; from then on the mirror is the only copy and is never rebuilt. */
    public static final String CUTOVER_KEY = CutoverGate.KEY;
    /** Fingerprint of what the last run stored; see {@link #fingerprint}. */
    static final String HASH_KEY = "system.pages.migration.sourceHash";
    /** What the last run left in the page tables, page by page: the reference point for telling an edit from the mirror. */
    static final String STATE_KEY = "system.pages.migration.mirrorState";
    static final String MARKER_CATEGORY = "MIGRATION";

    /** Numbers compare by value (jsonb stores 1e2 as 100, which is the same JSON number); everything else by equals. */
    private static final Comparator<JsonNode> BY_VALUE = (a, b) -> {
        if (a.isNumber() && b.isNumber()) {
            return a.decimalValue().compareTo(b.decimalValue());
        }
        return a.equals(b) ? 0 : 1;
    };

    public enum Outcome { CREATED, REBUILT, UNCHANGED }

    /** What a run did, and what it could not carry over exactly (the report is for an operator to review). */
    public record RunResult(Outcome outcome, String sourceHash, int pages, int published, int drafts, Report report) {}

    /**
     * What {@link #verify()} found. {@code deviations} must be empty before the cutover: the mirror is stale or
     * damaged. {@code editedPages} are the mirror pages that were changed in the new CMS (or imported); they
     * differ from the Settings on purpose, so they are not deviations, and the cutover keeps them. {@code report}
     * lists what the mapper could not represent exactly; {@code sourceHashMatches} is false when the Settings
     * changed since the last run; {@code cutoverBlockers} is what the settings API would refuse the cutover for.
     */
    public record VerifyResult(boolean sourceHashMatches, boolean cutover, int pages, List<String> deviations,
                               List<String> editedPages, List<String> cutoverBlockers, Report report) {}

    /** 409: a rebuild would destroy content that exists only in the page tables (after the cutover, or edits of mirror pages). */
    public static class MigrationRefusedException extends RuntimeException {
        public MigrationRefusedException(String message) {
            super(message);
        }
    }

    /** 422: a page cannot be stored as mapped (too large, slug taken by another published page, ...). Nothing was changed. */
    public static class MigrationFailedException extends RuntimeException {
        public MigrationFailedException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    private final PageService pageService;
    private final PageRepository pages;
    private final PageRevisionRepository revisions;
    private final SettingsService settings;
    private final TranslationRepository translations;
    private final AuditLogService auditLogService;
    private final EntityManager entityManager;
    private final LegacyWriteLock legacyWriteLock;
    private final PageUrlAudit urlAudit;

    public LegacyPagesMigration(PageService pageService, PageRepository pages, PageRevisionRepository revisions,
                                SettingsService settings, TranslationRepository translations,
                                AuditLogService auditLogService, EntityManager entityManager,
                                LegacyWriteLock legacyWriteLock, PageUrlAudit urlAudit) {
        this.pageService = pageService;
        this.pages = pages;
        this.revisions = revisions;
        this.settings = settings;
        this.translations = translations;
        this.auditLogService = auditLogService;
        this.entityManager = entityManager;
        this.legacyWriteLock = legacyWriteLock;
        this.urlAudit = urlAudit;
    }

    /** What stands in the way of the cutover (see {@link CutoverGate}); the same list {@link #verify()} shows. */
    @Override
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public List<String> blockers() {
        return verify().cutoverBlockers();
    }

    public boolean isCutOver() {
        return LegacyWriteLock.isTrue(settings.getOrNull(CUTOVER_KEY));
    }

    /** {@link #run(boolean, boolean)} without the approval to discard edits: what the startup run does. */
    @Transactional(isolation = Isolation.REPEATABLE_READ)
    public RunResult run(boolean force) {
        return run(force, false);
    }

    /**
     * Rebuilds the mirror unless it is already what the Settings map to ({@code force} rebuilds anyway). A rebuild
     * deletes every mirror page, so it is refused while any of them differs from what the last run left (changed in
     * the new CMS, or imported) unless {@code discardEdits} approves losing that work; the audit entry then names the
     * pages. A run that has nothing to rewrite never refuses. All or nothing: any exception rolls the whole run back.
     *
     * @throws MigrationRefusedException after the cutover, or for changed mirror pages without {@code discardEdits}
     * @throws MigrationFailedException  when a page cannot be stored
     */
    @Transactional(isolation = Isolation.REPEATABLE_READ)
    public RunResult run(boolean force, boolean discardEdits) {
        // Two replicas starting together (or a startup run and an admin run) queue up here. This has to be the
        // transaction's FIRST statement: at REPEATABLE READ the snapshot is taken by the first query, so a lock
        // taken after one (pg_advisory_xact_lock, say) is granted only once the other run has committed, but
        // leaves this run reading from before that commit. LOCK TABLE is granted before the snapshot is taken.
        // EXCLUSIVE, as in the page import: readers (the public site) are not blocked, every writer waits. An editor's
        // save locks the page row first (ROW SHARE) and writes later; SHARE ROW EXCLUSIVE does not conflict with that, so
        // a run holding it would delete the page, wait for the editor's row lock, while the editor waits for the table
        // lock at its write: a deadlock. EXCLUSIVE makes the run wait for the save instead.
        entityManager.createNativeQuery("LOCK TABLE pages, page_revisions IN EXCLUSIVE MODE").executeUpdate();

        if (isCutOver()) {
            throw new MigrationRefusedException("Der Umstieg ist abgeschlossen: die Seiten sind jetzt die einzige Kopie der Inhalte "
                    + "und werden nicht mehr aus den Einstellungen neu aufgebaut.");
        }
        Result mapped = LegacyContentMapper.map(inputs());
        String hash = fingerprint(mapped.pages());
        String stored = settings.getOrNull(HASH_KEY);
        if (!force && hash.equals(stored) && pages.countByLegacyRefIsNotNull() == mapped.pages().size()) {
            return result(Outcome.UNCHANGED, hash, mapped, storedReport(mapped));
        }

        List<String> edited = editedPages(pages.findByLegacyRefIsNotNullOrderById());
        if (!edited.isEmpty() && !discardEdits) {
            throw new MigrationRefusedException("Die Seiten " + edited + " weichen von dem ab, was die letzte Migration angelegt hat "
                    + "(im CMS bearbeitet oder importiert); ein Neuaufbau würde diese Änderungen verwerfen. Erst die Seiten "
                    + "exportieren (GET /api/admin/pages/export), dann mit discardEdits=true bewusst freigeben.");
        }

        revisions.deleteOfLegacyPages();
        pages.deleteLegacyPages();
        mapped.pages().forEach(this::store);

        settings.initIfAbsent(CUTOVER_KEY, "false", MARKER_CATEGORY, "true, sobald die Website die Seiten statt der Einstellungen liest");
        settings.initIfAbsent(LegacyWriteLock.KEY, "false", MARKER_CATEGORY, "true sperrt Schreibzugriffe auf content.* und seo.* samt Übersetzungen");
        settings.initIfAbsent(HASH_KEY, hash, MARKER_CATEGORY, "Fingerabdruck der zuletzt aus den Einstellungen angelegten Seiten");
        settings.set(HASH_KEY, hash);
        settings.initIfAbsent(STATE_KEY, "", MARKER_CATEGORY, "Zustand der zuletzt aus den Einstellungen angelegten Seiten; daran erkennt die Migration Änderungen im CMS");
        settings.set(STATE_KEY, serialize(pages.findByLegacyRefIsNotNullOrderById()));

        RunResult result = result(stored == null || stored.isBlank() ? Outcome.CREATED : Outcome.REBUILT, hash, mapped, storedReport(mapped));
        auditLogService.log("PAGES_LEGACY_MIGRATION", "PAGE", "legacy", result.outcome() + ": " + result.pages() + " Seiten, "
                + result.published() + " veröffentlicht, " + result.drafts() + " Entwürfe, "
                + result.report().findings().size() + " Hinweise"
                + (edited.isEmpty() ? "" : "; verworfene Änderungen an " + edited));
        return result;
    }

    /**
     * Compares the stored mirror with what the current Settings map to, field by field. A deviation means
     * the mirror is stale or damaged (rebuild with {@code force}). The content of pages that were changed in the new
     * CMS is not compared (they differ on purpose; they are named in {@code editedPages}), but whether a page should
     * exist at all still is. The mapper's own faults are caught by its tests, since this reuses it.
     */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public VerifyResult verify() {
        Result expected = LegacyContentMapper.map(inputs());
        List<Page> mirror = pages.findByLegacyRefIsNotNullOrderById();
        List<String> edited = editedPages(mirror);
        Map<String, Page> stored = new LinkedHashMap<>();
        mirror.forEach(page -> stored.put(page.getLegacyRef(), page));
        Map<Long, PageRevision> revisionsById = revisionsOf(mirror);

        List<String> deviations = new ArrayList<>();
        for (MappedPage want : expected.pages()) {
            Page page = stored.remove(want.legacyRef());
            if (page == null) {
                deviations.add(want.legacyRef() + ": Seite fehlt");
            } else if (!edited.contains(want.legacyRef())) {
                compare(want, page, revisionsById.get(page.getDraftRevisionId()), deviations);
            }
        }
        stored.keySet().forEach(ref -> deviations.add(ref + ": Seite wird aus den Einstellungen nicht mehr erzeugt"));

        Report report = withStoredFindings(expected.report(), mirror, revisionsById);

        boolean hashMatches = fingerprint(expected.pages()).equals(settings.getOrNull(HASH_KEY));
        boolean cutover = isCutOver();
        return new VerifyResult(hashMatches, cutover, expected.pages().size(), List.copyOf(deviations), edited,
                cutover ? List.of() : cutoverBlockers(hashMatches, deviations, report), report);
    }

    /** Both revisions every mirror page points at (draft and published, usually the same row). */
    private Map<Long, PageRevision> revisionsOf(List<Page> mirror) {
        Map<Long, PageRevision> byId = new HashMap<>();
        revisions.findAllById(mirror.stream().flatMap(page -> Stream.of(page.getDraftRevisionId(), page.getPublishedRevisionId()))
                        .filter(Objects::nonNull).distinct().toList())
                .forEach(revision -> byId.put(revision.getId(), revision));
        return byId;
    }

    /**
     * What a run and {@link #verify()} both show: the mapper's report, the schema violations of the mirror as it is stored, and
     * the URLs that may not be used in any stored page (#83).
     */
    private Report storedReport(Result mapped) {
        List<Page> mirror = pages.findByLegacyRefIsNotNullOrderById();
        return withStoredFindings(mapped.report(), mirror, revisionsOf(mirror));
    }

    private Report withStoredFindings(Report mapped, List<Page> mirror, Map<Long, PageRevision> revisionsById) {
        List<Finding> stored = new ArrayList<>(schemaViolations(mirror, revisionsById));
        entityManager.flush();   // the audit reads the rows themselves, not the entities
        stored.addAll(urlAudit.findings());
        if (stored.isEmpty()) {
            return mapped;
        }
        List<Finding> findings = new ArrayList<>(mapped.findings());
        findings.addAll(stored);
        return new Report(List.copyOf(findings), mapped.translations(), mapped.baseLanguageRows());
    }

    /**
     * The stored mirror revisions that break the section schema (#34), as findings. The migration copies what the Settings
     * hold and does not fail on it (legacy content is free-form JSON the site tolerates), so this is where it shows, before
     * the pages are served. Every revision counts: the draft is what the editor shows, a published revision (when it is another
     * one) is what the site serves.
     */
    private static List<Finding> schemaViolations(List<Page> mirror, Map<Long, PageRevision> revisionsById) {
        SectionSchemaValidator schema = SectionSchemaValidator.shared();
        List<Finding> findings = new ArrayList<>();
        for (Page page : mirror) {
            // One row is both the draft and the published revision until an editor saves: then they are told apart.
            boolean separate = page.getPublishedRevisionId() != null && !page.getPublishedRevisionId().equals(page.getDraftRevisionId());
            schemaViolations(findings, schema, separate ? page.getLegacyRef() + " (Entwurf)" : page.getLegacyRef(),
                    revisionsById.get(page.getDraftRevisionId()));
            if (separate) {
                schemaViolations(findings, schema, page.getLegacyRef() + " (veröffentlicht)", revisionsById.get(page.getPublishedRevisionId()));
            }
        }
        return findings;
    }

    private static void schemaViolations(List<Finding> findings, SectionSchemaValidator schema, String subject, PageRevision revision) {
        if (revision == null) {
            return;
        }
        List<String> violations = schema.violations(revision.getContent(), SCHEMA_VIOLATIONS_SHOWN);
        if (!violations.isEmpty()) {
            findings.add(new Finding(SCHEMA_VIOLATION, subject, String.join("; ", violations)));
        }
    }

    // ── Run ───────────────────────────────────────────────────────────────────

    /** Everything the mapper reads: the content, SEO and blog-flag settings, and the content translation rows. */
    private Input inputs() {
        Map<String, String> values = new HashMap<>();
        for (AppSetting setting : settings.findAll()) {
            String key = setting.getKey();
            if (key.startsWith("content.") || key.startsWith("seo.") || key.equals("feature.blog.enabled")) {
                values.put(key, setting.getValue());
            }
        }
        // By id: when a (key, language) pair exists twice, which row wins must not depend on the order the database returns.
        List<TranslationRow> rows = translations.findAll(Sort.by("id")).stream()
                .filter(row -> row.getKey().startsWith("content."))
                .map(row -> new TranslationRow(row.getKey(), row.getLangCode(), row.getValue()))
                .toList();
        return new Input(values, rows);
    }

    private void store(MappedPage mapped) {
        try {
            PageView created = pageService.createPage(mapped.draft(), mapped.legacyRef());
            if (mapped.published()) {
                pageService.publishMigratedCopy(created.id(), created.version());
            }
        } catch (PageValidationException | PageConflictException e) {
            throw new MigrationFailedException("Die Seite '" + mapped.legacyRef() + "' (Slug '" + mapped.draft().slug()
                    + "') kann nicht angelegt werden: " + e.getMessage(), e);
        }
    }

    private static RunResult result(Outcome outcome, String hash, Result mapped, Report report) {
        int published = (int) mapped.pages().stream().filter(MappedPage::published).count();
        return new RunResult(outcome, hash, mapped.pages().size(), published, mapped.pages().size() - published, report);
    }

    /**
     * SHA-256 of everything that would be stored (not of the Settings): a change that maps to the same pages,
     * such as a {@code .draft} key or an unrelated setting, does not rebuild anything. The mapper is
     * deterministic and its JSON nodes keep insertion order, so equal output is equal text.
     */
    static String fingerprint(List<MappedPage> mapped) {
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is a required JDK algorithm", e);
        }
        for (MappedPage page : mapped) {
            PageDraft draft = page.draft();
            // A fixed number of parts per page, each followed by U+0000 (which no stored text can contain).
            for (String part : new String[]{page.legacyRef(), String.valueOf(page.published()), draft.slug(), draft.title(),
                    String.valueOf(draft.home()), draft.type().name(), String.valueOf(draft.navVisible()),
                    String.valueOf(draft.navOrder()), String.valueOf(draft.seo()), String.valueOf(draft.content()),
                    String.valueOf(draft.translationsSnapshot())}) {
                digest.update(part.getBytes(StandardCharsets.UTF_8));
                digest.update((byte) 0);
            }
        }
        return HexFormat.of().formatHex(digest.digest());
    }

    // ── Edits of the mirror ───────────────────────────────────────────────────

    /**
     * The mirror pages (by id) that are not as the last run left them: an editor changed them in the new CMS (every
     * page operation moves the page's version), they came from an import, or the marker cannot be read. Missing
     * pages are not edits: there is nothing to lose.
     */
    private List<String> editedPages(List<Page> mirror) {
        Map<String, String> recorded = parse(settings.getOrNull(STATE_KEY));
        return mirror.stream().filter(page -> !stateOf(page).equals(recorded.get(page.getLegacyRef()))).map(Page::getLegacyRef).toList();
    }

    /**
     * The version moves with every page operation; the two pointers are the second line (an import from another database or
     * a fix made in SQL can leave the same version with other revisions). The page id adds nothing: the composite foreign
     * keys tie each pointer to its own page.
     */
    private static String stateOf(Page page) {
        return page.getVersion() + ":" + page.getDraftRevisionId() + ":" + page.getPublishedRevisionId();
    }

    private static String serialize(List<Page> mirror) {
        StringBuilder state = new StringBuilder();
        mirror.forEach(page -> state.append(page.getLegacyRef()).append('=').append(stateOf(page)).append('\n'));
        return state.toString();
    }

    /** One {@code ref=state} per line; anything else (no marker, a hand-edited one) reads as "nothing known". */
    private static Map<String, String> parse(String marker) {
        Map<String, String> state = new HashMap<>();
        if (marker != null) {
            for (String line : marker.split("\n")) {
                int equals = line.lastIndexOf('=');
                if (equals > 0) {
                    state.put(line.substring(0, equals), line.substring(equals + 1));
                }
            }
        }
        return state;
    }

    // ── Cutover gate ──────────────────────────────────────────────────────────

    private static final int MAX_LISTED = 10;

    /** The finding for a stored mirror revision that breaks the section schema (the cutover gate blocks on it). */
    static final String SCHEMA_VIOLATION = "SCHEMA_VIOLATION";
    /** Per revision; the first ones are enough to find the setting that is wrong. */
    private static final int SCHEMA_VIOLATIONS_SHOWN = 3;

    /**
     * Why the settings API refuses {@code system.pages.cutover = true} right now. One entry per reason, each naming
     * what to look at: the Settings are not frozen, changed since the last run, the pages deviate from them, or a
     * translated text has no place on a page (the site shows it today and the pages would not). Rows the site never
     * shows (orphans, a stale index, the Blog manager's scratch rows, a leaf row next to a whole row) do not count,
     * and neither do pages an editor changed: they are what the cutover keeps.
     *
     * <p>The last entry is {@link CutoverGate#TRANSLATION_PARITY_NOT_READY}, whatever the state of the copy: the pages are not
     * yet shown in every supported language the way the site shows them. It is listed last so that the others keep their places,
     * and it is the one nothing an operator does removes (see {@link CutoverGate#TRANSLATION_PARITY_READY}).
     */
    private List<String> cutoverBlockers(boolean sourceHashMatches, List<String> deviations, Report report) {
        List<String> blockers = new ArrayList<>();
        if (!legacyWriteLock.isOn()) {
            blockers.add("Die Schreibsperre ist nicht gesetzt (" + LegacyWriteLock.KEY + " = true): die Inhalte in den "
                    + "Einstellungen können sich noch ändern.");
        }
        if (!sourceHashMatches) {
            blockers.add("Die Einstellungen haben sich seit dem letzten Lauf der Migration geändert, oder sie lief noch nie: "
                    + "erst POST /api/admin/pages/migration/run.");
        }
        if (!deviations.isEmpty()) {
            blockers.add("Die Seiten weichen von den Einstellungen ab: " + listed(deviations) + ".");
        }
        List<String> violating = report.findings().stream().filter(finding -> finding.code().equals(SCHEMA_VIOLATION))
                .map(finding -> finding.subject() + ": " + finding.message()).toList();
        if (!violating.isEmpty()) {
            blockers.add("Abschnitte verletzen das Schema (die Einstellungen korrigieren und die Migration erneut ausführen, oder die "
                    + "Seite im Editor korrigieren): " + listed(violating) + ".");
        }
        List<String> unsafeUrls = report.findings().stream().filter(finding -> finding.code().equals(PageUrlAudit.UNSAFE_URL))
                .map(finding -> finding.subject() + ": " + finding.message()).toList();
        if (!unsafeUrls.isEmpty()) {
            blockers.add("Seiten enthalten URLs, die nicht verwendet werden dürfen (die Einstellungen korrigieren und die Migration "
                    + "erneut ausführen, oder die Seite im Editor korrigieren und veröffentlichen): " + listed(unsafeUrls) + ".");
        }
        List<String> uncarried = report.findings().stream()
                .filter(finding -> finding.code().equals(LegacyContentMapper.TEXT_NOT_CARRIED)).map(Finding::subject).toList();
        if (!uncarried.isEmpty()) {
            blockers.add("Übersetzte Texte ohne Platz in den Seiten (die Zeile löschen oder korrigieren, dazu die Schreibsperre "
                    + "kurz aufheben, dann erneut ausführen): " + listed(uncarried) + ".");
        }
        if (!CutoverGate.TRANSLATION_PARITY_READY) {
            blockers.add(CutoverGate.TRANSLATION_PARITY_BLOCKER);
        }
        return List.copyOf(blockers);
    }

    private static String listed(List<String> items) {
        if (items.size() <= MAX_LISTED) {
            return String.join("; ", items);
        }
        return String.join("; ", items.subList(0, MAX_LISTED)) + "; … und " + (items.size() - MAX_LISTED) + " weitere";
    }

    // ── Verify ────────────────────────────────────────────────────────────────

    private static void compare(MappedPage want, Page page, PageRevision draft, List<String> deviations) {
        String ref = want.legacyRef();
        boolean published = page.getPublishedRevisionId() != null;
        if (published != want.published()) {
            deviations.add(ref + (want.published() ? ": sollte veröffentlicht sein" : ": sollte ein Entwurf sein"));
        }
        if (published && !page.getPublishedRevisionId().equals(page.getDraftRevisionId())) {
            deviations.add(ref + ": der Entwurf weicht von der veröffentlichten Revision ab");
        }
        if (draft == null) {
            deviations.add(ref + ": Entwurfsrevision fehlt");
            return;
        }
        PageDraft expected = want.draft();
        differs(deviations, ref, "slug", expected.slug().equals(draft.getSlug()));
        differs(deviations, ref, "title", expected.title().equals(draft.getTitle()));
        differs(deviations, ref, "home", expected.home() == draft.isHome());
        differs(deviations, ref, "type", expected.type() == draft.getPageType());
        differs(deviations, ref, "navVisible", expected.navVisible() == draft.isNavVisible());
        differs(deviations, ref, "navOrder", expected.navOrder() == draft.getNavOrder());
        differs(deviations, ref, "seo", sameDocument(expected.seo(), draft.getSeo()));
        differs(deviations, ref, "content", sameDocument(expected.content(), draft.getContent()));
        differs(deviations, ref, "translationsSnapshot", sameDocument(expected.translationsSnapshot(), draft.getTranslationsSnapshot()));
    }

    private static void differs(List<String> deviations, String ref, String field, boolean same) {
        if (!same) {
            deviations.add(ref + ": " + field + " weicht ab");
        }
    }

    /** Semantic equality (see {@link #BY_VALUE}); both absent counts as equal. */
    private static boolean sameDocument(JsonNode expected, JsonNode stored) {
        if (expected == null || stored == null) {
            return expected == stored;
        }
        return expected.equals(BY_VALUE, stored);
    }
}
