-- V12: Page metadata on revisions - type, navigation and SEO (Issue #33, slice 33a; Epic #24).
--
-- A page's type, its place in the navigation and its SEO fields are part of what is published, so they
-- belong to the revision like slug and title: a published revision keeps the metadata it was published
-- with (published revisions are never modified), and restoring a revision brings its metadata back.
--
--   * page_type tells the public site how to route and render the page: an ordinary page, a blog post,
--     the blog index. A CHECK keeps the set closed; a new type needs a migration, which is the point.
--   * nav_visible / nav_order drive the navigation derived from the published pages. They are typed
--     columns because the navigation filters and orders by them.
--   * seo is one JSONB object (title, description, keywords, ogTitle, ogDescription, ogImage,
--     canonicalUrl, robotsIndex): it is only ever read and written as a whole, and eight mostly empty
--     columns would say nothing the object does not. The service validates the keys and their lengths;
--     the database guarantees "NULL or an object", the same contract as translations_snapshot.
--
-- Rows that exist already (none outside development yet) become ordinary pages shown in the navigation.
ALTER TABLE page_revisions
    ADD COLUMN page_type   VARCHAR(20) NOT NULL DEFAULT 'STANDARD',
    ADD COLUMN nav_visible BOOLEAN     NOT NULL DEFAULT TRUE,
    ADD COLUMN nav_order   INTEGER     NOT NULL DEFAULT 0,
    ADD COLUMN seo         JSONB,
    ADD CONSTRAINT page_revisions_page_type_valid
        CHECK (page_type IN ('STANDARD', 'BLOG_POST', 'BLOG_INDEX')),
    ADD CONSTRAINT page_revisions_nav_order_not_negative
        CHECK (nav_order >= 0),
    ADD CONSTRAINT page_revisions_seo_is_object
        CHECK (seo IS NULL OR jsonb_typeof(seo) = 'object');
