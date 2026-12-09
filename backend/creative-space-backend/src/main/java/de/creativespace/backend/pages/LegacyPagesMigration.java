package de.creativespace.backend.pages;

import de.creativespace.backend.audit.AuditLogService;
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
 * <p>Pages without a {@code legacy_ref} (created in the new CMS) are never touched. Once
 * {@code system.pages.cutover} is set the page tables hold content that exists nowhere else, and a
 * rebuild is refused. The Settings and translation rows are only read, never written; the only Settings
 * rows this class writes are its own markers (category {@code MIGRATION}, which no public endpoint serves).
 */
@Service
public class LegacyPagesMigration {

    /** "true" once the site reads the page tables; from then on the mirror is the only copy and is never rebuilt. */
    public static final String CUTOVER_KEY = "system.pages.cutover";
    /** Fingerprint of what the last run stored; see {@link #fingerprint}. */
    static final String HASH_KEY = "system.pages.migration.sourceHash";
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
     * What {@link #verify()} found. {@code deviations} must be empty before the cutover; {@code report} lists
     * what the mapper could not represent exactly; {@code sourceHashMatches} is false when the Settings changed
     * since the last run.
     */
    public record VerifyResult(boolean sourceHashMatches, boolean cutover, int pages, List<String> deviations, Report report) {}

    /** 409: the pages are the only copy of the content now, a rebuild would destroy edits. */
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

    public LegacyPagesMigration(PageService pageService, PageRepository pages, PageRevisionRepository revisions,
                                SettingsService settings, TranslationRepository translations,
                                AuditLogService auditLogService, EntityManager entityManager) {
        this.pageService = pageService;
        this.pages = pages;
        this.revisions = revisions;
        this.settings = settings;
        this.translations = translations;
        this.auditLogService = auditLogService;
        this.entityManager = entityManager;
    }

    public boolean isCutOver() {
        return "true".equalsIgnoreCase(settings.getOrNull(CUTOVER_KEY));
    }

    /**
     * Rebuilds the mirror unless it is already what the Settings map to ({@code force} rebuilds anyway).
     * All or nothing: any exception rolls the whole run back.
     *
     * @throws MigrationRefusedException after the cutover
     * @throws MigrationFailedException  when a page cannot be stored
     */
    @Transactional(isolation = Isolation.REPEATABLE_READ)
    public RunResult run(boolean force) {
        // Two replicas starting together (or a startup run and an admin run) queue up here. This has to be the
        // transaction's FIRST statement: at REPEATABLE READ the snapshot is taken by the first query, so a lock
        // taken after one (pg_advisory_xact_lock, say) is granted only once the other run has committed, but
        // leaves this run reading from before that commit. LOCK TABLE is granted before the snapshot is taken.
        // Editors can still read pages meanwhile; their writes wait the few milliseconds a run takes.
        entityManager.createNativeQuery("LOCK TABLE pages IN SHARE ROW EXCLUSIVE MODE").executeUpdate();

        if (isCutOver()) {
            throw new MigrationRefusedException("Der Umstieg ist abgeschlossen: die Seiten sind jetzt die einzige Kopie der Inhalte "
                    + "und werden nicht mehr aus den Einstellungen neu aufgebaut.");
        }
        Result mapped = LegacyContentMapper.map(inputs());
        String hash = fingerprint(mapped.pages());
        String stored = settings.getOrNull(HASH_KEY);
        if (!force && hash.equals(stored) && pages.countByLegacyRefIsNotNull() == mapped.pages().size()) {
            return result(Outcome.UNCHANGED, hash, mapped);
        }

        revisions.deleteOfLegacyPages();
        pages.deleteLegacyPages();
        mapped.pages().forEach(this::store);

        settings.initIfAbsent(CUTOVER_KEY, "false", MARKER_CATEGORY, "true, sobald die Website die Seiten statt der Einstellungen liest");
        settings.initIfAbsent(LegacyWriteLock.KEY, "false", MARKER_CATEGORY, "true sperrt Schreibzugriffe auf content.* und seo.* samt Übersetzungen");
        settings.initIfAbsent(HASH_KEY, hash, MARKER_CATEGORY, "Fingerabdruck der zuletzt aus den Einstellungen angelegten Seiten");
        settings.set(HASH_KEY, hash);

        RunResult result = result(stored == null || stored.isBlank() ? Outcome.CREATED : Outcome.REBUILT, hash, mapped);
        auditLogService.log("PAGES_LEGACY_MIGRATION", "PAGE", "legacy", result.outcome() + ": " + result.pages() + " Seiten, "
                + result.published() + " veröffentlicht, " + result.drafts() + " Entwürfe, "
                + result.report().findings().size() + " Hinweise");
        return result;
    }

    /**
     * Compares the stored mirror with what the current Settings map to, field by field. A deviation means
     * the mirror is stale or was edited (rebuild with {@code force}); the mapper's own faults are caught by
     * its tests, since this reuses it.
     */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public VerifyResult verify() {
        Result expected = LegacyContentMapper.map(inputs());
        Map<String, Page> stored = new LinkedHashMap<>();
        pages.findByLegacyRefIsNotNullOrderById().forEach(page -> stored.put(page.getLegacyRef(), page));
        Map<Long, PageRevision> revisionsById = new HashMap<>();
        revisions.findAllById(stored.values().stream().map(Page::getDraftRevisionId).filter(Objects::nonNull).toList())
                .forEach(revision -> revisionsById.put(revision.getId(), revision));

        List<String> deviations = new ArrayList<>();
        for (MappedPage want : expected.pages()) {
            Page page = stored.remove(want.legacyRef());
            if (page == null) {
                deviations.add(want.legacyRef() + ": Seite fehlt");
            } else {
                compare(want, page, revisionsById.get(page.getDraftRevisionId()), deviations);
            }
        }
        stored.keySet().forEach(ref -> deviations.add(ref + ": Seite wird aus den Einstellungen nicht mehr erzeugt"));

        boolean hashMatches = fingerprint(expected.pages()).equals(settings.getOrNull(HASH_KEY));
        return new VerifyResult(hashMatches, isCutOver(), expected.pages().size(), List.copyOf(deviations), expected.report());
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
                pageService.publish(created.id(), created.version());
            }
        } catch (PageValidationException | PageConflictException e) {
            throw new MigrationFailedException("Die Seite '" + mapped.legacyRef() + "' (Slug '" + mapped.draft().slug()
                    + "') kann nicht angelegt werden: " + e.getMessage(), e);
        }
    }

    private static RunResult result(Outcome outcome, String hash, Result mapped) {
        int published = (int) mapped.pages().stream().filter(MappedPage::published).count();
        return new RunResult(outcome, hash, mapped.pages().size(), published, mapped.pages().size() - published, mapped.report());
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
