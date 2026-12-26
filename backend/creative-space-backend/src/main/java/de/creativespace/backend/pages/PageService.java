package de.creativespace.backend.pages;

import de.creativespace.backend.audit.AuditLogService;
import de.creativespace.backend.settings.CutoverGate;
import de.creativespace.backend.settings.LegacyWriteLock;
import de.creativespace.backend.settings.SettingsService;
import de.creativespace.backend.settings.UnpublishedPosts;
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
import java.util.TreeSet;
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
     * object keyed by language and {@code seo} a JSON object with a fixed set of keys (title, description,
     * keywords, ogTitle, ogDescription, ogImage, canonicalUrl, robotsIndex); all three are structured
     * documents, not JSON text. {@code navOrder} is not negative.
     */
    public record PageDraft(String slug, String title, boolean home, PageType type, boolean navVisible, int navOrder,
                            JsonNode seo, JsonNode content, JsonNode translationsSnapshot) {

        /** An ordinary page that is shown in the navigation at position 0 and has no SEO fields of its own. */
        public PageDraft(String slug, String title, boolean home, JsonNode content, JsonNode translationsSnapshot) {
            this(slug, title, home, PageType.STANDARD, true, 0, null, content, translationsSnapshot);
        }
    }

    public record RevisionView(Long id, Long pageId, String slug, String title, boolean home, PageType type,
                               boolean navVisible, int navOrder, JsonNode seo, JsonNode content,
                               JsonNode translationsSnapshot, LocalDateTime createdAt) {}

    /** The complete current state of a page: returned by every admin operation and by a 409. */
    public record PageView(Long id, PageState state, Long version, Long draftRevisionId, Long publishedRevisionId,
                           LocalDateTime publishedAt, String activeSlug, boolean activeHome,
                           RevisionView draft, RevisionView published,
                           LocalDateTime createdAt, LocalDateTime updatedAt) {}

    /**
     * Lightweight row for the admin list (no content). {@code title} and {@code slug} name the row: those of the published
     * revision, else of the draft, else (neither) of the newest revision; null if the page has no revision left.
     */
    public record PageSummary(Long id, PageState state, Long version, String activeSlug, boolean activeHome,
                              String draftSlug, String draftTitle, String publishedTitle,
                              LocalDateTime publishedAt, LocalDateTime updatedAt, String title, String slug) {}

    /** What an anonymous visitor may see: published revision data only, never the draft. */
    public record PublicPageView(String slug, String title, boolean home, PageType type, boolean navVisible,
                                 int navOrder, JsonNode seo, JsonNode content, JsonNode translations,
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
    /** The SEO text fields and their maximum length in characters; {@code robotsIndex} (a boolean) is the only other key. */
    static final Map<String, Integer> SEO_TEXT_LIMITS = Map.of("title", 255, "ogTitle", 255,
            "description", 1000, "ogDescription", 1000, "keywords", 500, "ogImage", 2048, "canonicalUrl", 2048);
    private static final String SEO_ROBOTS_INDEX = "robotsIndex";
    /** What a section must look like (#34). Loaded with the class: a missing or broken schema stops the application from starting. */
    private static final SectionSchemaValidator SECTIONS = SectionSchemaValidator.shared();

    private final PageRepository pages;
    private final PageRevisionRepository revisions;
    private final AuditLogService auditLogService;
    private final SettingsService settings;

    public PageService(PageRepository pages, PageRevisionRepository revisions, AuditLogService auditLogService,
                       SettingsService settings) {
        this.pages = pages;
        this.revisions = revisions;
        this.auditLogService = auditLogService;
        this.settings = settings;
    }

    // ── Admin operations ──────────────────────────────────────────────────────

    @Transactional
    public PageView createPage(PageDraft draft) {
        return createPage(draft, null);
    }

    /**
     * {@code legacyRef} marks a page the Settings migration owns (#33); it is null for every page an editor creates. The
     * migration copies what the Settings hold and does not fail on content that breaks the section schema or holds a URL
     * that may not be used: the pages keep every other rule, and {@code verify} reports the violations and holds the
     * cutover back (#34, #83).
     */
    @Transactional
    PageView createPage(PageDraft draft, String legacyRef) {
        PageDraft valid = validated(draft, legacyRef == null);
        Page created = new Page();
        created.setLegacyRef(legacyRef);
        Page page = pages.save(created);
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

    /**
     * Publishing is a write like any other: the draft is checked against the section schema (#34) and for URLs that may
     * not be used (#83) first, so a draft that predates the rules, or was written when they were looser, is refused with the
     * reason (400) and the page stays as it was. Only the Settings migration publishes without the check, see
     * {@link #publishMigratedCopy}.
     */
    @Transactional
    public PageView publish(Long pageId, long expectedVersion) {
        return publish(pageId, expectedVersion, true);
    }

    /**
     * The Settings migration's own publish of the copy it has just made (#33). The copy carries what the Settings hold,
     * whatever the section schema or the URL rules think of it (see {@link #createPage(PageDraft, String)}): {@code verify}
     * reports it and the cutover gate holds back until it is fixed. Nothing else calls this; an editor's publish always
     * checks, and a {@code legacy_ref} on the page is no exemption.
     */
    @Transactional
    PageView publishMigratedCopy(Long pageId, long expectedVersion) {
        return publish(pageId, expectedVersion, false);
    }

    private PageView publish(Long pageId, long expectedVersion, boolean checkContent) {
        Page page = load(pageId, expectedVersion);
        Long draftId = page.getDraftRevisionId();
        if (draftId == null || draftId.equals(page.getPublishedRevisionId())) {
            throw conflict("Es gibt keinen unveröffentlichten Entwurf, der veröffentlicht werden könnte.", page);
        }
        PageRevision draft = revisionOf(page, draftId);
        if (checkContent) {
            requireValidContent(draft);
        }
        if (pages.existsOtherWithActiveSlug(draft.getSlug(), page.getId())) {
            throw conflict("Der Slug '" + draft.getSlug() + "' wird bereits von einer anderen veröffentlichten Seite verwendet.", page);
        }
        if (draft.isHome() && pages.existsOtherActiveHome(page.getId())) {
            throw conflict("Es ist bereits eine andere Seite als Startseite veröffentlicht.", page);
        }
        page.setPublishedRevisionId(draftId);
        String oldSlug = page.getActiveSlug();
        if (oldSlug != null && !oldSlug.equals(draft.getSlug())) {
            page.setPreviousSlug(oldSlug);
        }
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
        // A restore is a write: an old revision that the schema or the URL rules no longer accept is refused with the reason, not brought back.
        requireValidContent(source);
        // Copies of the trees, so the draft and the (possibly published) source never share a node.
        writeDraft(page, new PageDraft(source.getSlug(), source.getTitle(), source.isHome(), source.getPageType(),
                source.isNavVisible(), source.getNavOrder(), copy(source.getSeo()), source.getContent().deepCopy(),
                copy(source.getTranslationsSnapshot())));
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
        // A page with neither pointer (unpublished, or its only draft discarded) is named after its newest revision.
        List<Long> unpointed = all.stream().filter(p -> stateOf(p) == PageState.UNPUBLISHED).map(Page::getId).toList();
        Map<Long, PageRevision> newest = unpointed.isEmpty() ? Map.of() : revisions.findNewestOfPages(unpointed)
                .stream().collect(Collectors.toMap(PageRevision::getPageId, Function.identity()));
        return all.stream().map(p -> summary(p, byId, newest)).toList();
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
        if (isWithdrawnPost(page)) {
            throw new PageNotFoundException("Seite nicht gefunden");
        }
        PageRevision published = revisionOf(page, page.getPublishedRevisionId());
        return new PublicPageView(page.getActiveSlug(), published.getTitle(), page.isActiveIsHome(),
                published.getPageType(), published.isNavVisible(), published.getNavOrder(), published.getSeo(),
                published.getContent(), published.getTranslationsSnapshot(), page.getPublishedAt());
    }

    /** Whether the page under this slug is one {@link #getPublicPage} holds back, though it is still published. */
    @Transactional(readOnly = true)
    public boolean isWithdrawn(String slug) {
        return pages.findByActiveSlug(slug).filter(this::isWithdrawnPost).isPresent();
    }

    // ── Internals ─────────────────────────────────────────────────────────────

    /**
     * Whether this is the mirror page of a blog post the Settings no longer publish. Until the cutover the Settings decide
     * what the public sees, and the mirror only follows them at its next rebuild (never, once a mirror page was edited), so
     * they are asked on every read. Pages made in the editor have no {@code legacy_ref} and are never held back.
     * <p>
     * Which post a page mirrors is read from the revision the migration created, so editing the page does not change the answer.
     */
    private boolean isWithdrawnPost(Page page) {
        if (page.getLegacyRef() == null || !page.getLegacyRef().startsWith(LegacyContentMapper.POST_PREFIX)
                || LegacyWriteLock.isTrue(settings.getOrNull(CutoverGate.KEY))) {
            return false;
        }
        PageRevision created = revisions.findFirstByPageIdOrderByIdAsc(page.getId())
                .orElseThrow(() -> new IllegalStateException("Seite " + page.getId() + " hat keine Revision"));
        for (JsonNode section : created.getContent()) {
            if (LegacyContentMapper.POST_TYPE.equals(section.path("type").asString(""))) {
                return !UnpublishedPosts.publishes(settings.getOrNull(UnpublishedPosts.POSTS_KEY),
                        section.path("content").get("title"));
            }
        }
        return true;   // a mirrored post without its post section cannot be matched to a post: not shown
    }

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

    private static PageSummary summary(Page page, Map<Long, PageRevision> byId, Map<Long, PageRevision> newest) {
        PageRevision draft = byId.get(page.getDraftRevisionId());
        PageRevision published = byId.get(page.getPublishedRevisionId());
        PageRevision named = published != null ? published : draft != null ? draft : newest.get(page.getId());
        return new PageSummary(page.getId(), stateOf(page), page.getVersion(), page.getActiveSlug(), page.isActiveIsHome(),
                draft == null ? null : draft.getSlug(), draft == null ? null : draft.getTitle(),
                published == null ? null : published.getTitle(), page.getPublishedAt(), page.getUpdatedAt(),
                named == null ? null : named.getTitle(), named == null ? null : named.getSlug());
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
                revision.isHome(), revision.getPageType(), revision.isNavVisible(), revision.getNavOrder(),
                revision.getSeo(), revision.getContent(), revision.getTranslationsSnapshot(), revision.getCreatedAt());
    }

    private static JsonNode copy(JsonNode document) {
        return document == null ? null : document.deepCopy();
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
        revision.setPageType(draft.type());
        revision.setNavVisible(draft.navVisible());
        revision.setNavOrder(draft.navOrder());
        revision.setSeo(draft.seo());
        revision.setContent(draft.content());
        revision.setTranslationsSnapshot(draft.translationsSnapshot());
    }

    static PageDraft validated(PageDraft draft) {
        return validated(draft, true);
    }

    /**
     * Every rule of a page write. {@code checkContent} false leaves out the two that judge what the sections say, the section
     * schema (#34) and the URLs (#83), for the writers that carry content over as it is: the Settings migration, which reports
     * it instead, and the import of a revision that is only history. What is current (see {@link #requireValidContent}) is
     * always checked.
     */
    static PageDraft validated(PageDraft draft, boolean checkContent) {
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
        if (draft.type() == null) {
            throw new PageValidationException("Der Seitentyp fehlt.");
        }
        if (draft.navOrder() < 0) {
            throw new PageValidationException("'navOrder' darf nicht negativ sein.");
        }
        PageDraft valid = new PageDraft(slug, title, draft.home(), draft.type(), draft.navVisible(), draft.navOrder(),
                seo(draft.seo()), content(draft.content(), checkContent), translations(draft.translationsSnapshot()));
        if (checkContent) {
            PageUrls.require(valid.seo(), valid.content(), valid.translationsSnapshot());
        }
        return valid;
    }

    /**
     * What a stored revision must satisfy before it becomes the draft (restore) or what the site serves (publish): the section
     * schema and the URL rules, which a revision can predate. The first violation is the answer (400), with its place in it.
     */
    private static void requireValidContent(PageRevision revision) {
        SECTIONS.check(revision.getContent());
        PageUrls.require(revision.getSeo(), revision.getContent(), revision.getTranslationsSnapshot());
    }

    /**
     * The ordered list of sections: a JSON array; absent or null means no sections yet. Checked for the shape (array, size,
     * storability) first and then, when {@code checkContent}, against the section schema (#34). The check only accepts or
     * refuses: the node that comes back is the node that went in.
     */
    private static JsonNode content(JsonNode raw, boolean checkContent) {
        if (raw == null || raw.isNull()) {
            return JsonNodeFactory.instance.arrayNode();
        }
        if (!raw.isArray()) {
            throw new PageValidationException("'content' muss ein JSON-Array (die Liste der Abschnitte) sein.");
        }
        JsonNode content = storable(raw, "content");
        if (checkContent) {
            SECTIONS.check(content);
        }
        return content;
    }

    /**
     * The SEO fields: a JSON object with a fixed set of keys, absent or null meaning none. Text fields are
     * limited in length (a page title in a search result is cut at far less); {@code robotsIndex} is a boolean.
     * An unknown key is an error rather than stored: a misspelt field would silently do nothing.
     */
    private static JsonNode seo(JsonNode raw) {
        if (raw == null || raw.isNull()) {
            return null;
        }
        if (!raw.isObject()) {
            throw new PageValidationException("'seo' muss ein JSON-Objekt sein.");
        }
        for (Map.Entry<String, JsonNode> field : raw.properties()) {
            String key = field.getKey();
            JsonNode value = field.getValue();
            Integer limit = SEO_TEXT_LIMITS.get(key);
            if (limit != null) {
                if (!value.isString()) {
                    throw new PageValidationException("'seo." + key + "' muss ein Text sein.");
                }
                if (value.stringValue().length() > limit) {
                    throw new PageValidationException("'seo." + key + "' ist zu lang (max. " + limit + " Zeichen).");
                }
            } else if (SEO_ROBOTS_INDEX.equals(key)) {
                if (!value.isBoolean()) {
                    throw new PageValidationException("'seo." + key + "' muss true oder false sein.");
                }
            } else {
                String shown = key.length() > 40 ? key.substring(0, 40) + "…" : key;
                throw new PageValidationException("'seo' enthält den unbekannten Schlüssel '" + shown + "' (erlaubt: "
                        + Stream.concat(new TreeSet<>(SEO_TEXT_LIMITS.keySet()).stream(), Stream.of(SEO_ROBOTS_INDEX))
                                .collect(Collectors.joining(", ")) + ").");
            }
        }
        return storable(raw, "seo");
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
    static boolean storableText(String text) {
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
