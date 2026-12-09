# Epic #24 · #33 (24.2.2) — Settings → Pages data migration: design

Status: draft, ready to implement · 2026-12-09 · builds on #32 (PR #76) · feeds #34, 24.3.1, 24.4.4

Everything the issue text leaves open, or where it contradicts what #32 built, is decided here and marked **⚑**.
The ⚑ items are collected in [Assumptions to confirm or correct](#10-assumptions-to-confirm-or-correct).
Everything else is read from the code as it is today.

## 1. Goal, non-goals, anti-goals

**Goal.** Copy the site's implicit content (Settings keys and `translations` rows) into the `pages` model of #32, so that
24.3.1 can switch the public site over without content loss and with a proven way back.

**Non-goals.** No frontend change: the public site keeps reading Settings (Phase 2). No new editor. No legacy key is
removed (24.4.4). Header, footer and their link lists stay site-wide Settings (24.2.7 / 24.3.5 own them).

**Anti-goals** (a failure even if the tests pass): a migration that can publish a draft, change a legacy key or translation
row, silently drop content, or damage data created in the new CMS after the cutover.

## 2. What exists today (verified in code)

| Source | Shape | Consumer |
|---|---|---|
| `content.hero.*`, `about.*`, `services.*`, `portfolio.*`, `blog.sectionTitle`/`readMoreLabel`, `contact.*` | strings and JSON-in-string (arrays/objects) | `ContentContext.buildContent`: `parse` falls back to `[]`/`{}` on invalid JSON, `str` to `''` |
| `content.page.blockOrder` | `[{id, enabled}]` — the only visibility switch (**there are no `content.*.visible` keys**) | `App.js MainSite`: renders enabled entries in order; an unknown id renders nothing |
| `content.page.customSections` | `[{id: "custom-<slug>-<4 digits>", title, template: text\|cards, heading, text, cards[], button}]` | `MainSite`, only when the id is in `blockOrder` |
| `content.blog.posts` | `[{title, excerpt, content, image, author, date, published?}]`, no ids; the URL slug is computed at render time as `slugify(title)` or `post-<index in the visible list>`; drafts are `published:false` and hidden **client-side only** | `BlogDetailPage`, Blog section |
| `seo.*` (8 keys) | strings | **nothing on the public site** (only admin `SeoSettings`); the keys are orphaned |
| `feature.*` | strings | `useSettings().getFeatureEnabled` |
| `translations` | rows `(key, lang, value, category)`. Content rows use the full Settings key (`content.hero.title`) or a leaf path into a JSON setting (`content.services.items.0.title`, `content.blog.posts.2.title`). A row for the *whole* JSON key (`content.services.items` = JSON text) replaces the setting for that language; leaf rows only apply when no whole row exists. BlogManager also leaves temp rows `content.blog.posts.draft.<i>.<field>`. | `ContentContext` (base language always `de`) |

Public read paths today: `GET /api/public/content` (every `CONTENT` setting, raw) and `GET /api/public/translations/{lang}`
(the whole table for a language). Write paths: `PUT /api/admin/settings/{key}`, `…/bulk`, `…/{key}/draft|publish`,
`POST/DELETE /api/admin/translations…`.

## 3. Where the issue text and #32's schema disagree — decisions

| Issue wording | #32 as built | Decision |
|---|---|---|
| `sections_snapshot` | `page_revisions.content`, a JSONB array | Sections live in `content`. |
| `page_sections` rows (ID registry) | not created | ⚑ No table. A section's id is `content[*].id`; uniqueness comes from deterministic UUIDs (§4). |
| `BLOG_POST`/`BLOG_INDEX` page types, `nav_visible`/`nav_order`, SEO columns | not in V11 | ⚑ **V12** (slice 33a) adds to `page_revisions`: `page_type` (`STANDARD`/`BLOG_POST`/`BLOG_INDEX`, CHECK), `nav_visible`, `nav_order` (≥ 0), `seo` (JSONB object). **V13** (slice 33b) adds `pages.legacy_ref` (nullable, unique). SEO is one JSONB object, not eight nullable columns: it is only ever read as a whole. |
| `content.*.visible` | does not exist | `blockOrder[].enabled` → `visible`. |
| "Migration writes old Settings AND new tables" | — | The migration only **reads** Settings and translation rows and never writes them (AC: legacy keys unchanged). The "dual-write" phase is realised by the re-runnable sync in §6. |
| Feature flags "copied" | — | ⚑ Not copied. They stay `feature.*` settings; the migration verifies them untouched. The renderer (#34) must keep honouring them. |
| UUID translation keys "next to the old keys" | translations are per revision (`translations_snapshot`) | New keys exist **only** inside `translations_snapshot`; the `translations` table is never touched. This also keeps draft text out of `/api/public/translations/*` by construction. |

## 4. Target model

Pages created (each carries `legacy_ref`):

| `legacy_ref` | slug | type | nav | state |
|---|---|---|---|---|
| `home` | `home` (`is_home`) | `STANDARD` | visible, order 0 | published. Title "Startseite" ⚑. `seo` = the `seo.*` keys, blank ones omitted: `metaTitle` → `title`, `metaDescription` → `description`, the others keep their names; `robotsIndex` → boolean (trimmed, case-insensitive `false` is false, any other non-blank text true). A value over its limit is cut and reported (`SEO_TRUNCATED`). |
| `blog-index` | `blog` | `BLOG_INDEX` | visible iff the header `navLinks` contain `#blog` or `/blog` (order = its index there) | published iff `feature.blog.enabled` is on by the site's own rule (`getFeatureEnabled`: absent, or `true` in any case; `false`, empty, `0`, `yes` are off), otherwise draft ⚑ (`BLOG_FEATURE_OFF`). Fixes the dead `/blog` breadcrumb target. |
| `blog-post:<i>` | see slugs | `BLOG_POST` | hidden | published iff `published !== false`; a draft post gets **only a draft revision** (`published_revision_id` stays NULL). Never published by the migration. |

**Section object** (element of `content`):

```json
{"id":"<uuid>","type":"services","variant":"default","visible":true,"anchor":"services","content":{ … }}
```

- `type` is lower case ⚑: `hero`, `about`, `services`, `portfolio`, `blog`, `contact`, `custom`, plus the new `blog-post`
  (the body of a post page; #34 must register it). `variant` is `default`; for `custom` it is the legacy `template` (`text`/`cards`;
  any other value renders like `text` on the site, so it becomes `text` and is reported: `CUSTOM_TEMPLATE_UNKNOWN`).
- `id` is `UUID.nameUUIDFromBytes("<legacy_ref>/<anchor>")` (version 3): deterministic, so a rebuild with unchanged input yields
  byte-identical documents and stable translation keys. Sections the editor creates later get random UUIDs.
- `anchor` is the built-in key (`hero`…`contact`) or the custom section's legacy id; it keeps `#services` and `#custom-…` links working.
- `content` has today's `buildContent` shape with JSON values parsed, minus `blog.posts` (they become pages). Unknown extra keys
  inside JSON values or post objects are carried over untouched. Invalid JSON becomes the fallback the site renders today
  (`[]`/`{}`) plus a report warning; the raw text stays in Settings.
- Order is `blockOrder` order, read like the site reads it: `enabled` by JavaScript truthiness, an empty or non-array `blockOrder` means
  the six built-ins in default order (`BLOCK_ORDER_FALLBACK`). A repeated id is kept once, at the first entry that would render
  (else at the first entry; `BLOCK_DUPLICATE`). Built-ins missing from `blockOrder` and custom sections
  not listed in it are **appended with `visible:false`** (today they render nothing; their content is kept); ids that exist nowhere
  are reported and skipped.
- A post page holds one `blog-post` section: `{title, excerpt, content, image, author, date}` plus unknown extra fields. `date` stays the raw string.

**Slugs** (shape rules of #32: `[a-z0-9]+(-[a-z0-9]+)*`, ≤ 100). Reserved first: `home`, `blog`. Then published posts in
array order, then drafts: `slugify(title)`, or `post-<n>` when that is empty (`n` = index in the *published* list, as `BlogDetailPage`
computes it today; for drafts the index in the full list). A taken slug gets `-2`, `-3`, … and is listed in the report. Slugs over 100
characters are cut at a hyphen. Published posts therefore keep the URL they have today whenever it was unique. Post title: trimmed
`title`, else "Beitrag <n>", cut to 255 (warning).

## 5. Translation rewrite

Input: all rows whose key starts with `content.` (any category); language `de` is the base (the site never applies `de` rows) and only counted.
Header/footer rows (`content.header.*`, `content.footer.*`) and non-`content.` keys are out of scope and untouched.

1. For every migrated source setting `K` and language `L`, compute the **effective** value exactly as the frontend does: a whole row
   `(K, L)` wins (parsed when the setting is JSON), otherwise leaf rows `K.<path>` are laid over the base value (a Java port of
   `applyNestedJsonTranslations`, pinned by tests that mirror `translationUtils.test.js`).
2. Walk the base value's string leaves. When `effective_L(path) ≠ base(path)`, emit
   `translations_snapshot[L]["section.<uuid>.<path within the section content>"] = value`. For posts the setting is
   `content.blog.posts`, leaf path `<i>.<field>` → the post page's `blog-post` section, path `<field>`.
3. The `blog` section exists on the home page and on the index page; its labels are emitted into both snapshots.
4. Report per language: `mapped`, `identical` (equal to base, not emitted), `unmapped`. Unmapped = under a migrated root but without a
   base leaf: out-of-range index, unknown path, `…posts.draft.<i>.*` temp rows, `blockOrder` leaves, and whole rows whose structure
   diverges from the base (the leaf overlay cannot represent a different item count; the overlay part is still emitted).
   Nothing is deleted: the old rows stay and remain readable.

Draft isolation: a draft post's translations land in the snapshot of its draft revision only.

## 6. Migration mechanics

**One mechanism for migrate and sync: rebuild the mirror.** Until the cutover the new tables are a derived copy of Settings (nothing
reads or edits them), so "sync" is "rebuild", which avoids matching posts (no ids) across runs.

- `LegacyPagesMigration.run(force)` in **one transaction**, `REPEATABLE READ` (one consistent view of Settings/translations), whose
  first statement is `LOCK TABLE pages IN SHARE ROW EXCLUSIVE MODE` (two replicas starting together queue up, the second finds a
  no-op). ⚑ Not `pg_advisory_xact_lock`: at REPEATABLE READ the snapshot is taken by the first query, so an advisory lock taken
  as that query is granted only after the other run committed but leaves the waiter reading from before the commit (it then
  fails on the unique `legacy_ref`; a test demonstrates this). `LOCK TABLE` is the one statement granted before the snapshot.
  Page reads are not blocked; page writes wait the few milliseconds a run takes.
- Fingerprint = SHA-256 of **what would be stored** (the mapped pages: ref, state, slug, title, metadata, SEO, content,
  snapshot), not of the inputs. A change that maps to the same pages (a `.draft` key, header translation rows, other settings)
  therefore rebuilds nothing. Markers (Settings, category `MIGRATION`, so no public endpoint serves them):
  `system.pages.migration.sourceHash` and `system.pages.cutover` (`false` after the first run, flipped by 24.3.1). There is no
  mapper-version marker: a logic change that changes the output changes the fingerprint, one that does not needs no rebuild.
- Fingerprint equal **and** as many `legacy_ref` pages as expected → **no-op** (second run). Otherwise (or with `force`) delete the
  pages with `legacy_ref IS NOT NULL` (revisions first; the pointer FKs are deferred), re-create from the mapper output through
  `PageService` (so its slug/home/size rules and audit entries apply; a page that cannot be stored aborts the run with
  `MigrationFailedException` naming it, HTTP 422), then set the hash. A mirror page edited through the page API is not overwritten
  by a normal run (`verify` reports it); `force` rebuilds.
- `system.pages.cutover = true` → a rebuild is **refused** (`MigrationRefusedException`, HTTP 409, nothing changes, `force` too):
  after the cutover the new tables hold content that exists nowhere else. Pages without `legacy_ref` (created in the new CMS) are
  never touched.
- Any exception rolls everything back. At startup it is logged at ERROR and the app keeps running (Phase 2: the site does not read
  the new tables); the marker stays unset, so the next start retries. After the cutover the runner skips with an INFO line. ⚑
- Startup runner `LegacyPagesMigrationRunner` after both seeders (`TranslationSeeder` is `@Order(4)`; `SettingsSeeder` had no order
  and gets `@Order(10)`; the runner is `@Order(20)`; a test pins the order), switch `app.pages.legacy-migration.enabled`
  (default `true`; the test profile sets `false`: the page tests start from empty tables and the migration tests call the service).
  The report is logged as WARN lines when a run changed something.
- The pure mapper (`LegacyContentMapper`: legacy inputs → page drafts + report) has no database access and is unit-tested against
  hand-written expected documents; the service only orchestrates.

**Run** (`POST /api/admin/pages/migration/run?force=false`) returns `{outcome: CREATED|REBUILT|UNCHANGED, sourceHash, pages,
published, drafts, report}`. **Verify** (`GET /api/admin/pages/migration/verify`): recompute the expected documents from the current
inputs and diff them field by field against the stored draft revisions (state, slug, title, home, type, nav, SEO, content, snapshot;
documents compare semantically, because jsonb does not keep key order or number spelling; pages that are missing or no longer
produced). Result: `deviations[]` (must be empty before the cutover), `report` (findings and per-language translation counts: the
"unrepresentable" list an operator reviews), `sourceHashMatches`, `cutover`, `pages`.
It detects staleness and storage faults; mapper faults are caught by the fixture oracle tests (a verify that only reuses the
mapper cannot do that).

## 7. Cutover safety

- **Write lock** (`system.pages.legacyWriteLock = true`, flipped through the existing settings API; the first migration run seeds
  the row as `false`, category `MIGRATION`, so an operator finds it): `SettingsController` (`PUT {key}`, `bulk`, `draft`, `publish`)
  and `TranslationController` (`POST`, `DELETE`, `auto-translate`) answer **423** (`LegacyWriteLock`) for keys with the prefix
  `content.` or `seo.` (case-sensitive, like the keys). A `bulk` with one such key is refused as a whole. This is what makes
  "BlogManager no longer writes legacy settings after the cutover" a server-side fact, not a UI one. Seeders (they use the services)
  and other keys, including the lock row itself (the way back), are unaffected. Translation rows keyed by a leaf path without the
  `content.` prefix are not locked: the site never reads them (only `/api/public/content?lang=` for a non-`de` language does, and
  the frontend always asks for `de`). 24.3.1 sets the lock together with `cutover`.
- **Final sync under the lock:** lock → `POST /api/admin/pages/migration/run` (the rebuild above) → `verify` shows 0 deviations →
  24.3.1 switches the frontend.
- **Export / import:** `GET /api/admin/pages/export` returns one JSON document (`formatVersion`, all pages with ids, pointers,
  `legacy_ref`, all revisions). `POST /api/admin/pages/import?mode=REPLACE` restores it in one transaction (explicit ids, sequences
  re-seeded, refuses on non-empty tables without `mode=REPLACE`). Proof: an integration test against PostgreSQL exports, wipes,
  imports and exports again (documents equal, pointers and states equal). The runbook adds the `pg_dump -t pages -t page_revisions`
  variant. A run on a real staging instance is a human step ⚑; the runbook has the checklist.
- **Rollback after the cutover:** (1) export, (2) deploy the previous version (it reads the frozen Settings), (3) after the fix import
  the export. Content created in the new CMS exists only in the export, so step 1 is mandatory. Documented in
  `docs/runbook/pages-cutover.md`.

## 8. Draft isolation

- New data: draft revisions and their translations are never returned by `GET /api/pages/{slug}` (404 for draft-only pages, published
  snapshot only) and never written to the `translations` table, so `GET /api/public/translations/*` cannot contain them. Integration
  test: a page with a published and a different draft revision; none of the draft-only strings appears in either endpoint.
- **Pre-existing leak, confirmed in code:** `GET /api/public/content` returns `content.blog.posts` raw, so every post with
  `published:false` (title, excerpt, full text) is readable by anyone; the public translation endpoint serves the matching
  `content.blog.posts.<i>.*` rows too. The site only hides them client-side. A migrated draft would still be readable through the old
  endpoints until 24.4.4, so the AC "draft translations not reachable" cannot hold without closing this. Fix (slice 33c, red test first):
  the two public endpoints replace an unpublished post by a **tombstone** `{"published":false}` (array positions are kept, because the
  translation keys are index based and the client filters on `published !== false`) and drop the translation rows for those indices
  (including `…posts.draft.*`). ⚑ As built (`UnpublishedPosts`, 54 tests, red first, 16 mutations caught):
  - *Hidden* means the German original says the boolean `false` (what the Blog manager writes and what the migration follows), or
    the language's own whole-row translation does; the original decides, a translation cannot publish a draft. Only the boolean
    `false` hides, like the site's filter (`"false"`, `null`, `0` stay visible). ⚑ The one visible change: a language whose whole
    row calls a draft "published" no longer shows it (before, it showed in that language only; the Blog manager never writes that).
  - `/api/public/content` redacts the merged `content.blog.posts` (so a translated whole row too); a list with nothing to hide is
    returned byte for byte. `/api/public/translations/{lang}` drops the leaf rows of hidden posts (`content.blog.posts.<i>.*` and
    the leaf-path form `blog.posts.<i>.*`), the Blog manager's scratch rows (`…posts.draft.*`, always), and tombstones the hidden
    posts inside a whole-row translation (`content.blog.posts` and `blog.posts`).
  - A whole row that is not a post array (invalid JSON, an object, empty) shows no posts on the site, so it is served as `[]`.
  - Drafts of other settings (`….draft` rows have no category) and the new page endpoints were checked: nothing else leaks.

## 9. Slices and test plan

Three PRs, each opened after its predecessor is merged; the last one closes #33.

| Slice | Content | Main tests |
|---|---|---|
| **33a** metadata | V12; `PageDraft`/views/controller carry `page_type`, nav, `seo`; validation (type enum, `nav_order` ≥ 0, SEO keys and lengths, unknown keys rejected, enum ordinals rejected) | extends the #32 suites: round trip, 400s, public view returns type/nav/SEO of the published revision only; Flyway against PostgreSQL |
| **33b** migration | mapper, service, runner, verify, report | fixture with: custom section containing markup, post with null fields, nav label with non-ASCII, SEO override, two languages with partial translations (one whole-JSON row, one stale index, one temp row), a draft post, duplicate/colliding slugs, a section missing from `blockOrder`; **explicit field-by-field expected documents**; second run no-op (hash and documents); changed input → rebuild; mid-run failure (injected) → database unchanged; legacy keys and translation rows byte-identical before/after; drafts before = drafts after and none published; translation equivalence per language and leaf (legacy-effective vs new overlay); post-cutover rebuild refused; concurrent start (two threads) → one wins, other no-op |
| **33c** cutover | write lock, public-endpoint tombstones, export/import, runbook, Playwright smoke | lock → 423 for `content.`/`seo.` and not for others; draft leak red-first; export → wipe → import equality; E2E: after startup migration the public home renders all built-in and custom sections, a published post page renders, no draft text in any public response |

AC map (#33): idempotent ✓ 33b · legacy keys unchanged ✓ 33b · built-in fields identical ✓ 33b oracle · custom sections ✓ 33b ·
blog posts and drafts ✓ 33b · SEO/metadata ✓ 33a+33b · draft translations ✓ 33c · site identical ✓ 33c smoke · rollback test ✓ 33b ·
export proof ✓ 33c · cutover strategy and runbook ✓ 33c · BlogManager block ✓ 33c · Flyway on PostgreSQL ✓ 33a.

## 10. Assumptions to confirm or correct

1. **No `page_sections` table**; section ids live in `content[*].id` (deterministic UUIDs).
2. **V12 shape (33a):** typed `page_type`, `nav_visible`, `nav_order`; SEO as one JSONB object with the keys title, description, keywords, ogTitle, ogDescription, ogImage, canonicalUrl, robotsIndex (unknown keys rejected, text length limits); `pages.legacy_ref` follows as V13 in 33b.
3. **Section type names** are lower case; `blog-post` is a new type for post pages (needs a registry entry in #34); custom variants stay `text`/`cards`.
4. **Rebuild-the-mirror** with deterministic ids, refused once `system.pages.cutover` is set.
5. **Startup auto-run**, failure is non-fatal, switch `app.pages.legacy-migration.enabled`.
6. **Slugs:** `home`/`blog` reserved; collisions get a numeric suffix (a post titled "Blog" changes its URL; to be covered by an alias in 24.3.2).
7. **Translations:** whole-JSON rows are reduced to their leaf overlay; structural divergence is reported, not migrated.
8. **Header/footer and their nav link lists stay Settings**; pages get `nav_*` only for home, blog index (post pages hidden).
9. **Write lock** is enforced in the two controllers by a flag; `cutover` and the lock flag are owned by 24.3.1.
10. **Pre-existing draft leak** is fixed in 33c with tombstones.
11. **Feature flags** are not copied; blog index is published iff `feature.blog.enabled` is on by the site's `getFeatureEnabled` rule (absent or `true` in any case); home title is the constant "Startseite".
12. **Staging proof** of export/import is automated against PostgreSQL (Testcontainers); a real staging run stays a human step.
