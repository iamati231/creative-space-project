-- V14: the rows the legacy write lock and the cutover switch live in (Issue #33, Epic #24).
--
-- LegacyWriteLock reads system.pages.legacyWriteLock with SELECT ... FOR SHARE inside every guarded write and
-- keeps that row lock until the write commits. Switching the lock on is an update of the same row, so it waits
-- for every write in flight, and a write that starts afterwards sees the flag. A row that does not exist cannot
-- be locked, so it is created here (off) instead of by the first migration run; system.pages.cutover is seeded
-- with it. Both are migration markers (category MIGRATION, which no public endpoint serves); the descriptions
-- are the ones the migration itself would have written.
--
-- ON CONFLICT DO NOTHING: a database that already ran the migration (or has the rows for any other reason)
-- keeps its values.

INSERT INTO settings (setting_key, setting_value, category, description, version)
VALUES ('system.pages.legacyWriteLock', 'false', 'MIGRATION',
        'true sperrt Schreibzugriffe auf content.* und seo.* samt Übersetzungen', 0),
       ('system.pages.cutover', 'false', 'MIGRATION',
        'true, sobald die Website die Seiten statt der Einstellungen liest', 0)
ON CONFLICT (setting_key) DO NOTHING;
