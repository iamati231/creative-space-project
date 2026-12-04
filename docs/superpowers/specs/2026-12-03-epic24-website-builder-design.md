# Epic #24 — CreativeSpace Modern Website Experience 2.0: Design & Phased Plan

Status: draft, pending review. Source: [Issue #24](https://github.com/iamati231/creative-space-project/issues/24).
Depends on: [Issue #20](https://github.com/iamati231/creative-space-project/issues/20) / [PR #21](https://github.com/iamati231/creative-space-project/pull/21), [Issue #22](https://github.com/iamati231/creative-space-project/issues/22) / [PR #23](https://github.com/iamati231/creative-space-project/pull/23) — both open at time of writing.

## Intent

Evolve CreativeSpace into a modern, modular website builder: high-quality responsive sites with an editorial aesthetic, modular layouts, and a flexible page structure, in the spirit of Framer/Webflow's design quality without their complexity. Hybrid (landing page + detail pages) is the recommended default structure; One-Pager and Multi-Page stay fully supported and configurable. Existing sites must keep working unchanged after the update; a structural change is a deliberate admin action, never automatic.

## Goals

- A modern design system (typography scale, spacing, editorial layout patterns) layered on the **five existing themes** — no new theme presets, no change to their light/dark/auto palettes.
- Configurable section layouts: a typed registry of section types and variants (Hero, Services, Portfolio, Testimonials, FAQ, etc.), each usable with every theme and both color modes.
- Real page management: stable IDs, validated unique slugs, draft/publish status, per-page SEO, three selectable website modes (One-Pager / Multi-Page / Hybrid).
- Visual Page Builder 2.0: extends the existing page builder rather than replacing it with a second, competing editor.
- WCAG 2.2 AA, mobile-first (320–1440px), a real Core Web Vitals budget.
- Zero data loss, no partially-applied migrations, no legacy overrides leaking outside their intended fields — the same bar Issue #20/#22 already set for theming.

## Non-goals / anti-goals

- No new theme presets; theme, website mode, and section layout stay three independent axes.
- No SSR/Next.js migration (see Approach: Rendering below) and no blanket framework rewrite.
- No generic low-code editor or free HTML/CSS/JS injection.
- No locale-prefixed routing (`/de/...`) — not requested by the epic, and a separately large feature; current client-side-only language switching is preserved and extended to new SEO fields the same way.
- No fabricated social proof (testimonials/reviews) and no auto-generated legal text for Impressum/Datenschutz — those stay admin-authored content.
- No work starts against `dev` until PR #21 and PR #23 are merged; this document is the audit + plan Issue #24 explicitly asks for while those are still in flight.

## Constraints

- Keep the existing React/TypeScript (CRA) + Spring Boot 4 + PostgreSQL/Flyway architecture.
- Preserve existing public URLs (`/blog/:slug`), anchor links, feature flags, translations, and media.
- Preserve the content-translation mechanism: public content is **not** translated via `react-i18next`'s `t()` — `ContentContext` loads German as the base and patches leaf string values by dotted JSON path from `/api/public/translations/{lang}`. Any new content schema must keep this path-addressable-leaf-strings property or translations silently break. Concretely: a `translations` row's key is `"<root>.<dotted-path>"`; today `<root>` is a fixed Settings key name (e.g. `content.portfolio`). Under the new schema `<root>` becomes that section's stable `page_sections.id` (a UUID assigned once at row creation, unaffected by `position`/reordering) — so **24.2.2's migration must also rewrite every existing non-German `translations` row's key prefix** (old Settings-key root → the new section's id), for every language, not just migrate the base German content. Skipping this silently discards all existing non-German translated content the moment the new schema goes live. 24.2.2's test coverage must include this rewrite explicitly (a before/after diff over `translations` rows, not just over content values).
- `/api/admin/**` is already globally gated to `ROLE_ADMIN` (`SecurityConfig.java:50`) — new admin endpoints need no endpoint-level auth wiring.
- Schema changes go through Flyway (confirmed real and active: 10 migrations, `ddl-auto=validate` everywhere) — no reliance on Hibernate auto-DDL.

## Current-state audit (grounding for every decision below)

Three areas were audited against the actual repo (not assumed from the issue text):

**Page/section architecture.** `App.js` composes the home page from one flat settings key, `content.page.blockOrder` (an array of `{id, enabled}`), resolved against a built-in `sectionMap` or a custom-section map — there is no explicit "built-in vs. custom" type, just which map the id resolves in. Built-in sections (Hero, About, Services, Portfolio, Blog, Contact, Header, Footer) each have their own fixed, hardcoded content shape; custom sections are a separate generic blob supporting exactly two templates (`text`, `cards`). **No unified per-block schema exists today.** Hero is a single fixed layout; Portfolio is auto-rotate-only, renders all slides unconditionally, and has no `alt` text at all. **Testimonials and FAQ don't exist as components at all** — only a placeholder string in the "add section" UI suggests the idea. The current page builder's concurrency guard is an ad-hoc re-fetch-and-compare, not real optimistic locking. A few small pre-existing bugs surfaced too: a dead `/blog` index link (no such route exists), `CustomSection`'s own alternating-background prop is dead code (real alternation happens externally in `App.js`), and `Hero.tsx` redundantly re-initializes AOS on top of the global init. There's also a dedicated `/admin/blog` screen (`BlogManager.tsx`) for editing blog posts today — once 24.2.2 converts blog posts into real `pages`/`page_sections` rows, this becomes a second, non-integrated editor for the same data (the same anti-pattern the epic already rejects for `/admin/seo`); see 24.3.1.

**Backend persistence.** Settings are a genuine flat EAV table (`settings`: key/value/category, real `@Version` column). `SettingsService.setAll()` is a **proven, exercised** atomic multi-key write: `@Transactional`, any version conflict throws `ObjectOptimisticLockingFailureException`, the whole batch rolls back, the controller maps it to a 409 naming the conflicted key — `SettingsSeeder`'s own theme migrations already rely on exactly this. But `content.page.blockOrder` is a single TEXT value holding one JSON array — **there is no page entity, no page IDs, nothing to query** — and the frontend's page builder doesn't actually call the versioned write path, despite the backend supporting it end-to-end (cross-confirmed independently by both the backend and frontend audits). Flyway is real and active (V1–V10). A backend draft/publish mechanism (`saveDraft`/`getDraft`/`publishDraft`) already exists and is fully wired through the API client — but is called by **no UI today**, so it's unvalidated dead code, not a proven pattern. Feature flags are three hardcoded boolean settings (`feature.blog.enabled`, `feature.portfolio.enabled`, `feature.contact.upload.enabled`) with no generic flag system on either side.

**SEO, deployment, performance, tests.** SEO is effectively zero: `document.title`/meta description/OG tags/canonical are set **once, globally**, from `site.name`/`site.tagline`/`site.url` (`SettingsContext.applySettings`), never per route. The existing admin "SEO Settings" page (`/admin/seo`) is **dead code** — it writes `seo.*` settings keys that nothing on the live site ever reads back. No `sitemap.xml`, no `robots.txt`, no structured data anywhere. It's a pure CRA SPA statically served by nginx; `try_files $uri $uri/ /index.html` **already handles deep-link refresh correctly** — routing itself is not broken, only per-route metadata is missing. There is zero code-splitting: every admin screen (dashboard, editors, media library, user manager) is eagerly bundled with the public site, so a public visitor downloads the entire admin app. `public/index.html` also loads a redundant, apparently-unused copy of React/ReactDOM from a CDN alongside the properly bundled production copy. Test coverage: 4 Jest files (all theming/i18n-utility), 1 Playwright spec (theme regression only), 11 backend test files (auth/contact/settings/translations) — nothing today touches routing, page content, or SEO, because none of it exists yet to test. CI already runs backend/frontend/E2E jobs with no branch restriction on `pull_request` (fixed this session for PR #23's own stacked-PR problem), so a new epic branch/PR will be checked correctly once opened.

## Approach: data model for pages and sections

This is the one decision substantial enough to change the shape of the whole plan, so it's recorded here explicitly rather than left implicit.

**Option considered and rejected: extend the EAV settings table** (e.g. one `content.pages` key holding a JSON array of page objects). Fastest to start, zero new migration — but `@Version` locks per *key*, not per page, so two admins editing *different* pages would collide on the same lock; slug uniqueness and page lookup would need hand-rolled scans of a single growing JSON blob instead of a DB constraint/query; audit-log entries could only say "the pages blob changed," not which page.

**Chosen: a new typed schema** — `pages` and `page_sections` tables via Flyway, with a real per-row `@Version` column, reusing the exact optimistic-locking idiom (`@Version` + `ObjectOptimisticLockingFailureException`) already proven elsewhere in this codebase. This also matches how the rest of the project already models real entities (`Contact`, `Translation`, `AuditLog`, `AppUser` are all typed; `Settings` is the deliberate narrow exception for simple global config, not the dominant pattern) — and the issue text itself pre-authorizes exactly this move if justified. Settings/EAV is **not** being replaced wholesale: branding, theme, feature flags, and other site-wide config stay exactly where they are.

Sketch (concrete enough to plan tickets against, not final column-level DDL):

```
pages
  id              uuid, pk
  slug            text, unique, validated format ([a-z0-9-]+, empty string reserved for home)
  is_home         boolean, partial unique index (at most one true)
  title           text
  status          enum: DRAFT | PUBLISHED
  page_type       enum: STANDARD | BLOG_INDEX | BLOG_POST | LEGAL
  nav_visible     boolean
  nav_order       int
  seo_title, seo_description, seo_og_image, seo_canonical_override, seo_robots_index
  created_at, updated_at, version

page_sections
  id              uuid, pk
  page_id         fk -> pages
  position        int
  section_type    text, validated against the section-type registry
  variant         text, validated against that type's allowed variants
  content         jsonb   -- leaf string paths stay translation-key-addressable
  visible         boolean
  version
```

Header and footer stay **site-wide settings** (today's `content.header.*`/`content.footer.*` plus a new variant field each), not `page_sections` rows — they aren't per-page.

Migration path: a Flyway schema migration creates the tables; a separate, idempotent data migration (same idempotency-guard convention as `SettingsSeeder`'s existing theme migration — a version marker, not a flag that can double-apply) converts today's implicit home page (`blockOrder` + each built-in section's `content.*` fields + `content.page.customSections`) into one `pages` row (`is_home=true`) plus its `page_sections` rows, and converts `content.blog.posts` into individual `BLOG_POST` pages plus a `BLOG_INDEX` page for `/blog` (fixing the dead `/blog` link for free). Legal pages (`/impressum`, `/datenschutz`) are **not** auto-generated with placeholder legal text — routing supports those slugs, but content is admin-authored via the new page management UI, per the epic's own explicit caution against publishing legally questionable boilerplate. `page_sections.content` keeps the same leaf-string-path shape the translation patcher already expects, so the existing `Translation` lookup convention (key stripped of a namespace prefix) extends rather than breaks.

## Approach: draft/publish semantics (proposed — confirm)

The dead `saveDraft`/`getDraft`/`publishDraft` mechanism's whole point was staging edits behind a shadow `key + ".draft"` entry so editing never touched what was already live. The `pages`/`page_sections` sketch above has only one `content` column per section, not a draft/live split — so, taken literally, editing an already-PUBLISHED page's sections would go live the instant it's saved, and `status` would only gate whether the page is reachable at all.

**Proposed: that's exactly what we build (Option A, live-edit).** A page in `DRAFT` status is unreachable to the public regardless of how many times its sections are edited — which covers the single most common real case (building a new page before it's public) for free, with the one `content` column the sketch already has. "Unsaved changes" stays a browser-only concept (React state before the admin clicks Save); ticket 24.4.4 becomes a status toggle plus the existing optimistic-lock/409-conflict UI, not a draft/live content split.

**Rejected for this epic: Option B, staged drafts on an already-published page** — a second `draft_content` column (or shadow table), a "Publish" action that copies draft→live atomically, a per-page "has unpublished changes" indicator, and draft content needing the same translation-key handling as live content. This is a legitimate, separately-sized feature (protects a live marketing page from a half-finished edit going public) but doubles the jsonb/translation-key surface and is not what the epic asks for. Flagged as a possible future follow-up, not built now.

## Other calls made without a separate question (stated here so they're visible, not silent)

- **No SSR/Next.js migration.** The actual gap is per-route metadata, not routing (nginx's fallback already works) — fixed directly via per-page SEO fields and `document.title`/meta/canonical/OG updates on route change, plus a generated `sitemap.xml`/`robots.txt`. If true no-JS crawlability becomes a real requirement later, a minimal prerender-for-bots proxy is a clearly separate, flaggable future option — not built now.
- **Bundle splitting** via `React.lazy`/`Suspense` for every `/admin/*` route — confirmed quick, safe win (no CRACO/eject needed).
- Remove the redundant CDN React/ReactDOM `<script>` tags in `public/index.html` — confirmed dead weight.
- Replace the dead `/admin/seo` page with real per-page SEO fields (Phase 3); don't maintain two parallel, non-integrated SEO UIs.
- Reuse the existing-but-unused backend draft/publish **concept** — implemented properly against real `pages.status`, not the dead `.draft`-suffixed Settings convention.
- Fold in the small, already-confirmed bugs (dead `/blog` link, `CustomSection` dead prop, duplicate `AOS.init`, missing Portfolio `alt` text, two stale Flyway-comment typos, one stale misleading TODO comment) alongside whichever ticket already touches that file, per the epic's standing authorization to fix directly-related issues.

## Phased plan

Each ticket is sized to be an independently reviewable PR against `dev`, opened only once PR #21 and PR #23 are merged (Phase 0's gate). "Tests" below is in addition to the cross-cutting testing strategy at the end.

### Phase 0 — Foundation & audit

**24.0.1 — Merge gate + baseline.** No app code. Wait for PR #21 + PR #23 → `dev`; branch all epic work from integrated `dev`. Baseline: reuse PR #23's existing contrast report/20-combination screenshots rather than recapturing them; add a Lighthouse baseline run (documented method/environment) for later before/after comparison. Risk: none (no code change). Acceptance: baseline artifacts committed under `docs/baseline/`.

**24.0.2 — Quick-win cleanup.** Independent of the architecture work, safe to land any time after the gate: remove the redundant CDN React script tags; fix `Hero.tsx`'s duplicate `AOS.init`; remove `CustomSection`'s dead `sectionIndex` prop/logic; add `alt` text to Portfolio slides; delete the stale "TODO: restrict to ROLE_ADMIN" comment in `SettingsController` (already globally enforced); fix the stale "V7" comments in `V8`/`V9` migrations. Tests: a regression test per behavioral fix (AOS single-init, Portfolio alt text present); the two comment fixes need none. Risk: minimal, cosmetic/isolated.

### Phase 1 — Modern Design System 2.0

**24.1.1 — Typography & spacing tokens.** `clamp()`-based responsive type scale, spacing scale, heading hierarchy, layered on the existing semantic token CSS — no color/identity changes. Tests: visual snapshot at 320/390/768/1024/1440px.

**24.1.2 — Header variants.** Classic (today's, default)/Floating/Minimal, one new site-wide setting; floating gets a contrast-checked transluceny fallback; keyboard nav, mobile menu, sticky/scroll states, visible focus. Tests: keyboard operability, contrast at each variant × theme × mode.

**24.1.3 — Footer variants.** Minimal/Multi-column/Large-CTA, same settings-driven approach.

**24.1.4 — Component consistency pass.** Buttons, cards, forms, loading/empty/error states on the token layer; single AOS init point, `prefers-reduced-motion` respected (add if missing).

**24.1.5 — Image performance foundation.** A shared `ResponsiveImage` component (lazy below the fold, explicit dimensions/`aspect-ratio`, eager+priority for the LCP image), extending the lazy-loading pattern that already exists in the admin Media Library. Applied to About/Blog/BlogDetailPage first; Hero/Portfolio get it as part of their Phase 2 rebuild.

### Phase 2 — Section registry & typed schema

**24.2.1 — Schema + backend service layer.** Flyway migration for `pages`/`page_sections`; JPA entities/repositories; a versioned service layer mirroring `SettingsService.setAll`'s proven pattern; admin controller under `/api/admin/pages/**`. Pure backend, not wired to any UI yet — reviewable in isolation. Tests: CRUD, slug uniqueness/validation, optimistic-lock conflict → 409, rollback-on-conflict integration test (same shape as `SettingsControllerIntegrationTest`).

**24.2.2 — Data migration with compatibility shim.** One-time idempotent migration (version-marker guarded) converting today's implicit home page and blog posts into the new tables; `ContentContext`/`App.js` keep working unchanged behind a read-through shim until Phase 3 cuts over. Also rewrites every existing non-German `translations` row's key prefix onto the new section-id-rooted scheme (see Constraints), and recovers the orphaned `seo.*` Settings values (`seo.title`/`seo.description`/etc. — written by today's dead `/admin/seo` page but never read back) into the new home page's `seo_title`/`seo_description`/etc. columns, so admins who already filled those in don't silently lose that work. This is the single highest-risk ticket in the epic. Tests: an explicit before/after content diff (every existing field present, byte-identical where unchanged) — not just "it compiles" — plus the translation-key-rewrite diff above, the `seo.*` recovery, and a rollback test.

**24.2.3 — Section type registry.** Typed section-type/variant contract (shared frontend validation), default content per type+variant, a single renderer dispatch replacing today's ad hoc `sectionMap`/`customSectionMap` lookup.

**24.2.4 — Hero variants.** Centered (today's, default)/Split/Editorial/Bento. Highest priority per the epic.

**24.2.5 — Services variants.** Cards (today's)/Bento/List/Split. Each card's "learn more" link is `{ linkType: 'page' | 'external' | 'none', pageId?, url? }` — a `pageId` resolves to the target's *current* slug at render time, so renaming a page (24.3.1) never dangles a card that links to it; neither Services nor Portfolio has any link field today, so this is new, not a migration.

**24.2.6 — Portfolio variants.** Grid/Masonry/Featured-Project — accessible static default; today's autoplay slider kept as a selectable legacy variant so existing installs aren't forced to change. Same `linkType`/`pageId`/`url` link shape as Services, for Hybrid mode's project-detail pages.

**24.2.7 — Header/Footer registry integration.** Ties 24.1.2/24.1.3's variants into the typed model as site-wide config (not `page_sections` rows).

**24.2.8 — Remaining variant batch.** About (Text/Image, Editorial, Statistics), Blog (Cards/Magazine/Featured), **Testimonials** (new component: Grid/Featured Quote), **FAQ** (new component: Accordion/Split), Contact (Minimal/Split/Full-width). Also introduces a `BLOG_META` section type (author, excerpt, hero image, published date) on `BLOG_POST` pages — reuses the normal `page_sections` storage/versioning/translation path rather than adding blog-only columns to `pages`. Can split into per-component PRs if review prefers smaller diffs.

**24.2.9 — Optional blocks.** Gallery, Timeline/Process, CTA, Rich Text — after the above, lower priority.

### Phase 3 — Page management, website modes & SEO

**24.3.1 — Page management admin UI.** List/create/edit/status/slug validation on 24.2.1's API; replaces the dead `/admin/seo` page with real per-page SEO fields, and retires the dedicated `/admin/blog` screen (`BlogManager.tsx`) now that blog posts are real pages — same anti-pattern, same fix, one generic UI rather than two. Distinct from section-content editing (Phase 4).

**24.3.2 — Website modes & routing.** One-Pager/Multi-Page/Hybrid setting; routes generated from published pages (`/services/:slug` etc.); home-page anchor resolution from sub-pages (`/#section` fix); a proper client-side 404/catch-all (currently missing — today a bad path blanks rather than 404s). Switching modes is purely additive/routing-only — it changes which routes/anchors are generated, never deletes or hides existing `pages`/`page_sections` rows. Tests: sub-page → home-anchor navigation, all three modes, mode-switch preserves content, direct-URL refresh (already works server-side, add a regression test so it stays that way).

**24.3.3 — Real per-route SEO.** Title/description/canonical/OG per page from the new SEO fields; `BlogDetailPage` gets real per-post SEO; structured data (Article/Organization JSON-LD) where backing data exists.

**24.3.4 — Sitemap & robots.** Backend-generated `sitemap.xml` from published+indexable pages; `robots.txt` respecting each page's indexability.

**24.3.5 — Nav derivation.** Header/footer nav computed from published pages + visible sections; manually curated external links/order preserved (explicit, tested merge rule).

### Phase 4 — Visual Page Builder 2.0

**24.4.1 — Section library UI.** Visual previews per type+variant; add/remove/duplicate/move/toggle; non-drag-and-drop reorder controls for accessibility.

**24.4.2 — Content/media editor per type+variant.** Replaces the current 2-template-only editor; alt-text/orientation fields; responsive Desktop/Tablet/Mobile × Light/Dark preview.

**24.4.3 — Shared renderer/resolver.** One component tree for both admin preview and public runtime — the same parity fix Issue #20/#22 already made for theme colors, applied to layout/content.

**24.4.4 — Draft/publish wiring.** Real `status` drives whether a page is reachable at all (replacing the dead Settings-based draft mechanism) — editing a PUBLISHED page's sections is live on save, per the live-edit semantics above; dirty-state, cancel/discard (browser-only, pre-save), 409-conflict UI reusing the pattern already proven in PR #21's bulk-settings work.

**24.4.5 — Authorization & audit.** Confirm free ADMIN gating; audit-log entries per page/section change (check `audit_logs.entity_id VARCHAR(255)` sizing against real slugs/paths, widen if needed).

### Phase 5 — Integration, performance, accessibility, docs

**24.5.1 — Bundle splitting.** `React.lazy` for all `/admin/*` routes.

**24.5.2 — Full accessibility pass.** New variants × 5 themes × light/dark, extending (not replacing) the existing Playwright theme-regression suite.

**24.5.3 — Performance verification.** Lighthouse baseline-vs-after (LCP/INP/CLS), documented method/environment, no fabricated numbers.

**24.5.4 — Cross-combination E2E.** Risk-based coverage of the 3 website modes × key flows (publish, SEO tags present, nav correctness, anchors, mobile, keyboard, reduced motion) — not exhaustive combinatorics, per the epic's own instruction.

**24.5.5 — Final docs.** Migration notes, admin guide for the new page builder, final green CI, self-review.

## Testing strategy (cross-cutting)

- **Backend:** JPA entity tests; service-layer unit tests (Mockito) + integration tests (Testcontainers, `AbstractIntegrationTest` pattern) for pages/sections CRUD, migration idempotency, slug conflicts, optimistic-lock conflicts.
- **Frontend:** Jest + React Testing Library for the section registry, variant renderers, and the page-management UI — extending the existing 4-file suite's pattern.
- **E2E:** extend (not replace) `theme-regression.spec.ts`'s proven structure with new specs for the page builder and website modes.
- **CI:** reuse the existing 3-job structure (backend/frontend/e2e); a Lighthouse step in Phase 5 is optional, not promised.

## Risks

- **Data migration correctness** (24.2.2) is the single highest-risk point in the epic — mitigated by the compatibility shim and an explicit content-diff test, not a "it compiles" check.
- **E2E flakiness under CI resource pressure** is already known and mitigated (documented in PR #23); new specs should assume the same constraints (single worker, generous retries) rather than fight them per-test.
- **Scope size**: Phases 2–4 are most likely to surface new findings mid-flight — already covered by the epic's standing authorization to fix directly-related issues as found, with regression tests.

## Definition of done (epic-level, from Issue #24)

- [ ] Phase 0 complete: dependencies integrated, CI green, baseline captured.
- [ ] Exactly five themes in Branding and Live Preview — no additional presets.
- [ ] Existing sites/URLs/content/translations/media/branding settings all preserved.
- [ ] All new layout variants work in light and dark, are mobile-responsive and keyboard-accessible.
- [ ] All three website modes and the full page-builder publish chain work end-to-end.
- [ ] No preview/runtime drift, no data loss, clean conflict handling.
- [ ] Reproducible test/CI reports, visual evidence, and migration/admin documentation per sub-PR.
