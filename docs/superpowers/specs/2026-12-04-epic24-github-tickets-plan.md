# Epic #24 — GitHub Sub-Tickets Implementation Plan (Revised)

**Status:** Ready for review — no tickets created yet.  
**Epic:** [Issue #24](https://github.com/iamati231/creative-space-project/issues/24) CreativeSpace Modern Website Experience 2.0  
**Gate:** All tickets go against `dev` only after PR #21 + PR #23 are merged.  
**Architecture decision:** New `pages`/`page_sections`/`page_revisions` Flyway tables (typed entities), not EAV extension.  
**Draft/publish:** Real Draft → Preview → Publish flow with revision history. Editing a published page creates a draft revision; the published revision stays live until explicitly published.

---

## Revision notes (2026-12-04)

This plan supersedes the original 2026-12-04 version. Key changes from the first draft:

1. **Draft/Publish**: Option A (live-edit) replaced with a proper `page_revisions` table, Save Draft / Preview / Publish / Discard / Restore actions, optimistic locking at revision level, local changes preserved on HTTP 409.
2. **Data migration**: Leading data source defined per phase; full content enumeration (Custom Sections, block order, visibility, media, navigation, translations, feature flags); transactional with rollback strategy; UUID-based translation keys from day one; no Flyway file modifications.
3. **Translations + Blog**: BlogManager kept until Phase 4 reaches feature parity; blog URLs preserved or redirected; UUID-based section keys throughout; draft translations blocked from public API.
4. **Website Compositions**: New ticket (24.4.3) — Editorial, Modern Bento, Business — works with all 5 themes × Light/Dark/Auto; preview before apply.
5. **Routing + SEO**: Real HTTP-404 (not React-404 with HTTP 200); prerendering feasibility evaluated; URL preservation ticket added (24.3.6).
6. **Architecture**: `PageRenderer` moved from Phase 4 to Phase 2 (ticket 24.2.3, together with Section Registry); auth/audit/validation embedded directly in each backend ticket, not consolidated in a late phase.
7. **QA**: Reproducible Playwright visual regression tests (screenshot comparison with committed baselines) instead of manually-reviewed screenshots; real browser tests for layout, overflow, responsive typography, animations, focus.

### Binding corrections applied 2026-12-04 (post-review)

After external verification of all 31 GitHub issues (#25–#55), the following corrections were applied to the issues and to this plan:

1. **DB schema (issue #32)**: Slug uniqueness moved from a partial index on `page_revisions` to `pages.active_slug` (a nullable TEXT column set on Publish, cleared on Unpublish). This correctly allows the Publish→Unpublish→Republish cycle with the same slug. Revision ownership enforced at DB level via composite FK: `UNIQUE(id, page_id)` on `page_revisions`; then `pages(draft_revision_id, id) → page_revisions(id, page_id)` DEFERRABLE — ensures revision.page_id = page.id at DB level. PageService also validates programmatically for early error reporting. Full 4-state model: DRAFT / PUBLISHED / PUBLISHED_WITH_DRAFT / UNPUBLISHED. All uniqueness tests must run against PostgreSQL, not H2.
2. **Website modes (issue #42)**: Three structural modes are **One-Pager** (anchor nav), **Multi-Page** (URL routing), **Hybrid** (recommended default for new installs). Coming-Soon and Maintenance are separate **operational states** (`site.operational_mode`), not structural modes. Existing One-Pager sites are not auto-migrated.
3. **Sync/cutover strategy (issues #33, #41, #50)**: Write lock before cutover; old Settings keys remain leading until verified cutover; BlogManager server-side blocked from writing non-leading keys after cutover; no intermediate changes lost; full feature parity required before removing old editors; rollback coverage; draft translations not served by any public API.
4. **Section registry types (issues #39, #40)**: All agreed section types in registry: `hero`, `about`, `services`, `portfolio`, `blog`, `contact`, `custom`, `testimonials`, `faq`, `gallery`, `timeline`, `cta`, `rich_text`. Testimonials, FAQ, Gallery, Timeline, CTA, Rich Text are Phase 2 (not optional/removed).
5. **Navigation + Compositions (issues #45, #49)**: Individual/external nav links preserved. One-Pager anchor links correct. Hybrid nav supported. Only registered variants allowed. No content/translations/Custom Sections lost on composition apply. Compositions stay Draft; never auto-publish. Exactly 5 color themes.
6. **Blog cutover (issue #50)**: Full parity: all languages, DeepL, existing drafts, media, article metadata, old URLs. Draft isolation across all public APIs.
7. **QA standards (issues #52–#54)**: WCAG **2.2** AA (not 2.1). All 3 website modes tested. DPR-aware responsive image testing (390px 1× DPR, 1440px 2× DPR). Performance budgets, not blanket delta acceptance. Existing `theme-regression.spec.ts` tests from PR #23 preserved and passing.

---

## Database model

### New tables (Flyway V11)

```sql
-- ── pages ───────────────────────────────────────────────────────────────────
-- The pages table holds identity, routing, and current-publication state.
-- All publication-relevant content lives exclusively in page_revisions.
-- active_slug / active_is_home are set atomically on Publish and cleared on Unpublish.
-- This keeps slug uniqueness on the pages table (not on page_revisions), which
-- correctly allows the cycle: Publish → Unpublish → Republish with the same slug.
CREATE TABLE pages (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_type             VARCHAR(32) NOT NULL DEFAULT 'STANDARD',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- draft_revision_id: current working draft (NULL = no pending draft,
  --   i.e. page is PUBLISHED and in sync with published_revision_id)
  draft_revision_id     UUID,
  -- published_revision_id: the currently live revision (NULL = never published OR unpublished)
  published_revision_id UUID,
  -- active_slug / active_is_home: set on Publish, cleared (NULL/FALSE) on Unpublish.
  -- Unique indexes enforce at most one active page per slug / home at any time.
  active_slug           TEXT,
  active_is_home        BOOLEAN NOT NULL DEFAULT FALSE,
  version               BIGINT NOT NULL DEFAULT 0
);
-- Slug uniqueness: at most one active page per slug
CREATE UNIQUE INDEX pages_active_slug_idx
  ON pages (active_slug) WHERE active_slug IS NOT NULL;
-- At most one active home page
CREATE UNIQUE INDEX pages_active_home_idx
  ON pages (active_is_home) WHERE active_is_home = TRUE;

-- ── page_revisions ───────────────────────────────────────────────────────────
-- Captures ALL publication-relevant properties of a page at a point in time.
-- A published revision is IMMUTABLE: published_at is set once and never cleared.
-- Slug uniqueness is NOT enforced on page_revisions — historical revisions may
-- share slugs. The unique constraint lives on pages.active_slug (see above).
CREATE TABLE page_revisions (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id                UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  revision_number        INT NOT NULL,
  -- Page identity and routing
  slug                   TEXT NOT NULL CHECK (slug ~ '^[a-z0-9-]+$'),
  title                  TEXT NOT NULL,
  is_home                BOOLEAN NOT NULL DEFAULT FALSE,
  page_type              VARCHAR(32) NOT NULL DEFAULT 'STANDARD',
  -- Navigation
  nav_visible            BOOLEAN NOT NULL DEFAULT TRUE,
  nav_order              INT NOT NULL DEFAULT 0,
  -- SEO metadata
  seo_title              TEXT,
  seo_description        TEXT,
  seo_og_image           TEXT,
  seo_canonical_override TEXT,
  seo_robots_index       BOOLEAN NOT NULL DEFAULT TRUE,
  -- Content
  sections_snapshot      JSONB NOT NULL DEFAULT '[]',
  -- Translation snapshot: { "de": { "section.<uuid>.title": "..." }, "en": {...} }
  -- Draft translations live here and are NOT served by public endpoints until published.
  translations_snapshot  JSONB NOT NULL DEFAULT '{}',
  -- Audit
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by             VARCHAR(255),
  published_at           TIMESTAMPTZ,  -- set once on Publish; never cleared
  UNIQUE (page_id, revision_number)
);

-- Composite unique on page_revisions enables composite FK from pages
ALTER TABLE page_revisions ADD CONSTRAINT page_revisions_page_uniq UNIQUE (id, page_id);
-- Composite FK: (draft_revision_id, id) → page_revisions(id, page_id)
-- Enforces at DB level that the revision belongs to this page (revision.page_id = page.id).
ALTER TABLE pages
  ADD CONSTRAINT pages_draft_fk FOREIGN KEY (draft_revision_id, id)
    REFERENCES page_revisions(id, page_id) DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT pages_pub_fk FOREIGN KEY (published_revision_id, id)
    REFERENCES page_revisions(id, page_id) DEFERRABLE INITIALLY DEFERRED;
-- PageService also validates revision ownership programmatically for early error reporting.

-- ── Derived page status (computed at query time, never stored) ───────────────
-- 4-state model:
--   published=NULL,  draft=non-NULL              → DRAFT (never published)
--   published≠NULL,  draft=published             → PUBLISHED (clean, no pending changes)
--   published≠NULL,  draft≠published             → PUBLISHED_WITH_DRAFT
--   published=NULL,  draft=NULL                  → UNPUBLISHED (was published, then unpublished)
--
-- Publish:   SET published_revision_id = <rev>, draft_revision_id = <rev>,
--             active_slug = <slug>, active_is_home = <is_home>
-- Unpublish: SET published_revision_id = NULL, active_slug = NULL, active_is_home = FALSE
--             (draft_revision_id remains for re-editing)
-- NULL semantics:
--   pages.draft_revision_id = NULL means no pending changes (synced with published)
--   pages.published_revision_id = NULL means DRAFT-only OR previously unpublished
--   A page row always exists; Discard resets draft pointer but never deletes the page row.

-- ── page_sections ────────────────────────────────────────────────────────────
-- Stable section ID registry. Content lives in page_revisions.sections_snapshot.
CREATE TABLE page_sections (
  id           UUID PRIMARY KEY,  -- same UUID as sections_snapshot[*].id
  page_id      UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  section_type TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Translation key scheme

Translation keys are **UUID-based** from day one:

```
section.<section_uuid>.title
section.<section_uuid>.body
section.<section_uuid>.cta_label
```

This is stable across section reordering, page restructuring, and content migration. The old `content.hero.*`, `content.services.*` etc. Settings-based keys are kept read-only during the compatibility phase and removed only after cutover.

### Leading data source per phase

| Phase | Leading data source | Notes |
|-------|--------------------|----|
| 0–1 | Existing CMS (Settings keys) | No schema changes affect the public site |
| 2 | Dual-write: Settings + new tables | Migration writes both; public site still reads Settings |
| 3 | New tables (cutover in 24.3.1) | Settings keys frozen after cutover, kept for rollback |
| 4+ | New tables only | Settings keys removed after 24.4.4 blog compat verified |

---

## Dependency graph

```
Phase 0 (gate: PR#21 + PR#23 merged)
  ├── 24.0.1 Merge gate + baseline
  └── 24.0.2 Quick-win cleanup  ← independent, can land any time after gate

Phase 1 (depends on: 24.0.1)
  ├── 24.1.1 Typography & spacing tokens
  ├── 24.1.2 Header variants            ← depends on 24.1.1
  ├── 24.1.3 Footer variants            ← depends on 24.1.1
  ├── 24.1.4 Component consistency      ← depends on 24.1.1
  └── 24.1.5 Image performance          ← independent within Phase 1

Phase 2 (depends on: 24.1.1 for tokens)
  ├── 24.2.1 Schema + backend (Draft/Publish + revisions)  ← MUST precede all Phase 2
  ├── 24.2.2 Data migration (safe, full, rollback-able)    ← depends on 24.2.1  ⚠ HIGHEST RISK
  ├── 24.2.3 Section registry + PageRenderer               ← depends on 24.2.1
  ├── 24.2.4 Hero variants              ← depends on 24.2.3
  ├── 24.2.5 Services variants          ← depends on 24.2.3
  ├── 24.2.6 Portfolio variants         ← depends on 24.2.3
  ├── 24.2.7 Header/Footer registry     ← depends on 24.2.3, 24.1.2, 24.1.3
  ├── 24.2.8 Remaining section variants ← depends on 24.2.3 (can split into PRs)
  └── 24.2.9 Optional blocks            ← depends on 24.2.3 (lowest priority)

Phase 3 (depends on: 24.2.1, 24.2.2 live)
  ├── 24.3.1 Page management UI + Draft/Publish workflow  ← depends on 24.2.1
  ├── 24.3.2 Website modes + routing + HTTP-404           ← depends on 24.3.1
  ├── 24.3.3 Per-route SEO + prerendering feasibility     ← depends on 24.3.1, 24.3.2
  ├── 24.3.4 Sitemap + robots                             ← depends on 24.3.3
  ├── 24.3.5 Navigation derivation                        ← depends on 24.3.1, 24.3.2
  └── 24.3.6 URL preservation + redirects                 ← depends on 24.3.2 (NEW)

Phase 4 (depends on: Phase 2 + Phase 3)
  ├── 24.4.1 Section library + content editor UI         ← depends on 24.2.3, 24.3.1
  ├── 24.4.2 Shared preview parity                       ← depends on 24.4.1
  ├── 24.4.3 Website Compositions                        ← depends on 24.4.2 (NEW)
  └── 24.4.4 Blog/legacy compatibility cutover           ← depends on 24.4.1 (NEW)

Phase 5 (depends on: Phase 4 complete)
  ├── 24.5.1 Bundle splitting             ← safe to land after Phase 1
  ├── 24.5.2 Full accessibility pass
  ├── 24.5.3 Performance verification (real measurements)
  ├── 24.5.4 Cross-combination E2E + visual regression
  └── 24.5.5 Final docs + CI
```

---

## Phase 0 — Foundation & Audit

### 24.0.1 — Merge gate + baseline

**Type:** Chore / Gate  
**Labels:** `epic-24`, `phase-0`, `blocked`

**Description:**  
Gate for all Epic #24 work. After PR #21 and PR #23 are merged into `dev`, branch all epic work from the integrated state.

Baseline to capture once:
- Reuse PR #23's existing contrast report + 20-combination screenshots (already done).
- One Lighthouse run against the production build (document: local or CI environment, Chrome DevTools, slow-4G throttling) for before/after comparison in Phase 5.
- Commit all baseline artifacts under `docs/baseline/`.

**Acceptance criteria:**
- [ ] PR #21 and PR #23 are merged into `dev`
- [ ] `docs/baseline/lighthouse-baseline.md` committed
- [ ] All subsequent epic branches base off integrated `dev`

**Dependencies:** PR #21, PR #23  
**Tests:** None  
**Estimated size:** XS

---

### 24.0.2 — Quick-win cleanup

**Type:** Bug / Cleanup  
**Labels:** `epic-24`, `phase-0`

**Description:**  
Small, independent fixes confirmed safe to land any time after the gate.

1. Remove redundant CDN React/ReactDOM `<script>` tags from `public/index.html` (~40 kB waste).
2. Fix `Hero.tsx`'s duplicate `AOS.init()` call (called in `App.js` and again in `Hero.tsx:useEffect`).
3. Remove `CustomSection`'s dead `sectionIndex` prop and alternating-background logic (alternation handled externally in `App.js`).
4. Add `alt` text to Portfolio slides (currently `alt=""` for every image; use slide title/description).
5. Delete the stale `// TODO: restrict to ROLE_ADMIN` comment in `SettingsController.java` (already globally enforced by `SecurityConfig.java:50`).

**Note:** No existing Flyway migration files are modified in this or any other ticket. Comments inside V8/V9 SQL files are intentionally left as-is.

**Acceptance criteria:**
- [ ] `public/index.html` has no CDN React `<script>` tags; production build size reduced
- [ ] AOS initializes exactly once per page load
- [ ] `CustomSection` has no dead `sectionIndex` prop; CSS alternation still works visually
- [ ] Every Portfolio slide has a non-empty `alt` attribute (decorative images may keep `alt=""` where semantically appropriate)
- [ ] No `TODO: restrict to ROLE_ADMIN` comment in `SettingsController.java`
- [ ] No existing Flyway migration files modified

**Dependencies:** 24.0.1  
**Tests:** Jest: AOS.init called once; Portfolio alt text present  
**Estimated size:** S

---

## Phase 1 — Modern Design System 2.0

### 24.1.1 — Typography & spacing tokens

**Type:** Feature  
**Labels:** `epic-24`, `phase-1`, `design-system`

**Description:**  
Add a responsive typography scale using `clamp()` and a consistent spacing system layered on the existing CSS custom properties.

- CSS custom properties for heading scale (`--type-h1` → `--type-h6`), body, small, label — using `clamp(min, preferred-vw, max)` for fluid response between 320–1440px.
- Spacing scale (`--space-1` → `--space-16`) based on 4px base; replaces ad-hoc pixel values in component CSS files.
- Single `<h1>` per page, semantic order enforced, no font-size–only visual heading.
- Appropriate line-length cap (`max-width: 72ch`) on body text blocks.
- Existing five theme fonts (Inter, DM Sans, Work Sans/Playfair Display, DM Sans/Merriweather) remain unchanged.

**Acceptance criteria:**
- [ ] All heading sizes fluid: no horizontal overflow at 320px viewport
- [ ] Spacing scale applied throughout — no hardcoded `px` values in shared component CSS (grep check)
- [ ] Single `<h1>` on home page confirmed by Playwright
- [ ] `prefers-reduced-motion` respected for any new transition introduced
- [ ] Playwright visual regression snapshots at 320/390/768/1024/1440px (Classic Indigo Light) committed to `docs/visual-regression/`

**Dependencies:** 24.0.1  
**Tests:**
- Playwright: viewport screenshots at 5 breakpoints × 1 theme, committed as baselines, CI fails on pixel delta > 1%
- Jest: token values exported and importable (TypeScript)  
**Estimated size:** M

---

### 24.1.2 — Header variants

**Type:** Feature  
**Labels:** `epic-24`, `phase-1`, `design-system`

**Description:**  
Add two new header variants (Floating, Minimal) alongside the current Classic. Variant is a site-wide setting (`header.variant`).

- **Classic:** existing header, sticky, full-width background bar.
- **Floating:** overlaps content, translucent background; switches to solid with contrast-checked fallback on scroll. `prefers-reduced-motion` skips the transition.
- **Minimal:** no background bar, logo only on the left, hamburger-only navigation.

Mobile menu: slides in from the side, traps focus, Escape closes it, focus returns to trigger on close. Keyboard: Tab navigates all items, Enter/Space activates dropdowns.

**Acceptance criteria:**
- [ ] Three variants render correctly in all 5 themes × light/dark
- [ ] Floating: contrast ratio ≥ 4.5:1 for nav links in both translucent and solid states (automated)
- [ ] Mobile menu: focus trap, Escape closes, focus returns to trigger (Playwright keyboard test)
- [ ] No horizontal overflow at 320px
- [ ] `header.variant` setting round-trips through Admin → save → page reload
- [ ] Visual regression snapshots committed per variant

**Dependencies:** 24.1.1  
**Tests:**
- Jest: contrast of floating header in all 5 themes × both modes
- Playwright: keyboard nav through header, mobile menu open/close/focus
- Playwright: visual regression screenshots at 320/768/1440 for each variant  
**Estimated size:** M

---

### 24.1.3 — Footer variants

**Type:** Feature  
**Labels:** `epic-24`, `phase-1`, `design-system`

**Description:**  
Add two new footer variants (Multi-column, Large-CTA) alongside the current Minimal. Same settings-driven approach as header.

- **Minimal:** current footer (links + copyright).
- **Multi-column:** grouped navigation, social links, brief description.
- **Large-CTA:** full-width call-to-action section above the footer bar.

**Acceptance criteria:**
- [ ] Three variants render in all 5 themes × light/dark without overflow
- [ ] Footer link contrast ≥ 4.5:1 against footer background in all variants (automated)
- [ ] `footer.variant` setting persists and applies on reload
- [ ] Visual regression snapshots committed per variant

**Dependencies:** 24.1.1  
**Tests:**
- Jest: footer link contrast in all themes × modes
- Playwright: visual regression screenshots per variant at 390/1024px  
**Estimated size:** S

---

### 24.1.4 — Component consistency pass

**Type:** Improvement  
**Labels:** `epic-24`, `phase-1`, `design-system`

**Description:**  
Apply spacing/type tokens uniformly across shared UI components. Ensure all interactive states are defined and accessible.

- Buttons: `--btn-primary`, `--btn-secondary`, hover/active/disabled/focus states in all 5 themes.
- Cards: consistent padding, border-radius, shadow using tokens.
- Forms: label/input/error states, minimum 44×44px touch targets.
- Loading/empty/error states for Blog, Portfolio, Services.
- Single global `AOS.init` (from 24.0.2) extended with `prefers-reduced-motion: reduce` → `duration: 0, once: true`.

**Acceptance criteria:**
- [ ] Every `<button>` has a visible `:focus-visible` ring
- [ ] All form inputs: label associated via `for`/`id` or `aria-labelledby`; error messages via `aria-describedby`
- [ ] Touch targets ≥ 44×44px (computed style test)
- [ ] `prefers-reduced-motion` suppresses all AOS animations
- [ ] No `outline: none` without a custom focus indicator in any CSS file (grep check)

**Dependencies:** 24.1.1  
**Tests:**
- Jest: computed touch target size on primary/secondary buttons
- Playwright: focus-visible ring visible on all interactive elements (axe-core scan)  
**Estimated size:** M

---

### 24.1.5 — Image performance foundation

**Type:** Feature  
**Labels:** `epic-24`, `phase-1`, `performance`

**Description:**  
Shared `ResponsiveImage` component with correct performance attributes. Applied to About, Blog, BlogDetailPage first; Hero/Portfolio rebuilt in Phase 2.

- `loading="eager"` + `fetchpriority="high"` for LCP images.
- `loading="lazy"` for all below-fold images.
- Required `width` + `height` (or `aspect-ratio`) to prevent CLS.
- `srcSet` / `sizes` for responsive image delivery.

**Acceptance criteria:**
- [ ] No hero/above-fold image has `loading="lazy"`
- [ ] All below-fold images have `loading="lazy"`
- [ ] All images have `alt` text (non-empty)
- [ ] CLS ≤ 0.1 on home page (Lighthouse lab run, documented)

**Dependencies:** 24.0.1  
**Tests:**
- Playwright: `img[loading]` attribute audit on home page
- Jest: `ResponsiveImage` renders correct attributes  
**Estimated size:** S

---

## Phase 2 — Section Registry & Typed Schema

### 24.2.1 — Schema + backend service layer (Draft/Publish)

**Type:** Feature / Backend  
**Labels:** `epic-24`, `phase-2`, `backend`, `database`

**Description:**  
Pure backend: Flyway schema migration (V11) + JPA entities + service layer + admin REST controller. No UI wired yet.

Creates the tables documented in the **Database model** section above: `pages`, `page_revisions`, `page_sections` (ID registry only).

JPA entities (`Page`, `PageRevision`, `PageSection`), repositories, `PageService` with the following operations. All mutating operations are `@Transactional` and protected by `page.version` via `@Version` (409 on stale version):

- `saveDraft(pageId, draftRequest)` → creates or replaces the draft revision with **all publication-relevant fields** (title, slug, SEO, nav, sections_snapshot, translations_snapshot); bumps `page.version`; **409 response includes the current server revision state** so the frontend can show the admin a reconciliation dialog without losing local edits.
- `publish(pageId, draftRevisionId)` → atomically sets `published_revision_id = draft_revision_id`, sets `published_at` on the revision (immutable after this point: published revisions are never modified). Sets `draft_revision_id = published_revision_id` (clean state).
- `unpublish(pageId)` → sets `published_revision_id = NULL`; page becomes DRAFT-only again; the previous revision data is not deleted (available for re-publish). Requires confirmation in UI.
- `discardDraft(pageId)` → **never deletes the page row**; resets `draft_revision_id = published_revision_id` if published, or leaves `draft_revision_id` pointing at the existing draft if never published. Only deletes the orphaned draft revision row (not the page).
- `restore(pageId, revisionId)` → copies ALL fields from the target revision (including title, slug, SEO, nav, sections_snapshot, **translations_snapshot**) into a new draft revision; does not auto-publish.
- `getPublicPage(slug)` → returns only published revision data (title, slug, SEO, nav, sections_snapshot); returns HTTP 404 (not 403) for DRAFT-only or non-existent pages; **translations_snapshot from draft revision is never returned here**.

**NULL semantics (enforced at service and DB level):**
- `pages.draft_revision_id = NULL` → page is clean (synced with published revision; no pending changes)
- `pages.published_revision_id = NULL` → page has never been published (DRAFT-only)
- Composite FK constraints enforce revision belongs to the correct `page_id` at DB level (see Database model section)

**Status transitions:**
```
CREATE  → DRAFT-only (published=null, draft=rev1)
saveDraft → DRAFT-only or PUBLISHED_WITH_DRAFT (depending on prior state)
publish → PUBLISHED (draft=published=revN; revN.published_at set, immutable)
unpublish → DRAFT-only (published=null; draft remains)
discard → PUBLISHED (draft=published; orphan draft rev deleted) or DRAFT-only unchanged if never published
restore(revX) → creates new draft revN+1 from revX's full snapshot
```

`PageController` under `/api/admin/pages/**` — all endpoints require `ROLE_ADMIN` (covered by existing `SecurityConfig.java:50`). Public endpoint: `GET /api/pages/{slug}` — returns only published content; DRAFT pages return 404 with no content leakage (no content leakage of title, SEO fields, or section structure either).

Audit log entries: every operation (saveDraft, publish, unpublish, discard, restore, delete) creates one `AuditLogService` entry. Confirm `audit_logs.entity_id VARCHAR(255)` fits UUID strings (36 chars); widen if not.

**Acceptance criteria:**
- [ ] `./mvnw test` green including new integration tests
- [ ] `GET /api/admin/pages` returns 401 without token, 403 with non-admin token
- [ ] `saveDraft` with stale version → 409 response body includes the full current revision state (title, slug, SEO, sections, translations)
- [ ] `GET /api/pages/{slug}` for a DRAFT-only page returns HTTP 404 with no content leakage
- [ ] `GET /api/pages/{slug}` for a PUBLISHED page returns published revision data only (never draft)
- [ ] Duplicate slug (published) → 409 with meaningful error message
- [ ] `is_home=true` unique constraint enforced among published revisions
- [ ] Published revisions are immutable: `published_at` cannot be cleared or the revision's content modified after publish
- [ ] `discardDraft`: page row is never deleted; orphan draft revision removed
- [ ] `unpublish`: page becomes DRAFT-only; previous revision data preserved
- [ ] `restore(revX)`: new draft includes title, slug, SEO, sections AND translations from revX
- [ ] Composite FK constraints: draft/published revision pointers rejected at DB level if they don't belong to the page (UNIQUE(id,page_id) on page_revisions + composite FK from pages)
- [ ] Foreign key cascade: deleting a page deletes its revisions and section ID rows
- [ ] Every admin operation creates an audit log entry
- [ ] Flyway migration idempotent; no existing Flyway files modified
- [ ] Concurrent saveDraft from two sessions on the same page: exactly one succeeds, other gets 409

**Dependencies:** 24.0.1  
**Tests:**
- `PageControllerIntegrationTest`: CRUD happy paths, auth, slug conflict, optimistic lock conflict (409 includes full revision state), DRAFT public fetch → 404, PUBLISHED public fetch → 200, concurrent saveDraft → one 409, unpublish, discard (page not deleted), restore (title+translations included)
- `PageServiceTest`: saveDraft, publish, unpublish, discard (page row survives), restore with metadata, slug validation, immutability of published_at  
**Estimated size:** L

---

### 24.2.2 — Data migration with compatibility shim

**Type:** Migration  
**Labels:** `epic-24`, `phase-2`, `database`, `high-risk`

**Description:**  
One-time idempotent transactional data migration converting all existing implicit content into the new tables. A compatibility shim keeps the existing public site working unchanged until Phase 3 cutover.

**Leading data source during this phase:** Old Settings keys remain authoritative; the migration writes to new tables, but the frontend still reads from Settings.

**What gets migrated (exhaustive list):**

1. **Home page** → `pages` row (`is_home=true`); first published revision containing all built-in sections.
2. **`content.page.blockOrder`** → `page_sections` ID rows + `sections_snapshot` in the first revision. Each block maps to a typed section entry.
3. **Section content** (`content.hero.*`, `content.about.*`, `content.services.*`, `content.portfolio.*`, `content.contact.*`) → `sections_snapshot[*].content` JSONB fields.
4. **Custom Sections** (`content.customSections.*`) → `CUSTOM` section type rows with their current content and `visible` flags.
5. **Section visibility flags** (`content.*.visible`) → `sections_snapshot[*].visible`.
6. **Blog posts** (`content.blog.posts`) → individual `BLOG_POST` page rows, each with a published revision containing a `BLOG_META` section.
7. **Blog index** → `BLOG_INDEX` page row (slug `"blog"`), fixes the dead `/blog` link.
8. **Navigation items** (`nav.*`, `site.nav_items`) → copied into new pages' `nav_visible`/`nav_order` fields.
9. **Feature flags** (`features.*`) → copied as-is into corresponding `AppSetting` keys (no schema change needed; just verified in migration).
10. **SEO fields** (`seo.title`, `seo.description`, `seo.ogImage`) → home page's `seo_title`/`seo_description`/`seo_og_image` columns.
11. **Translation key rewrite** → for every language L, every translation row whose key uses old Settings-based roots (`content.hero.*`, `content.services.*`, etc.) gets a new UUID-based key (`section.<uuid>.*`). The old key is kept as a compatibility alias until cutover.

**Compatibility phase sync strategy:** During the compatibility phase (Phase 2, before 24.3.1 cutover), old admin editors (LivePreview, BrandingSettings content tabs) may still save to the old Settings keys. This creates a divergence risk. Mitigation:
- The migration writes both old Settings keys AND new tables. Old editors continue to write Settings keys.
- New tables are written to but not yet read by the frontend (frontend still reads Settings).
- On cutover (24.3.1), the old admin editor is replaced atomically. After cutover, old Settings-key writes are blocked at the UI level (old editor routes removed).
- There is no background sync between old and new after cutover — a concurrent old editor would need a page reload to see the cutover.

**Rollback strategy:** The migration runs in one `@Transactional` unit, version-marker guarded with `system.pages.migrationVersion`. A mid-migration failure rolls back the entire transaction. The old Settings keys are never modified or deleted during this phase — rollback = no-op on the public site. Post-cutover rollback must account for content changes made in the new CMS after migration (these would be lost on rollback to old Settings keys). A tested export/recovery path is required: an export script must snapshot all `pages`/`page_revisions`/`page_sections` rows to a restorable JSON format; the script must be staging-tested (run on a staging instance and re-imported) before the production cutover proceeds. Documenting the risk without a tested recovery path is not sufficient.

**Blog draft preservation:** Blog posts in the old system that have `published: false` (or equivalent) must be migrated as DRAFT revisions (`published_revision_id = NULL`). They must never be accidentally published by the migration. Verify by asserting that draft count before = draft count after.

**Use actual Settings keys:** The migration must be built against the actual Settings keys present in `SettingsSeeder.java` and verified in the running application, not against assumed key names. Enumerate all keys during pre-migration audit and document them.

**Test with production-like data:** The integration test fixture must include at least: a custom section with custom HTML content, a blog post with missing/null fields (simulating incomplete content), a nav item with a non-ASCII character (simulating existing data), an SEO field with an override, two languages with partial translations, and at least one blog post that is a draft (not published).

**Flyway constraint:** No existing Flyway migration files are modified. All new schema goes into V11 (from 24.2.1). This ticket's data migration runs as an application-level migration via `SettingsService`, not as a Flyway script. Legacy data (old Settings keys) is removed only in ticket 24.4.4 after successful verification and confirmed rollback path.

**Acceptance criteria:**
- [ ] Migration runs exactly once (idempotent: second run is confirmed no-op via version marker)
- [ ] All existing `content.*` Settings keys preserved unchanged after migration
- [ ] Every built-in section's content fields byte-identical between old Settings and new `sections_snapshot` (integration test: explicit field-by-field diff)
- [ ] All existing Custom Sections migrated with correct content, order, and visibility
- [ ] All blog posts migrated: title, slug, content, published date preserved
- [ ] Translation key rewrite: count before = count after for each language; no rows dropped; UUID-based new keys exist alongside old keys
- [ ] SEO fields copied to home page columns
- [ ] Public site works identically before and after migration (Playwright smoke: home page, blog post, all built-in sections visible, all custom sections visible)
- [ ] Integration test: mid-migration failure rolls back completely (DB unchanged)
- [ ] Integration test: fixture with missing/null/custom values migrates without crash

**Dependencies:** 24.2.1  
**Tests:**
- Integration test: explicit content diff (every field, every section, every language)
- Integration test: translation key rewrite — count before = count after, old keys still readable
- Integration test: rollback on mid-migration failure
- Integration test: production-like fixture with edge-case values
- Playwright: smoke test of home page after migration  
**Estimated size:** XL (highest risk in the epic)

---

### 24.2.3 — Section type registry + PageRenderer

**Type:** Feature  
**Labels:** `epic-24`, `phase-2`, `frontend`

**Description:**  
A typed section-type/variant contract shared between frontend and backend, plus the `PageRenderer` component that both admin preview and the public site will use. These two are implemented together: the renderer is the first consumer of the registry, and moving it here prevents a rewrite in Phase 4.

**Section Registry:**
- `sectionRegistry.ts`: typed map of `sectionType → { allowedVariants, defaultVariant, defaultContent(variant), contentSchema }`.
- A single renderer dispatch: `<SectionRenderer type={...} variant={...} content={...} />` replaces the current if/else block.
- Backend validation: `section_type` and `variant` validated against the registry on write (string set comparison; registry is source of truth).
- Keeps existing `CustomSection` logic as named type `CUSTOM` with variants `text`/`cards`.

**Shared PageRenderer:**
- `<PageRenderer page={...} sections={...} mode={'preview'|'live'} />` — accepts a page row + sections array, renders identically in admin preview and public site.
- `mode='preview'`: does not update `localStorage`, `document.documentElement`, or cookies (same isolation pattern as LivePreview's existing iframe theme handling).
- `mode='live'`: replaces the current `ContentContext`/`App.js` ad-hoc render.
- Schema contract: `SectionContentSchema` TypeScript type is the single source of truth for section content shape; backend `PageService.saveDraft` validates incoming JSONB against the same schema definition (shared via a `schemas.ts` file imported by both frontend and checked on backend via a generated JSON Schema).

**Acceptance criteria:**
- [ ] Every existing section type (`hero`, `about`, `services`, `portfolio`, `blog`, `contact`, `custom`) is in the registry
- [ ] An unknown `section_type` on write → 400 from the backend
- [ ] `SectionRenderer` renders all existing variants without regressions (Jest snapshot)
- [ ] TypeScript: `section_type` is a strict union type, no `string` escape hatch
- [ ] `PageRenderer` in `mode='live'` renders identically to the current public site (Playwright: screenshot diff ≤ 1% pixel delta against PR #23 baseline)
- [ ] `PageRenderer` in `mode='preview'` does not leak state to `localStorage` or `document.documentElement`
- [ ] Frontend/backend section schemas share a common definition (a TypeScript type exports to JSON Schema; backend validates against it)

**Dependencies:** 24.2.1  
**Tests:**
- Jest: `SectionRenderer` renders each type/variant with default content (snapshot)
- Backend unit test: unknown section_type → 400
- Playwright: `PageRenderer live` vs. current public home — pixel delta ≤ 1%
- Jest: preview mode does not write `localStorage`  
**Estimated size:** L

---

### 24.2.4 — Hero variants

**Type:** Feature  
**Labels:** `epic-24`, `phase-2`, `frontend`, `high-priority`

**Description:**  
Add Centered / Split / Editorial / Bento variants to the Hero section, using the section registry from 24.2.3. Applies `ResponsiveImage` from 24.1.5 to the hero image.

- **Centered (default):** existing layout, full-width centered content.
- **Split:** headline + CTA left, image right (or reversed) — 50/50 grid.
- **Editorial:** large background image, text overlay with high-contrast treatment.
- **Bento:** headline spans full width; below: 2-column asymmetric grid of image tiles, service highlights, or key metrics.

Bento: DOM/tab order follows visual reading order. Mobile: single-column stack. No horizontal overflow at 320px.

**Acceptance criteria:**
- [ ] All 4 variants × 5 themes × light/dark render without color or layout errors (automated matrix)
- [ ] Hero image has `fetchpriority="high"` and no `loading="lazy"` in all variants
- [ ] Bento: tab order matches visual order (Playwright keyboard test)
- [ ] Bento: no horizontal overflow at 320px
- [ ] All variants: no information conveyed only by hover
- [ ] Playwright visual regression snapshots committed (4 variants × 2 modes on Classic Indigo)

**Dependencies:** 24.2.3, 24.1.1, 24.1.5  
**Tests:**
- Playwright: visual regression matrix (4 variants × 2 modes), committed as baselines
- Playwright: keyboard tab order on Bento
- Jest: contrast of text-on-image in Editorial variant  
**Estimated size:** L

---

### 24.2.5 — Services variants

**Type:** Feature  
**Labels:** `epic-24`, `phase-2`, `frontend`

**Description:**  
Add Bento / List / Split variants alongside existing Cards. Each card gains a `linkType` field: `'page' | 'external' | 'none'`; a `pageId` resolves to the target page's current slug at render time.

**Acceptance criteria:**
- [ ] All 4 variants × 5 themes × light/dark render without errors
- [ ] `pageId` link resolves to current slug, not to slug at time of creation
- [ ] Cards with `linkType: 'none'` render without an `<a>` tag
- [ ] Visual regression snapshots committed per variant

**Dependencies:** 24.2.3, 24.1.1  
**Tests:**
- Jest: `linkType: 'page'` renders correct resolved href
- Playwright: visual regression screenshots per variant  
**Estimated size:** M

---

### 24.2.6 — Portfolio variants

**Type:** Feature  
**Labels:** `epic-24`, `phase-2`, `frontend`

**Description:**  
Add Grid / Masonry / Featured-Project variants. The existing autoplay slider is kept as a `'legacy'` variant for backward compatibility.

- Accessible static default: projects in a grid, no forced autoplay.
- Same `linkType`/`pageId`/`url` link shape as 24.2.5.
- `alt` text required (fix from 24.0.2 extended to new variants).

**Acceptance criteria:**
- [ ] `'legacy'` variant still renders for existing installs (regression: Playwright)
- [ ] New variants: no autoplay by default
- [ ] All images have non-empty `alt` text
- [ ] No information only-on-hover
- [ ] All variants × 5 themes × light/dark render without errors
- [ ] Visual regression snapshots committed per variant

**Dependencies:** 24.2.3, 24.1.5  
**Tests:**
- Playwright: `'legacy'` variant renders for existing content
- Playwright: visual regression screenshots per variant  
**Estimated size:** M

---

### 24.2.7 — Header/Footer registry integration

**Type:** Feature  
**Labels:** `epic-24`, `phase-2`, `frontend`

**Description:**  
Integrate 24.1.2 header variants and 24.1.3 footer variants into the section registry as site-wide config (`header.variant`, `footer.variant` settings). Header/footer are global, not `page_sections` rows.

**Acceptance criteria:**
- [ ] `header.variant` and `footer.variant` changes persist through Admin UI + page reload
- [ ] All header/footer variants render with all section-registry content shapes

**Dependencies:** 24.2.3, 24.1.2, 24.1.3  
**Tests:** Round-trip save/reload test per variant  
**Estimated size:** XS

---

### 24.2.8 — Remaining section variants

**Type:** Feature  
**Labels:** `epic-24`, `phase-2`, `frontend`

**Description:**  
All remaining section types not covered by 24.2.4–24.2.6. Can be split into separate PRs per component.

New components (don't exist today):
- **Testimonials:** Grid + Featured Quote. Admin-authored content only — no fabricated reviews.
- **FAQ:** Accordion + Split. Keyboard-accessible.

Existing components with new variants:
- **About:** Text/Image (current), Editorial, Statistics.
- **Blog:** Cards (current), Magazine, Featured Article.
- **Contact:** Minimal (current), Split, Full-width.

New section type **`BLOG_META`**: on `BLOG_POST` pages holds author, excerpt, hero image, published date — stored as a `page_sections` ID row, content in revision snapshot. Same versioning/translation path as other sections.

**Acceptance criteria:**
- [ ] All new components: no information only-on-hover
- [ ] Testimonials: placeholder is "Add a testimonial" prompt, never fabricated reviews
- [ ] FAQ: accordion keyboard-accessible (Enter/Space toggles, arrow keys navigate)
- [ ] All variants × 5 themes × light/dark render without errors (automated matrix)
- [ ] `BLOG_META` section round-trips through save/reload
- [ ] Visual regression snapshots committed per component

**Dependencies:** 24.2.3, 24.1.1  
**Tests:**
- Playwright: FAQ keyboard operability
- Jest: `BLOG_META` section content schema validation
- Playwright: visual regression screenshots  
**Estimated size:** XL (can split into separate PRs)

---

### 24.2.9 — Optional blocks (lower priority)

**Type:** Feature  
**Labels:** `epic-24`, `phase-2`, `frontend`, `low-priority`

**Description:**  
Gallery, Timeline/Process, CTA (standalone), Rich Text — all as typed registry entries. Only after 24.2.4–24.2.8 are complete.

**Acceptance criteria:** Same matrix coverage as other section types. CTA block: no fabricated social proof.  
**Dependencies:** 24.2.3  
**Tests:** Visual regression screenshots, accessibility scan  
**Estimated size:** M (can defer to post-launch)

---

## Phase 3 — Page Management, Website Modes & SEO

### 24.3.1 — Page management UI + Draft/Publish workflow

**Type:** Feature  
**Labels:** `epic-24`, `phase-3`, `admin-ui`

**Description:**  
Admin UI for creating, editing, publishing, and managing pages. **Admin UI development and production cutover are independent steps.** This ticket delivers the admin UI; the production cutover (switching the public site to read from new tables) happens separately, after full feature parity, successful data migration, server-side write lock, and verified rollback path are confirmed. `ContentContext`/`App.js` switches to `PageRenderer` only at the explicit cutover step — not automatically when this ticket ships.

**BlogManager.tsx is NOT removed here.** It remains functional until ticket 24.4.4 (blog compat cutover) confirms full feature parity.

**Draft/Publish workflow actions:**

| Action | Description |
|--------|-------------|
| **Save Draft** | Calls `saveDraft(pageId, sections)`. Dirty indicator clears. 409 on stale version: show conflict dialog with current server state; local edits are preserved in browser state for the admin to reconcile — never silently discarded. |
| **Preview** | Opens `PageRenderer mode='preview'` for the draft revision in a new tab or modal. |
| **Publish** | Atomically publishes the draft revision; page goes live. Requires confirmation if previously published (shows diff summary). |
| **Discard Changes** | Resets draft to published state (or deletes page if never published). Requires confirmation. |
| **Restore** | Lists past revisions with timestamps and author; copies selected revision as new draft. |

**Page management:**
- Page list: derived status (DRAFT / PUBLISHED / PUBLISHED_WITH_DRAFT), slug, title, type, nav visibility.
- Create/edit: title, slug (auto-generated from title, editable, unique-validated), page type, SEO fields, nav visibility/order.
- Delete: only DRAFT pages (never published); PUBLISHED pages must be unpublished first.

**Acceptance criteria:**
- [ ] Save Draft → dirty indicator clears; 409 conflict dialog shows current server state; local edits preserved for admin to reconcile
- [ ] Preview opens draft revision in `PageRenderer mode='preview'`
- [ ] Publish atomically moves draft to live; confirmation prompt if previously published
- [ ] Discard Changes resets to published state (confirmation required)
- [ ] Restore lists past revisions; selecting one creates a new draft
- [ ] Delete blocked on PUBLISHED pages ("unpublish first" prompt)
- [ ] Slug uniqueness validated client-side (debounce) and server-side (409)
- [ ] Admin UI fully functional independently of production cutover (cutover is a separate step)
- [ ] All draft/publish actions create audit log entries
- [ ] Keyboard-accessible (all actions reachable without mouse)
- [ ] Translations: draft revision's translated content not accessible via `GET /api/translations/public/**`

**Dependencies:** 24.2.1, 24.2.2  
**Tests:**
- Playwright: create page → save draft → publish → page appears at public URL
- Playwright: 409 conflict dialog shows current server state; local edits visible
- Playwright: DRAFT page public URL → HTTP 404
- Playwright: attempt delete PUBLISHED page → blocked
- Playwright: restore past revision → creates new draft
- Jest: slug auto-generation from title  
**Estimated size:** L

---

### 24.3.2 — Website modes + routing + HTTP-404

**Type:** Feature  
**Labels:** `epic-24`, `phase-3`, `routing`

**Description:**  
Implement three explicitly-selectable website modes. Mode selection is an Admin setting (`site.website_mode`); changing mode is additive/routing-only — never deletes pages or sections.

- **One-Pager:** navigation uses anchor links (`/#hero`, `/#services`, etc.); `/blog/:slug`, `/services/:slug`, `/projects/:slug`, `/impressum`, `/datenschutz` still reachable.
- **Multi-Page:** routes generated from published pages; home page has compact intro.
- **Hybrid (default for new installs):** landing page with section teasers + links to standalone pages.

**Real HTTP-404 and HTTP-301 at website level (not just API):** Currently a bad path shows a blank React page returning HTTP 200. This breaks SEO and semantic correctness. Fix requires HTTP status codes at the website/server level, not only at the API level:

- **Frontend (React Router):** a `<Route path="*">` → `NotFoundPage` component that sets `document.title = "404 Not Found"` and `<meta name="robots" content="noindex">`. This handles client-side navigation correctly.
- **Backend (HTTP status):** The Spring Boot backend must return a real HTTP 404 for unknown page slugs. For the SPA deployment, the nginx `try_files` already serves `index.html` for all routes — this means every URL (even unknown ones) returns HTTP 200 with the React bundle. To fix this for crawlers and direct HTTP calls, implement one of:
  - **Option A (preferred if 24.3.3 evaluates server-side HTML shell):** A thin Spring Boot controller at `GET /{slug}` that returns a minimal HTML page with the correct HTTP status code (404 for unknown, 301 for redirected). The React bundle handles the actual render after hydration. This is the "lightweight server-side solution via existing backend architecture" referenced in the user's requirements.
  - **Option B (nginx map):** nginx checks a known-slugs list before `try_files`; unknown slugs get HTTP 404 at nginx level. Requires the slug list to be regenerated on publish.
- **HTTP 301 for redirects:** Slug renames and legacy URL redirects (from 24.3.6) must return real HTTP 301, not client-side React Router redirects (which always return HTTP 200 to crawlers).
- **Cache invalidation on publish:** If a page is published/unpublished, any nginx/CDN cache for that slug must be invalidated. Document the cache-invalidation strategy in the ticket.

Anchor scroll fix: sub-pages linking to `/#section` scroll correctly (fix via `useEffect` on route change).

Reserved paths: validate that slugs like `api`, `admin`, `sitemap.xml`, `robots.txt`, `impressum`, `datenschutz` are reserved and cannot be used for user-created pages. Implement a blocklist in slug validation.

**Acceptance criteria:**
- [ ] All three modes: home page, existing `/blog/:slug` URLs, and legal pages reachable
- [ ] Sub-page → `/#section` anchor scrolls to the correct section
- [ ] Unknown path → `NotFoundPage` component rendered, `document.title` = "404 Not Found", `robots noindex`
- [ ] Backend: `GET /api/pages/{unknown-slug}` returns HTTP 404
- [ ] Reserved slugs (api, admin, sitemap.xml, robots.txt, impressum, datenschutz) cannot be created (backend 400)
- [ ] Mode switch preserves all `pages`/`page_revisions` data (no deletes on mode change)
- [ ] `site.website_mode` persists through Admin UI + page reload
- [ ] Direct URL refresh works (nginx `try_files` already handles this — add regression test)

**Dependencies:** 24.3.1  
**Tests:**
- Playwright: anchor scroll from `/blog/test-post` → `#services` section in view
- Playwright: unknown route → NotFoundPage rendered
- Playwright: `GET /api/pages/nonexistent` returns HTTP 404 (network assertion)
- Playwright: mode switch round-trip (all three modes)
- Playwright: direct URL refresh on `/blog/test-post` returns 200  
**Estimated size:** M

---

### 24.3.3 — Per-route SEO + prerendering feasibility

**Type:** Feature  
**Labels:** `epic-24`, `phase-3`, `seo`

**Description:**  
Per-page metadata and Open Graph tags set on route change using `pages.seo_*` fields.

- `useEffect(() => { document.title = ...; }, [location])` — sets `title`, `description`, `canonical`, OG tags.
- `BlogDetailPage` gets per-post SEO from the `BLOG_POST` page row.
- Structured data (Article JSON-LD for blog posts, Organization JSON-LD for about) only where real data exists.
- OG image: use page's `seo_og_image` if set, else `site.logo`.

**Server-side metadata delivery:** React SPA with client-side routing means direct HTTP requests return the HTML shell without page-specific metadata. This matters for SEO crawlers, social media OG scrapers (Slack, Twitter, LinkedIn), and correct HTTP status codes.

Evaluate these options in order of ascending complexity — stop at the first that meets the requirements:

1. **Lightweight Spring Boot metadata controller (preferred — no new dependencies):** Add a Spring Boot controller at `GET /{slug}` that returns a minimal HTML page (just `<head>` tags: title, description, canonical, og:title, og:description, og:image, og:type). The React SPA bundle loads and takes over. Unknown slugs return HTTP 404; slug redirects return HTTP 301. Builds on the existing backend architecture — no new framework or service. This also solves the HTTP 404/301 requirement from 24.3.2.

2. **Prerender.io or nginx prerender proxy:** Intercept crawler User-Agents at nginx/CDN; serve a cached pre-rendered snapshot. Zero React code change, but introduces an external service dependency and cache invalidation complexity.

3. **Build-time static pre-rendering (react-snap):** Suitable only if the site has ≤50 pages and content changes infrequently. Incompatible with dynamic publishing.

4. **Full SSR framework migration:** Only if no other option meets requirements — explicitly not preferred.

Document the evaluation result, chosen option, and cache-invalidation strategy in `docs/decisions/adr-prerendering.md`. If Option 1 is chosen, implement it in this ticket. Dynamic publications must invalidate any server-side cache for affected slugs.

**Acceptance criteria:**
- [ ] `document.title` changes on each route transition (Playwright: navigate between pages, check title)
- [ ] `<meta name="description">` present and correct on each published page
- [ ] `<link rel="canonical">` correct (absolute URL, matches page slug)
- [ ] Blog post OG tags include `og:type=article` and `article:published_time`
- [ ] Structured data only appears when backing content exists
- [ ] `docs/decisions/adr-prerendering.md` committed (evaluation result + decision)
- [ ] If prerendering is implemented: direct HTTP request to any published page returns correct OG tags in initial HTML

**Dependencies:** 24.3.1, 24.3.2  
**Tests:**
- Playwright: title/meta/canonical for home, blog index, blog post, about
- Playwright: OG tags present in initial page source (not just after JS execution) — if prerendering implemented
- Jest: OG tag construction from page data  
**Estimated size:** M

---

### 24.3.4 — Sitemap & robots.txt

**Type:** Feature  
**Labels:** `epic-24`, `phase-3`, `seo`

**Description:**  
Backend-generated `sitemap.xml` and `robots.txt`. **Three distinct crawl-control mechanisms — treat separately:**

| Mechanism | Controls | Implementation |
|-----------|----------|----------------|
| `robots.txt` (Disallow) | Whether crawlers **visit** a URL | Backend `GET /robots.txt` |
| noindex meta tag | Whether crawlers **index** a page | `<meta name="robots" content="noindex">` in HTML head |
| HTTP status codes | Actual **URL resolution** (404/301/503) | Backend controller + page existence |

A URL can be in `robots.txt Allow` but have noindex (crawlable, not indexed). A DRAFT page returns HTTP 404 — not just robots Disallow. Coming-Soon/Maintenance mode uses HTTP 503, not robots.txt Disallow.

**Sitemap:**
- `GET /sitemap.xml`: all published pages with `seo_robots_index=true`, `<loc>`, `<lastmod>`, `<changefreq>`.
- Full routes: `/`, `/blog/:slug`, `/services/:slug`, `/projects/:slug`.
- One-Pager mode: anchor URLs (`/#about` etc.) — not separate sitemap entries.
- Excludes DRAFT, UNPUBLISHED, and pages with `seo_robots_index=false`.

**robots.txt:**
- `GET /robots.txt`: `Disallow: /admin/`, `Allow: /`, `Sitemap: {site.url}/sitemap.xml`.
- Does NOT use Disallow for Coming-Soon/Maintenance — those use HTTP 503.

**noindex meta tag (from 24.3.3):**
- `seo_robots_index=false` pages include `<meta name="robots" content="noindex">`.
- Coming-Soon/Maintenance mode: noindex on all pages (also HTTP 503).

**Acceptance criteria:**
- [ ] `GET /sitemap.xml` returns valid XML with all and only published+indexable pages
- [ ] Sitemap includes `/blog/:slug`, `/services/:slug`, `/projects/:slug` routes
- [ ] DRAFT pages not in sitemap and return HTTP 404 (not just robots Disallow)
- [ ] `GET /robots.txt` has correct `Disallow: /admin/` and `Sitemap:` directive
- [ ] New page published → appears in sitemap (integration test)
- [ ] `seo_robots_index=false` pages have noindex meta tag AND excluded from sitemap
- [ ] Coming-Soon mode: HTTP 503 (not robots.txt approach)

**Dependencies:** 24.3.3  
**Tests:**
- Backend integration test: sitemap XML parse, check URL list including /blog, /services, /projects
- Backend integration test: DRAFT page not in sitemap; HTTP 404 for DRAFT slug  
**Estimated size:** S

---

### 24.3.5 — Navigation derivation

**Type:** Feature  
**Labels:** `epic-24`, `phase-3`, `frontend`

**Description:**  
Header/footer navigation computed from published+nav-visible pages (`nav_visible=true`, ordered by `nav_order`) rather than a hardcoded list. Manually curated external links and custom order preserved via an explicit `nav_items_extra` Settings key (JSON array: `[{ label, url, order }]`) merged with the computed page list.

**Acceptance criteria:**
- [ ] Publishing a new page with `nav_visible=true` → appears in nav without a code change
- [ ] Unpublishing a page → disappears from nav immediately on next load
- [ ] External/extra links in `nav_items_extra` survive a page list change
- [ ] No nav links to DRAFT pages
- [ ] One-Pager mode: nav items generate anchor links, not full routes

**Dependencies:** 24.3.1, 24.3.2  
**Tests:**
- Playwright: publish a page → nav link appears; unpublish → link gone
- Jest: merge rule with ties  
**Estimated size:** S

---

### 24.3.6 — URL preservation + redirects (NEW)

**Type:** Feature  
**Labels:** `epic-24`, `phase-3`, `routing`, `migration`

**Description:**  
Preserve all existing public URLs so that external links, search engine indexes, and bookmarks continue to work after the migration. This protects SEO authority and prevents broken links.

**URLs to preserve:**

- All existing published blog post URLs: `/blog/:slug` and language-dependent variants (e.g. `/blog/de/:slug` if used).
- All existing section anchor URLs: `/#hero`, `/#services`, `/#portfolio`, `/#contact`, `/#about`.
- Any hardcoded page URLs that exist as external links (verify by checking `content.blog.posts[*].slug` and existing nav structure).

**Redirect strategy:**

- Backend: `GET /api/pages/by-old-slug/{oldSlug}` → returns the new page slug if the old slug was renamed.
- Frontend: a `<SlugRedirect>` component checks the new slug registry on mount if the current slug returns 404; if a redirect is found, issues a client-side `navigate(newSlug, { replace: true })`.
- For pre-migration blog slugs that differ from new page slugs: a `slug_redirects` table (or a `AppSetting` key `site.slug_redirects` JSON) maps old → new.
- Language-dependent blog slugs: the existing `TranslationController` public API endpoints are checked; if any existing URL uses a language prefix, those endpoints must continue to work or return a redirect.

**Audit before cutover:** Before Phase 3 cutover, run a link audit: crawl all existing public URLs and confirm each returns either 200 (preserved) or 301 (redirected). Document the audit in `docs/baseline/url-audit.md`.

**Acceptance criteria:**
- [ ] `GET /blog/:existing-slug` returns 200 (preserved) or 301 (redirected) — never 404 — after migration
- [ ] `GET /#hero` anchor still scrolls to the Hero section in all website modes
- [ ] Language-dependent blog URLs (`/blog/de/:slug` etc.) preserved or redirected
- [ ] `docs/baseline/url-audit.md` committed (crawl results before + after)
- [ ] Zero previously-valid URLs return 404 after cutover

**Dependencies:** 24.3.2  
**Tests:**
- Playwright: each previously-published blog URL returns 200 or follows redirect to 200
- Backend integration test: slug_redirects map lookup  
**Estimated size:** M

---

## Phase 4 — Visual Page Builder 2.0

### 24.4.1 — Section library + content editor UI

**Type:** Feature  
**Labels:** `epic-24`, `phase-4`, `page-builder`

**Description:**  
Extends the existing PageBuilder (`PageBuilder.tsx`) with the section type registry from 24.2.3. Combines the former separate "section library" and "content editor" tickets — building them together avoids a split implementation that would need to be rewritten.

**Section library panel:**
- Visual mini-mockups per type+variant (SVG/CSS thumbnails, not screenshots).
- Add section: choose type + variant, inserts at bottom or after selected.
- Remove section: confirmation prompt; with PUBLISHED_WITH_DRAFT state shown.
- Duplicate section: deep copy of content JSONB, new UUID, position+1.
- Move: up/down buttons (primary) + drag-and-drop (secondary/enhancement only; not the sole access method).
- Toggle section visibility.

**Content editor per section:**
- Driven by the section registry's `contentSchema`.
- Text fields, rich text (bold/italic/links only — no HTML injection), image picker from existing Media Library, alt-text field (required for image fields), alignment options.
- Responsive preview: Desktop / Tablet / Mobile × Light / Dark using `PageRenderer mode='preview'` (same renderer as 24.2.3 — no separate preview logic).
- Shows only fields valid for the current type+variant.
- **Draft integration:** all edits accumulate in a local draft state. The "Save Draft" button calls `saveDraft`. 409 conflict dialog (from 24.3.1) works here too — local edits preserved, admin can reconcile.

**Acceptance criteria:**
- [ ] All section types with their variants visible in the library
- [ ] All operations (add/remove/duplicate/move/toggle) reachable via keyboard alone
- [ ] Reorder without DnD (up/down buttons) works
- [ ] DnD works as an enhancement (not required for access)
- [ ] Confirmation prompt before removing a section from a PUBLISHED page
- [ ] Every content field for every registered section type is editable
- [ ] Alt-text field always present for image fields (required)
- [ ] Rich text: no raw HTML input or script injection possible
- [ ] Preview shows the same layout/fonts/colors as the public runtime (PageRenderer parity)
- [ ] 409 conflict dialog preserves local edits for admin reconciliation

**Dependencies:** 24.2.3, 24.3.1  
**Tests:**
- Playwright: add → move → remove section via keyboard only
- Playwright: edit Hero content → preview updates immediately
- Jest: rich text sanitization (no `<script>` survives)
- Playwright: 409 conflict dialog shown; local edits not lost  
**Estimated size:** XL

---

### 24.4.2 — Shared preview parity

**Type:** Quality / Hardening  
**Labels:** `epic-24`, `phase-4`, `page-builder`

**Description:**  
Verify and enforce pixel-level parity between admin preview and the public site using the shared `PageRenderer` from 24.2.3. This ticket closes the parity loop, confirms the renderer works for all section variants, and adds the visual regression test suite that will catch future regressions.

The `PageRenderer` already exists from 24.2.3. This ticket:
1. Runs the full section variant matrix through both preview and live modes and confirms no visual differences beyond ≤ 1% pixel delta.
2. Adds Playwright visual regression tests (screenshot comparison with committed baselines) for each section variant × 2 themes × 2 modes. These become a permanent part of the CI suite.
3. Fixes any regressions found.
4. Confirms preview mode isolation: admin preview changes do not affect `localStorage`, color mode, or `document.documentElement`.

**Acceptance criteria:**
- [ ] Admin preview and public page render identically for the same `sections` data (Playwright: screenshot diff ≤ 1% pixel delta for all section variants)
- [ ] Preview changes don't affect `localStorage` or site color mode
- [ ] Playwright visual regression test suite committed and passing in CI
- [ ] No duplicate component logic between admin and public

**Dependencies:** 24.4.1  
**Tests:**
- Playwright: visual regression test for each section variant × 2 themes × 2 modes (committed baselines, CI fails on delta > 1%)  
**Estimated size:** M

---

### 24.4.3 — Website Compositions (NEW)

**Type:** Feature  
**Labels:** `epic-24`, `phase-4`, `page-builder`, `compositions`

**Description:**  
Three predefined full-page layout compositions that combine section types, spacing rhythms, and nav order into a coherent design starting point. Compositions are starting points — they don't lock the user in; sections can be freely edited or removed after applying. Compositions do not introduce new color themes (stays at exactly 5) and are compatible with all 5 themes × Light/Dark/Auto.

**The three compositions:**

| Composition | Character | Key sections | Hero variant |
|-------------|-----------|--------------|--------------|
| **Editorial** | Portfolio, creative agency, photography studio — large typography, asymmetric layout, high-quality imagery | Hero (Editorial), Portfolio (Masonry), About (Editorial), Blog (Magazine), Contact (Minimal) | Editorial |
| **Modern Bento** | Technology, SaaS, startup — modular grids, modern hero, metric highlights | Hero (Bento), Services (Bento), Testimonials (Grid), About (Statistics), Contact (Split) | Bento |
| **Business** | Professional services, consulting, trust-first — clear structure, professional service presentation | Hero (Centered), Services (Cards), About (Text/Image), Testimonials (Featured Quote), Contact (Full-width) | Centered |

**UX:**
- Admin can preview a composition in `PageRenderer mode='preview'` before applying it.
- **Applying a composition creates a new draft revision** — it never modifies the published revision directly. The admin must explicitly publish after applying.
- **Content preservation rules when applying:**
  - If the page already has a section of the same type, preserve its content and update only the variant. If multiple sections of the same type exist (e.g., two Hero sections from prior editing), apply the composition variant to the first occurrence and leave additional occurrences unchanged.
  - Custom sections (`CUSTOM` type) are always preserved at their current position.
  - Additional sections not in the composition template are preserved at the end of the section list.
  - Individual section settings (visibility flags, link overrides) are preserved.
- New section types in the composition (e.g., Testimonials if not present) are added with placeholder content. **Placeholders are shown only in the admin editor** and never on the public site (a section with only placeholder content must not be published — the publish action must warn if placeholder content exists).
- After applying, all sections are editable/removable as normal.
- Composition selection is in the Page Management UI, available on pages of type `STANDARD`.
- **Global vs. page-scoped changes:** Compositions affect page sections only. Header/footer variant changes and website mode changes are global settings, clearly separated from composition selection in the UI — applying a composition does not implicitly change header variant, footer variant, or website mode.
- Before applying, the admin can preview the composition applied to the current page's content (shows what it would look like with existing content in new variants).
- After applying (as draft), the admin can restore the previous draft via the Restore action.

**Acceptance criteria:**
- [ ] Three compositions visible in admin with preview (shows current content in new composition variants)
- [ ] Applying creates a new draft revision; published revision unchanged until explicit Publish
- [ ] Existing section content preserved; variants and order updated per rules above
- [ ] Multiple same-type sections: first occurrence updated, additional preserved
- [ ] Custom sections preserved at their current position
- [ ] New section types added with placeholder content; Publish warns if placeholder content present
- [ ] Placeholders visible only in admin editor, never on public site
- [ ] Global settings (header/footer variant, website mode) not affected by composition change
- [ ] Restore action reverts a composition application to the prior draft
- [ ] All three compositions render correctly in all 5 themes × light/dark (automated matrix)
- [ ] No horizontal overflow at 320px for any composition
- [ ] Mobile layout: single-column stacking works for all three
- [ ] Visual regression snapshots committed for each composition × 2 themes × 2 modes

**Dependencies:** 24.4.2  
**Tests:**
- Playwright: apply Editorial composition → existing Hero content preserved
- Playwright: visual regression matrix (3 compositions × 2 themes × 2 modes)
- Playwright: no overflow at 320px for all three compositions  
**Estimated size:** L

---

### 24.4.4 — Blog/legacy compatibility cutover

**Type:** Feature / Migration  
**Labels:** `epic-24`, `phase-4`, `migration`

**Description:**  
This ticket retires the legacy CMS components only after the new page builder reaches full feature parity. The cutover happens in two steps:

**Step 1: Feature parity verification**
Before retiring anything, verify:
- [ ] All blog management functions available in the new page UI: create, edit, publish, delete, SEO per post, slug management.
- [ ] All existing blog URLs return 200 or 301 (from 24.3.6).
- [ ] DeepL auto-translation works for `BLOG_POST` pages via the existing `TranslationService`.
- [ ] All languages and translation UX preserved (language selector, translation status).
- [ ] All existing Custom Sections can be created/edited/deleted in the new page builder.

**Step 2: Retirement (only after parity confirmed)**
- Remove `BlogManager.tsx` and its route `/admin/blog`.
- Remove `/admin/seo` route (replaced by per-page SEO fields in 24.3.1).
- Delete the old Settings-based `content.*` keys from `SettingsSeeder` (they were preserved during migration; now safe to remove).
- Remove the compatibility shim in `ContentContext`/`App.js` that read from Settings keys.
- Run final migration to remove any remaining Settings keys that have been superseded.

**URL preservation guarantee:** Blog URL preservation (24.3.6) is verified before this ticket's retirement step runs. Existing `/blog/:slug` URLs must still return 200/301 after cutover.

**Acceptance criteria:**
- [ ] Feature parity checklist above is explicitly verified (Playwright: each function)
- [ ] All existing blog URLs return 200 or 301 after Settings-key removal
- [ ] `BlogManager.tsx` removed; blog managed through generic page UI
- [ ] `/admin/seo` removed; SEO managed through per-page fields
- [ ] `ContentContext` compatibility shim removed
- [ ] No remaining `content.*` Settings keys read by any component
- [ ] All 5 languages, DeepL, and translation UX fully functional on new pages
- [ ] `./mvnw test` and `yarn test` green after cutover

**Dependencies:** 24.4.1  
**Tests:**
- Playwright: create → edit → publish a blog post through new UI
- Playwright: auto-translate a blog post via DeepL
- Playwright: all pre-migration blog URLs still reachable
- Jest: no component imports from `BlogManager.tsx` (grep-based)  
**Estimated size:** M

---

## Phase 5 — Integration, Performance, Accessibility, Docs

### 24.5.1 — Bundle splitting

**Type:** Performance  
**Labels:** `epic-24`, `phase-5`, `performance`

**Description:**  
`React.lazy`/`Suspense` for all `/admin/*` routes. Public visitors no longer download the entire admin app. Safe to land earlier (after Phase 1) if convenient.

**Acceptance criteria:**
- [ ] `yarn build` produces a separate admin chunk (network tab: admin JS not loaded on public home page)
- [ ] Admin routes still load and work correctly
- [ ] No FOUC or uncaught suspension on admin page load

**Dependencies:** 24.0.1 (safe to land any time after Phase 1)  
**Tests:**
- Playwright: home page network requests — no `admin` chunk fetched
- Playwright: all admin routes load without error  
**Estimated size:** S

---

### 24.5.2 — Full accessibility pass

**Type:** Quality  
**Labels:** `epic-24`, `phase-5`, `accessibility`

**Description:**  
Systematic WCAG 2.2 AA audit of all new section variants using all 5 themes × light/dark. Extends the existing Playwright theme-regression suite.

- Automated: axe-core scan per route × theme × mode.
- Manual checks (not automatable): heading hierarchy, logical reading order, meaningful link text, Reduced Motion, focus management in the page builder.
- Real browser tests: layout, overflow, responsive typography, navigation, focus indicators, animations in all five themes × light/dark.
- Fix all failures before marking this ticket done.

**Acceptance criteria:**
- [ ] Zero axe-core critical/serious violations in any theme × mode combination
- [ ] All section variants: logical heading order (no skipped levels)
- [ ] All links have meaningful text (no "click here")
- [ ] `prefers-reduced-motion` suppresses all CSS animations and transitions
- [ ] Touch targets ≥ 44×44px on mobile (Playwright: computed size check)
- [ ] Real browser test: layout and overflow verified in all 5 themes × light/dark on 320px viewport
- [ ] Focus indicators visible and correct in all themes × modes
- [ ] Animations tested: AOS, transitions, hover effects all respond to `prefers-reduced-motion`

**Dependencies:** All Phase 2–4 tickets  
**Tests:**
- Playwright: axe-core scan matrix (5 themes × 2 modes × 3 website modes)
- Playwright: overflow test at 320px for all section variants (5 themes × 2 modes)
- Playwright: focus indicator visibility across all interactive elements in all themes  
**Estimated size:** M

---

### 24.5.3 — Performance verification

**Type:** Quality  
**Labels:** `epic-24`, `phase-5`, `performance`

**Description:**  
Real performance measurements — not estimated or fabricated numbers. Document environment (local or CI, Chrome DevTools, slow-4G throttling profile). Responsive image delivery verified end-to-end.

- Lighthouse baseline-vs-after comparison.
- Verify that `srcSet`/`sizes` on `ResponsiveImage` actually serve appropriately-sized images (network tab: measure actual image bytes transferred at 390px vs. 1440px viewport).
- CLS: verify that all images have `width`/`height` or `aspect-ratio` attributes preventing layout shifts.
- LCP: confirm hero image is `fetchpriority="high"` and not lazy-loaded.

**Acceptance criteria:**
- [ ] LCP ≤ 2.5s (lab, slow-4G) on home page
- [ ] CLS ≤ 0.1 on home page
- [ ] INP: not measurable in lab — documented honestly; no field data fabricated
- [ ] Comparison to 24.0.1 baseline in `docs/baseline/lighthouse-after.md`
- [ ] Responsive images: at 390px viewport, images served are ≤ 2× the display size in bytes (network tab measurement, documented)
- [ ] No `loading="lazy"` on any above-fold image (Playwright audit)

**Dependencies:** 24.0.1, 24.5.1  
**Tests:**
- Playwright: `img[loading]` and `img[fetchpriority]` audit on home page
- Lighthouse run, results committed  
**Estimated size:** S

---

### 24.5.4 — Cross-combination E2E + visual regression

**Type:** Quality  
**Labels:** `epic-24`, `phase-5`, `testing`

**Description:**  
Risk-based E2E coverage of the three website modes × key flows, plus the full Playwright visual regression suite for all 5 themes × light/dark.

**E2E flows:**
- One-Pager: home-page anchor nav, `/blog/:slug` still works.
- Multi-Page: route generation from published pages, 404 for non-existent slug.
- Hybrid: landing-page teasers link to standalone pages, section-anchor from sub-page.
- Page Builder: add section → save draft → publish → public page shows new section.
- SEO tags present on each route (title, description, canonical).
- Mobile (390px viewport): all three modes.
- Keyboard: all primary page-builder actions (save, publish, discard, section add/move/remove).
- Reduced Motion: no animations fire.
- Draft isolation: DRAFT page public URL → HTTP 404.
- 409 conflict: concurrent edit scenario → conflict dialog shown; local edits preserved.

**Visual regression suite (reproducible, not manual screenshots):**
- Playwright visual comparison for all 5 themes × light/dark × Desktop/Mobile.
- Committed baseline screenshots in `docs/visual-regression/`.
- **Stable test environment:** pin Playwright browser version in `package.json` (`@playwright/test` exact version); use the same font-loading strategy as production (not system fallback fonts); use deterministic test data (no timestamps, no live API data).
- **Pixel delta threshold is not a blanket acceptance.** The 1% threshold is a starting baseline for detecting accidental regressions, not a license to ignore small visual differences. Any failing diff must be manually reviewed before updating baselines; layout breaks, misaligned elements, and color errors must be fixed even if below 1%.
- **Geometry and CSS checks in addition to pixel diff:** Use `element.getBoundingClientRect()` and `getComputedStyle()` assertions for critical layout properties (e.g., hero height, section padding, button size) that pixel diff alone may miss on subpixel rendering.
- Covers: home page, blog index, blog post, all website modes, all 3 website compositions, header variants, footer variants.
- **Responsive image delivery test:** At 390px viewport (1× DPR) and 1440px viewport (2× DPR), assert that the network-transferred image bytes are ≤ 2× the display size in the respective dimension. Playwright network interception captures the actual Content-Length header.

This replaces the manual screenshot approach with a reproducible, CI-enforced regression gate. Existing `theme-regression.spec.ts` tests from PR #23 must be preserved and must continue to pass.

**Acceptance criteria:**
- [ ] All listed E2E flows pass in CI (single worker, 90s timeout, 2 retries)
- [ ] No new test flakes introduced
- [ ] Visual regression suite: all 5 themes × light/dark × Desktop/Mobile passing against pinned baselines
- [ ] CI fails when a visual regression is introduced (verified by temporarily introducing a known regression)
- [ ] Pixel delta > 1% alerts reviewed manually; layout/color errors fixed regardless of threshold
- [ ] Geometry assertions on critical layout elements pass
- [ ] Responsive image bytes within 2× display size at 390px and 1440px viewport
- [ ] Decorative images with `alt=""` present are accepted as valid (no test failure for intentional empty alt)
- [ ] Existing `theme-regression.spec.ts` tests still passing
- [ ] Security tests: DRAFT page public URL returns 404; draft translations not accessible via public API
- [ ] Concurrent write test: two concurrent `saveDraft` calls → one 409, local edits preserved
- [ ] Migration verification: re-run migration on populated DB → confirmed no-op; legacy Settings count matches pre-migration baseline

**Dependencies:** All Phase 2–4  
**Tests:** New Playwright spec files, extend `theme-regression.spec.ts` where possible  
**Estimated size:** L

---

### 24.5.5 — Final docs, migration notes, CI

**Type:** Docs / Chore  
**Labels:** `epic-24`, `phase-5`, `documentation`

**Description:**  
- Migration guide for existing installs: data migration steps, what changes, how to verify, rollback procedure.
- Admin guide for the new page builder: draft/publish workflow, compositions, website modes, SEO, blog management.
- Final CI: all three jobs (backend/frontend/E2E) green on the epic's final state.
- Self-review: grep for `TODO`/`FIXME`/`console.log`, no debug artifacts in committed code.

**Acceptance criteria:**
- [ ] `docs/admin-guide/page-builder.md` committed and accurate (draft/publish, compositions, website modes, SEO)
- [ ] `docs/admin-guide/migration-guide.md` committed (steps, rollback, verification)
- [ ] All three CI jobs green on final `dev` state
- [ ] Zero new `TODO`/`FIXME`/`console.log` in committed code (grep check)
- [ ] `docs/decisions/adr-prerendering.md` committed (from 24.3.3)

**Dependencies:** All previous tickets  
**Tests:** CI green is the test  
**Estimated size:** S

---

## Summary table

| Ticket | Phase | Size | Risk | Priority |
|--------|-------|------|------|----------|
| 24.0.1 | 0 | XS | Low | Blocker |
| 24.0.2 | 0 | S | Low | High |
| 24.1.1 | 1 | M | Low | High |
| 24.1.2 | 1 | M | Low | High |
| 24.1.3 | 1 | S | Low | Medium |
| 24.1.4 | 1 | M | Low | High |
| 24.1.5 | 1 | S | Low | High |
| 24.2.1 | 2 | L | Medium | Blocker for Phase 2 |
| 24.2.2 | 2 | XL | **HIGH** | Critical path |
| 24.2.3 | 2 | L | Medium | Blocker for variants |
| 24.2.4 | 2 | L | Low | High |
| 24.2.5 | 2 | M | Low | Medium |
| 24.2.6 | 2 | M | Low | Medium |
| 24.2.7 | 2 | XS | Low | Medium |
| 24.2.8 | 2 | XL | Low | Medium (can split) |
| 24.2.9 | 2 | M | Low | Low |
| 24.3.1 | 3 | L | Medium | High |
| 24.3.2 | 3 | M | Medium | High |
| 24.3.3 | 3 | M | Low | High |
| 24.3.4 | 3 | S | Low | Medium |
| 24.3.5 | 3 | S | Low | Medium |
| 24.3.6 | 3 | M | Medium | **High** (protects SEO) |
| 24.4.1 | 4 | XL | Low | High |
| 24.4.2 | 4 | M | Low | High |
| 24.4.3 | 4 | L | Low | High |
| 24.4.4 | 4 | M | Medium | High |
| 24.5.1 | 5 | S | Low | Medium (can land earlier) |
| 24.5.2 | 5 | M | Low | High |
| 24.5.3 | 5 | S | Low | Medium |
| 24.5.4 | 5 | L | Medium | High |
| 24.5.5 | 5 | S | Low | Medium |

**Total tickets:** 31  
**Highest-risk ticket:** 24.2.2 (data migration — full content enumeration + UUID key rewrite + rollback)  
**Second-highest risk:** 24.2.1 (Draft/Publish schema — foundational for everything)  
**Can begin immediately after gate:** 24.0.2 (cleanup), 24.1.x (design system) — independent of schema work  
**New vs. original:** 24.3.6 (URL preservation) and 24.4.3 (Website Compositions) are new; former 24.4.3–24.4.5 (Shared renderer, Draft/publish wiring, Auth+audit) consolidated into 24.2.1 (schema embeds auth/audit), 24.2.3 (PageRenderer moved to Phase 2), and 24.3.1 (Draft/Publish UI).

---

## What is NOT in this plan

- No SSR / Next.js migration (prerendering evaluated in 24.3.3 as a lightweight option only)
- No new color themes (stays at exactly 5)
- No locale-prefixed routing (`/de/...`)
- No generic low-code editor or HTML/CSS/JS injection
- No auto-generated legal text (Impressum/Datenschutz)
- No fabricated testimonials or social proof
- No `BlogManager.tsx` retirement before full feature parity (24.4.4)
- No modification of existing Flyway migration files (V1–V10)
