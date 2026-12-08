-- V11: Pages with a Draft/Publish workflow (Issue #32, Epic #24).
--
-- pages and page_revisions reference each other: a page points at its draft and at its published
-- revision, and every revision belongs to exactly one page (page_id).
--
--   * Composite FKs (revision_id, id) -> page_revisions(id, page_id) make the DATABASE reject a
--     pointer to another page's revision; a single-column FK could not express that.
--   * Both pointer FKs are DEFERRABLE INITIALLY DEFERRED, so one transaction can create a page and
--     its first revision, or move a pointer and delete the orphaned draft revision, in any order.
--   * active_slug / active_is_home are only set while a page is published. The partial unique
--     indexes therefore make "one published page per slug" and "one published home page" a
--     database guarantee, while historical revisions carry no unique constraint on slug.
--   * The CHECK constraints make impossible pointer combinations unrepresentable.
--
-- The documents of a revision are JSONB, not TEXT:
--   * content is the page's ordered list of sections, so it must be a JSON array
--     (page_revisions_content_is_array); the order of the array elements is preserved.
--   * translations_snapshot is NULL or a JSON object keyed by language
--     (page_revisions_translations_is_object); JSON null is not a valid snapshot.
--   * jsonb normalises what it stores: whitespace, the order of object keys and the spelling of
--     numbers (1e2 is stored as 100) are not preserved, and for duplicate object keys only the last
--     survives. A revision is therefore semantically, not byte-for-byte, what was saved. The
--     service rejects duplicate keys and U+0000 (which jsonb cannot store) before they get here.
--   * No GIN index: nothing queries inside these documents. Add one together with the first query
--     that needs it.
--
-- State, derived from the two pointers (see PageService):
--   published NULL,     draft non-NULL  -> DRAFT (never published, or unpublished with a draft)
--   published non-NULL, draft = pub     -> PUBLISHED
--   published non-NULL, draft <> pub    -> PUBLISHED_WITH_DRAFT
--   published NULL,     draft NULL      -> UNPUBLISHED (no draft; revisions stay in the history)
--
-- published_at is set by the first publish and never changed or cleared afterwards.

CREATE TABLE pages (
    id                    BIGSERIAL PRIMARY KEY,
    draft_revision_id     BIGINT,
    published_revision_id BIGINT,
    published_at          TIMESTAMP,
    active_slug           TEXT,
    active_is_home        BOOLEAN   NOT NULL DEFAULT FALSE,
    version               BIGINT    NOT NULL DEFAULT 0,
    created_at            TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT pages_published_requires_draft
        CHECK (published_revision_id IS NULL OR draft_revision_id IS NOT NULL),
    CONSTRAINT pages_active_slug_iff_published
        CHECK ((active_slug IS NULL) = (published_revision_id IS NULL)),
    CONSTRAINT pages_home_requires_published
        CHECK (NOT active_is_home OR published_revision_id IS NOT NULL)
);

CREATE TABLE page_revisions (
    id                    BIGSERIAL PRIMARY KEY,
    page_id               BIGINT    NOT NULL REFERENCES pages (id),
    slug                  TEXT      NOT NULL,
    title                 TEXT      NOT NULL,
    is_home               BOOLEAN   NOT NULL DEFAULT FALSE,
    content               JSONB     NOT NULL DEFAULT '[]'::jsonb,
    translations_snapshot JSONB,
    created_at            TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT page_revisions_page_uniq UNIQUE (id, page_id),
    CONSTRAINT page_revisions_content_is_array
        CHECK (jsonb_typeof(content) = 'array'),
    CONSTRAINT page_revisions_translations_is_object
        CHECK (translations_snapshot IS NULL OR jsonb_typeof(translations_snapshot) = 'object')
);

CREATE INDEX idx_page_revisions_page_id ON page_revisions (page_id, id DESC);

ALTER TABLE pages
    ADD CONSTRAINT pages_draft_fk FOREIGN KEY (draft_revision_id, id)
        REFERENCES page_revisions (id, page_id) DEFERRABLE INITIALLY DEFERRED,
    ADD CONSTRAINT pages_pub_fk FOREIGN KEY (published_revision_id, id)
        REFERENCES page_revisions (id, page_id) DEFERRABLE INITIALLY DEFERRED;

CREATE UNIQUE INDEX pages_active_slug_idx ON pages (active_slug) WHERE active_slug IS NOT NULL;
CREATE UNIQUE INDEX pages_active_home_idx ON pages (active_is_home) WHERE active_is_home = TRUE;
