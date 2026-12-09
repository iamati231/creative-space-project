-- V13: where a page came from (Issue #33, Epic #24).
--
-- The Settings-to-Pages migration keeps a mirror of the legacy content (the home page, the blog index and
-- one page per blog post) in these tables until the site is switched over. legacy_ref names what a mirror
-- page stands for ('home', 'blog-index', 'blog-post:<index>'); it is what lets the migration find, rebuild
-- and check its own pages without ever touching a page an editor created (legacy_ref IS NULL).
--
-- UNIQUE: one mirror page per legacy source. PostgreSQL allows any number of NULLs in a unique column, so
-- editor-created pages are not affected.

ALTER TABLE pages ADD COLUMN legacy_ref TEXT;

ALTER TABLE pages ADD CONSTRAINT pages_legacy_ref_key UNIQUE (legacy_ref);
