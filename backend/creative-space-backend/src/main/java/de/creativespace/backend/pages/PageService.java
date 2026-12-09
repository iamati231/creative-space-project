package de.creativespace.backend.pages;

import de.creativespace.backend.audit.AuditLogService;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Draft/publish workflow for pages (Issue #32). The state is carried entirely by the page's two
 * revision pointers (see V11__pages_and_revisions.sql); every operation checks the caller's
 * {@code expectedVersion} against the page's optimistic-lock version, so a stale client gets a
 * 409 with the complete current state instead of silently overwriting someone else's change. A write
 * locks the page row first, so two writes to one page queue up rather than interleave.
 *
 * <p>Published revisions are immutable: saving a draft over a clean page creates a new revision,
 * saving it over an existing orphan draft edits that draft in place. Every admin operation writes
 * an audit-log entry in the same transaction.
 */
@Service
public class PageService {

    public enum PageState { DRAFT, PUBLISHED, PUBLISHED_WITH_DRAFT, UNPUBLISHED }

    /**
     * Everything a revision holds; both the write input and what {@link #restore} copies.
     * {@code content} is the ordered list of sections (a JSON array), {@code translationsSnapshot} a JSON
     * object keyed by language; both are structured documents, not JSON text.
     */
    public record PageDraft(String slug, String title, boolean home, JsonNode content, JsonNode translationsSnapshot) {}

    public record RevisionView(Long id, Long pageId, String slug, String title, boolean home, JsonNode content,
                               JsonNode translationsSnapshot, LocalDateTime createdAt) {}

    /** The complete current state of a page: returned by every admin operation and by a 409. */
    public record PageView(Long id, PageState state, Long version, Long draftRevisionId, Long publishedRevisionId,
                           LocalDateTime publishedAt, String activeSlug, boolean activeHome,
                           RevisionView draft, RevisionView published,
                           LocalDateTime createdAt, LocalDateTime updatedAt) {}

    /** Lightweight row for the admin list (no content). */
    public record PageSummary(Long id, PageState state, Long version, String activeSlug, boolean activeHome,
                              String draftSlug, String draftTitle, String publishedTitle,
                              LocalDateTime publishedAt, LocalDateTime updatedAt) {}

    /** What an anonymous visitor may see: published revision data only, never the draft. */
    public record PublicPageView(String slug, String title, boolean home, JsonNode content, JsonNode translations,
                                 LocalDateTime publishedAt) {}

    public static class PageNotFoundException extends RuntimeException {
        public PageNotFoundException(String message) {
            super(message);
        }
    }

    public static class PageValidationException extends RuntimeException {
        public PageValidationException(String message) {
            super(message);
        }
    }

    /** 409. {@code current} is the page's complete state when it is known at throw time. */
    public static class PageConflictException extends RuntimeException {
        private final Long pageId;
        private final transient PageView current;

        public PageConflictException(String message, Long pageId, PageView current) {
            super(message);
            this.pageId = pageId;
            this.current = current;
        }

        public Long pageId() {
            return pageId;
        }

        public PageView current() {
            return current;
        }
    }

    private static final Pattern SLUG = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
    static final int MAX_SLUG_LENGTH = 100;
    static final int MAX_TITLE_LENGTH = 255;
    /** Per document, measured on its compact JSON text. */
    static final int MAX_JSON_LENGTH = 1_000_000;

    private final PageRepository pages;
    private final PageRevisionRepository revisions;
    private final AuditLogService auditLogService;

    public PageService(PageRepository pages, PageRevisionRepository revisions, AuditLogService auditLogService) {
        this.pages = pages;
        this.revisions = revisions;
        this.auditLogService = auditLogService;
    }

    // ── Admin operations ──────────────────────────────────────────────────────

    @Transactional
    public PageView createPage(PageDraft draft) {
        PageDraft valid = validated(draft);
        Page page = pages.save(new Page());
        PageRevision revision = revisions.save(newRevision(page.getId(), valid));
        page.setDraftRevisionId(revision.getId());
        persist(page);
        audit("PAGE_CREATE", page, "Seite angelegt: " + valid.slug());
        return view(page);
    }

    @Transactional
    public PageView saveDraft(Long pageId, long expectedVersion, PageDraft draft) {
        PageDraft valid = validated(draft);
        Page page = load(pageId, expectedVersion);
        writeDraft(page, valid);
        persist(page);
        audit("PAGE_DRAFT_SAVE", page, "Entwurf gespeichert: " + valid.slug());
        return view(page);
    }

    @Transactional
    public PageView publish(Long pageId, long expectedVersion) {
        Page page = load(pageId, expectedVersion);
        Long draftId = page.getDraftRevisionId();
        if (draftId == null || draftId.equals(page.getPublishedRevisionId())) {
            throw conflict("Es gibt keinen unveröffentlichten Entwurf, der veröffentlicht werden könnte.", page);
        }
        PageRevision draft = revisionOf(page, draftId);
        if (pages.existsOtherWithActiveSlug(draft.getSlug(), page.getId())) {
            throw conflict("Der Slug '" + draft.getSlug() + "' wird bereits von einer anderen veröffentlichten Seite verwendet.", page);
        }
        if (draft.isHome() && pages.existsOtherActiveHome(page.getId())) {
            throw conflict("Es ist bereits eine andere Seite als Startseite veröffentlicht.", page);
        }
        page.setPublishedRevisionId(draftId);
        page.setActiveSlug(draft.getSlug());
        page.setActiveIsHome(draft.isHome());
        if (page.getPublishedAt() == null) {
            page.setPublishedAt(LocalDateTime.now());
        }
        persist(page);
        audit("PAGE_PUBLISH", page, "Seite veröffentlicht: " + draft.getSlug());
        return view(page);
    }

    @Transactional
    public PageView unpublish(Long pageId, long expectedVersion) {
        Page page = load(pageId, expectedVersion);
        Long publishedId = page.getPublishedRevisionId();
        if (publishedId == null) {
            throw conflict("Die Seite ist nicht veröffentlicht.", page);
        }
        String slug = page.getActiveSlug();
        // A clean draft is just the published revision again: dropping the pointer loses nothing,
        // the revision stays in the history. A genuinely different (orphan) draft is kept.
        if (publishedId.equals(page.getDraftRevisionId())) {
            page.setDraftRevisionId(null);
        }
        page.setPublishedRevisionId(null);
        page.setActiveSlug(null);
        page.setActiveIsHome(false);
        persist(page);
        audit("PAGE_UNPUBLISH", page, "Veröffentlichung zurückgezogen: " + slug);
        return view(page);
    }

    @Transactional
    public PageView discardDraft(Long pageId, long expectedVersion) {
        Page page = load(pageId, expectedVersion);
        Long draftId = page.getDraftRevisionId();
        if (draftId == null || draftId.equals(page.getPublishedRevisionId())) {
            throw conflict("Es gibt keinen Entwurf, der verworfen werden könnte.", page);
        }
        PageRevision orphan = revisionOf(page, draftId);
        page.setDraftRevisionId(page.getPublishedRevisionId());
        persist(page);
        // Pointer first, then the orphan: the page row and the published revision always survive.
        revisions.delete(orphan);
        audit("PAGE_DRAFT_DISCARD", page, "Entwurf verworfen: " + orphan.getSlug());
        return view(page);
    }

    @Transactional
    public PageView restore(Long pageId, Long revisionId, long expectedVersion) {
        Page page = load(pageId, expectedVersion);
        PageRevision source = revisions.findByIdAndPageId(revisionId, pageId)
                .orElseThrow(() -> new PageNotFoundException("Revision " + revisionId + " gehört nicht zu Seite " + pageId));
        // Copies of the trees, so the draft and the (possibly published) source never share a node.
        writeDraft(page, new PageDraft(source.getSlug(), source.getTitle(), source.isHome(),
                source.getContent().deepCopy(),
                source.getTranslationsSnapshot() == null ? null : source.getTranslationsSnapshot().deepCopy()));
        persist(page);
        audit("PAGE_RESTORE", page, "Revision " + revisionId + " als Entwurf wiederhergestellt: " + source.getSlug());
        return view(page);
    }

    // ── Admin reads ───────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<PageSummary> list() {
        List<Page> all = pages.findAll(Sort.by("id"));
        // One query for every referenced revision instead of two per page; the composite FKs
        // already guarantee each pointer targets a revision of its own page.
        Map<Long, PageRevision> byId = revisions.findAllById(all.stream()
                        .flatMap(p -> Stream.of(p.getDraftRevisionId(), p.getPublishedRevisionId()))
                        .filter(Objects::nonNull).toList())
                .stream().collect(Collectors.toMap(PageRevision::getId, Function.identity()));
        return all.stream().map(p -> summary(p, byId)).toList();
    }

    /**
     * A read takes no row lock, so a write can commit between its two reads (the page, then the
     * revisions it points at); REPEATABLE READ makes both see the same moment instead.
     */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageView get(Long pageId) {
        return view(find(pageId));
    }

    /** All revisions of a page, newest first. */
    @Transactional(readOnly = true)
    public List<RevisionView> revisions(Long pageId) {
        find(pageId);
        return revisions.findByPageIdOrderByIdDesc(pageId).stream().map(PageService::revisionView).toList();
    }

    // ── Public read ───────────────────────────────────────────────────────────

    /** Resolves by {@code active_slug}, so only published pages are reachable; drafts yield 404. */
    @Transactional(readOnly = true)
    public PublicPageView getPublicPage(String slug) {
        Page page = pages.findByActiveSlug(slug)
                .orElseThrow(() -> new PageNotFoundException("Seite nicht gefunden"));
        PageRevision published = revisionOf(page, page.getPublishedRevisionId());
        return new PublicPageView(page.getActiveSlug(), published.getTitle(), page.isActiveIsHome(),
                published.getContent(), published.getTranslationsSnapshot(), page.getPublishedAt());
    }

    // ── Internals ─────────────────────────────────────────────────────────────

    static PageState stateOf(Page page) {
        Long draft = page.getDraftRevisionId();
        Long published = page.getPublishedRevisionId();
        if (published == null) {
            return draft == null ? PageState.UNPUBLISHED : PageState.DRAFT;
        }
        return published.equals(draft) ? PageState.PUBLISHED : PageState.PUBLISHED_WITH_DRAFT;
    }

    private Page find(Long pageId) {
        return pages.findById(pageId).orElseThrow(() -> notFound(pageId));
    }

    /**
     * The page for a write, row-locked until the transaction ends. Every write reads the page, then
     * the revisions it points at, then rewrites both: without the lock a concurrent write can commit
     * in between and the second read finds the revision the first one just deleted (a 500 instead of
     * the 409 the version check gives). With it, the second write waits and then sees the new version.
     */
    private Page load(Long pageId, long expectedVersion) {
        Page page = pages.findByIdForUpdate(pageId).orElseThrow(() -> notFound(pageId));
        if (!Long.valueOf(expectedVersion).equals(page.getVersion())) {
            throw conflict("Die Seite wurde zwischenzeitlich geändert (erwartete Version " + expectedVersion
                    + ", aktuell " + page.getVersion() + ").", page);
        }
        return page;
    }

    private static PageNotFoundException notFound(Long pageId) {
        return new PageNotFoundException("Seite " + pageId + " nicht gefunden");
    }

    private PageConflictException conflict(String message, Page page) {
        return new PageConflictException(message, page.getId(), view(page));
    }

    /** Writes the draft into the orphan draft revision in place, or a new revision otherwise. */
    private void writeDraft(Page page, PageDraft draft) {
        Long draftId = page.getDraftRevisionId();
        boolean hasOrphanDraft = draftId != null && !draftId.equals(page.getPublishedRevisionId());
        PageRevision target = hasOrphanDraft ? revisionOf(page, draftId) : new PageRevision();
        target.setPageId(page.getId());
        apply(target, draft);
        page.setDraftRevisionId(revisions.save(target).getId());
    }

    /**
     * Loads a revision through a pointer and verifies it belongs to the page. The composite FKs
     * enforce this in the database; checking here too fails early and with a clear message.
     */
    private PageRevision revisionOf(Page page, Long revisionId) {
        PageRevision revision = revisions.findById(revisionId)
                .orElseThrow(() -> new IllegalStateException("Revision " + revisionId + " von Seite " + page.getId() + " fehlt"));
        if (!page.getId().equals(revision.getPageId())) {
            throw new IllegalStateException("Revision " + revisionId + " gehört nicht zu Seite " + page.getId());
        }
        return revision;
    }

    /** Flushes now so the version is bumped and DB constraint violations surface inside the method. */
    private void persist(Page page) {
        page.setUpdatedAt(LocalDateTime.now());
        try {
            pages.saveAndFlush(page);
        } catch (DataIntegrityViolationException e) {
            throw integrityConflict(page, e);
        } catch (OptimisticLockingFailureException e) {
            throw new PageConflictException("Die Seite wurde zwischenzeitlich von einer anderen Sitzung geändert. "
                    + "Bitte neu laden und erneut versuchen.", page.getId(), null);
        }
    }

    private PageConflictException integrityConflict(Page page, DataIntegrityViolationException e) {
        String cause = String.valueOf(NestedExceptionUtils.getMostSpecificCause(e).getMessage());
        if (cause.contains("pages_active_slug_idx")) {
            return new PageConflictException("Der Slug wird bereits von einer anderen veröffentlichten Seite verwendet.",
                    page.getId(), null);
        }
        if (cause.contains("pages_active_home_idx")) {
            return new PageConflictException("Es ist bereits eine andere Seite als Startseite veröffentlicht.",
                    page.getId(), null);
        }
        throw e;
    }

    private void audit(String action, Page page, String details) {
        auditLogService.log(action, "PAGE", String.valueOf(page.getId()), details);
    }

    private static PageSummary summary(Page page, Map<Long, PageRevision> byId) {
        PageRevision draft = byId.get(page.getDraftRevisionId());
        PageRevision published = byId.get(page.getPublishedRevisionId());
        return new PageSummary(page.getId(), stateOf(page), page.getVersion(), page.getActiveSlug(), page.isActiveIsHome(),
                draft == null ? null : draft.getSlug(), draft == null ? null : draft.getTitle(),
                published == null ? null : published.getTitle(), page.getPublishedAt(), page.getUpdatedAt());
    }

    private PageView view(Page page) {
        PageRevision draft = page.getDraftRevisionId() == null ? null : revisionOf(page, page.getDraftRevisionId());
        PageRevision published = page.getPublishedRevisionId() == null ? null
                : page.getPublishedRevisionId().equals(page.getDraftRevisionId()) ? draft
                : revisionOf(page, page.getPublishedRevisionId());
        return new PageView(page.getId(), stateOf(page), page.getVersion(), page.getDraftRevisionId(),
                page.getPublishedRevisionId(), page.getPublishedAt(), page.getActiveSlug(), page.isActiveIsHome(),
                revisionView(draft), revisionView(published), page.getCreatedAt(), page.getUpdatedAt());
    }

    private static RevisionView revisionView(PageRevision revision) {
        if (revision == null) {
            return null;
        }
        return new RevisionView(revision.getId(), revision.getPageId(), revision.getSlug(), revision.getTitle(),
                revision.isHome(), revision.getContent(), revision.getTranslationsSnapshot(), revision.getCreatedAt());
    }

    private static PageRevision newRevision(Long pageId, PageDraft draft) {
        PageRevision revision = new PageRevision();
        revision.setPageId(pageId);
        apply(revision, draft);
        return revision;
    }

    private static void apply(PageRevision revision, PageDraft draft) {
        revision.setSlug(draft.slug());
        revision.setTitle(draft.title());
        revision.setHome(draft.home());
        revision.setContent(draft.content());
        revision.setTranslationsSnapshot(draft.translationsSnapshot());
    }

    static PageDraft validated(PageDraft draft) {
        if (draft == null) {
            throw new PageValidationException("Seitendaten fehlen.");
        }
        String slug = draft.slug() == null ? "" : draft.slug().trim();
        if (slug.isEmpty() || slug.length() > MAX_SLUG_LENGTH || !SLUG.matcher(slug).matches()) {
            throw new PageValidationException("Ungültiger Slug: erlaubt sind Kleinbuchstaben, Ziffern und einzelne "
                    + "Bindestriche (max. " + MAX_SLUG_LENGTH + " Zeichen).");
        }
        String title = draft.title() == null ? "" : draft.title().trim();
        if (title.isEmpty() || title.length() > MAX_TITLE_LENGTH) {
            throw new PageValidationException("Der Titel ist erforderlich (max. " + MAX_TITLE_LENGTH + " Zeichen).");
        }
        if (!storableText(title)) {
            throw new PageValidationException("Der Titel enthält ein Zeichen, das nicht gespeichert werden kann "
                    + "(U+0000 oder ein unvollständiges Unicode-Zeichen).");
        }
        return new PageDraft(slug, title, draft.home(),
                content(draft.content()), translations(draft.translationsSnapshot()));
    }

    // Only the shape is checked here (array / object, size, storability). What a section must look
    // like is the section schema's business (#34).

    /** The ordered list of sections: a JSON array; absent or null means no sections yet. */
    private static JsonNode content(JsonNode raw) {
        if (raw == null || raw.isNull()) {
            return JsonNodeFactory.instance.arrayNode();
        }
        if (!raw.isArray()) {
            throw new PageValidationException("'content' muss ein JSON-Array (die Liste der Abschnitte) sein.");
        }
        return storable(raw, "content");
    }

    /** The translations at the time of the revision: a JSON object keyed by language; absent or null means none. */
    private static JsonNode translations(JsonNode raw) {
        if (raw == null || raw.isNull()) {
            return null;
        }
        if (!raw.isObject()) {
            throw new PageValidationException("'translationsSnapshot' muss ein JSON-Objekt sein.");
        }
        return storable(raw, "translationsSnapshot");
    }

    /** Enforces the size limit and rejects what jsonb cannot hold or would silently change. */
    private static JsonNode storable(JsonNode document, String field) {
        if (document.toString().length() > MAX_JSON_LENGTH) {
            throw new PageValidationException("'" + field + "' ist zu groß (max. " + MAX_JSON_LENGTH + " Zeichen).");
        }
        if (holdsUnstorableValue(document)) {
            throw new PageValidationException("'" + field + "' enthält einen Wert, der nicht gespeichert werden kann "
                    + "(U+0000, ein unvollständiges Unicode-Zeichen oder eine Zahl außerhalb des Zahlenbereichs).");
        }
        return document;
    }

    /**
     * jsonb refuses U+0000 in strings and property names (a database error, not a 400, if it got that
     * far), a number that overflowed to Infinity would be written back as the string "Infinity", and
     * text with an unpaired surrogate is stored with a '?' in its place (see {@link #storableText}).
     */
    private static boolean holdsUnstorableValue(JsonNode node) {
        if (node.isString()) {
            return !storableText(node.stringValue());
        }
        if (node.isFloatingPointNumber()) {
            return !Double.isFinite(node.doubleValue());
        }
        if (node.isObject()) {
            for (Map.Entry<String, JsonNode> property : node.properties()) {
                if (!storableText(property.getKey()) || holdsUnstorableValue(property.getValue())) {
                    return true;
                }
            }
        } else if (node.isArray()) {
            for (JsonNode element : node.values()) {
                if (holdsUnstorableValue(element)) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * Text the database keeps exactly as sent: no U+0000 (Postgres refuses it in text and jsonb), and no
     * unpaired surrogate (it has no UTF-8 encoding, so the driver writes '?' and the stored page would
     * silently differ from the one that was saved). A valid surrogate pair, e.g. an emoji, is fine.
     */
    private static boolean storableText(String text) {
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\0' || Character.isLowSurrogate(c)) {
                return false;
            }
            if (Character.isHighSurrogate(c)) {
                if (i + 1 == text.length() || !Character.isLowSurrogate(text.charAt(i + 1))) {
                    return false;
                }
                i++;
            }
        }
        return true;
    }
}
