# 24.4.4 (#50) — Blog-Cutover-Entwicklung: Scope & Design

Status: **scope only, nothing built yet.** This document covers the decoupled dev-track #50 itself calls out ("BlogManager-Umbau
... kann entwickelt und getestet werden, bevor der Produktions-Cutover stattfindet"). It does not cover, and nothing in it
authorizes, the actual production cutover (flipping `system.pages.cutover`, write-locking `content.*`, removing the legacy
BlogManager or its settings keys) — that stays a separate, later decision gated by §2.

## 0. Found while verifying this doc: a live data-loss bug, unrelated to #50

The builder check for this document traced `PageEditor.tsx`'s save path and found it already ships broken, independent of
anything below. Confirmed directly in code (not just the check's claim):

- `PageEditor.tsx`'s `draft()` (the body of every Save-Draft call) sends `content: page?.draft ? undefined : null,
  translationsSnapshot: null` — it never sends the page's actual current content.
- `PageService.validated()` → `content(raw, checkContent)` (`PageService.java:511-523`) maps **both** an explicit `null` and
  an absent field the same way: an empty array. There is no "leave unchanged" branch anywhere in `writeDraft`/`apply`.
- Net effect: **editing any existing page's metadata (slug/title/SEO/nav) via the new admin Page editor and clicking Save
  Draft silently empties that page's `content` (its sections) and `translationsSnapshot`.** This already affects every
  migrated `STANDARD` page today, not just a future `BLOG_POST` — it predates and has nothing to do with this ticket.

**Done**: tracked as #109, fixed in PR [#110](https://github.com/iamati231/creative-space-project/pull/110) (frontend now
sends the current revision's content/translationsSnapshot back unchanged instead of null), with a regression test confirmed
red-then-green against the bug. Not bundled into #50 — unrelated ticket, pulled out for severity.

## 1. Already there — no work needed

Checked directly against the current code (not inferred from the issue text):

- `PageType.BLOG_POST` / `BLOG_INDEX` already exist (`pages/PageType.java`); `PageAdminController.create` already accepts them.
- The `blog-post` section content type (`title, excerpt, content, image, date, author`) is already in the generated schema
  (`sections/schema.ts`) and already renders (`SectionRenderer` → `BlogPost.tsx`), reused today by the legacy `BlogDetailPage.tsx`.
- Draft isolation already works for both systems (`PageService.getPublicPage` 404s a non-active-slug; `PublicDraftIsolationTest`).
  Nothing to build for the "Entwurfs-Isolation nach Cutover" acceptance criteria.
- Media references are both bare URL strings end to end (legacy and new); the migration already copies them unchanged.
- Every `Page`, regardless of type, already has a stored, stable `activeSlug` with #42's rename→301 handling (`PageUrls`,
  `SitePageController`) — this is a page-level field, not section content. The issue's "no slug field" observation is true of
  legacy `BlogManager` (computed client-side via `slugify(title)`, the thing #50 replaces) and of the `blog-post` *section
  content* shape, not of the `Page` a BLOG_POST uses. ⚑ Likely means there's nothing to build here beyond exposing the existing
  slug editor for `BLOG_POST` pages the same way it already works for `STANDARD` — confirm this once #3a is in progress rather
  than assume it; if PageEditor's slug UI turns out to special-case `STANDARD`, that's a small fix, not a schema change.

## 2. What blocks a real cutover (not this document's scope either way)

| Blocker | Current state |
|---|---|
| `CutoverGate.TRANSLATION_PARITY_READY` | hardcoded `false` in code; no setting, no `force` param lifts it |
| #47 (section library / drag-drop editor) | open — **but see §3d: not actually a dependency of this dev-track** |
| #41 (admin pages UI + its own cutover requirements) | open; #41's own text: "#41 und #50 sind beide von #47 unabhängig in ihrem Entwicklungsschritt" |
| Tested rollback (`docs/runbook/pages-cutover.md` staging checklist) | all unchecked, "Status: offen" |

Nothing below changes this table. The work here is additive and reversible (new capability behind the existing parallel-systems
pattern, same as #41 already established) — it does not touch `content.*` settings, the legacy BlogManager, or any gate.

## 3. Decisions (my call ⚑ — confirm or correct)

| # | Decision ⚑ | Alternative | Why |
|---|---|---|---|
| a | **Tags: add `tags?: string[]` to `BlogPostContent`** in `sections/schema.ts` (optional, like every other content field per the #34 compatible-schema rule). Regenerate the backend JSON Schema the same way every other field addition does. | A separate tags/taxonomy entity. | Tags don't exist anywhere today (not in legacy Settings, not in the current section schema) — this is genuinely new, not a migration. A full taxonomy entity is more than a Size-M ticket needs; a string array matches how every other list-shaped field in this schema already works. |
| b | **DeepL-for-Pages: build it generic**, `POST /api/admin/pages/{id}/translate` (or similar) operating on any `PageRevision.content`/`translationsSnapshot`, not a blog-only mechanism. **Revised after verification — see "nothing renders it" below**: build this only once a rendering consumer exists, or accept it ships invisible. | Blog-only translate endpoint; or drop from this batch of PRs entirely. | `Page`/`PageRevision` is already a generic content model shared by `STANDARD`/`BLOG_INDEX`/`BLOG_POST` — the eventual full cutover (#41) will need this for every page type anyway. But: grepped `frontend/src` for `translationsSnapshot` — the **only** hit is `PageEditor.tsx` sending `null` (§0). Nothing reads or renders it anywhere; the live multi-language site runs entirely on the separate flat Translation/Settings system. Building this produces a working endpoint nobody can see work except via raw API calls — confirm that's acceptable before treating it as "the largest slice" in §5. |
| c | **Routes (`/services/:slug`, `/projects/:slug`) and extending #43's SEO-stamping to `/blog/:slug`: separate, smaller PR, not bundled into this one.** They're a pre-existing gap that predates and outlives this ticket (today neither route exists for *any* content, legacy included; `/blog/:slug` is unconditionally SPA-served by nginx and never reaches `SitePageController`, so blog posts get zero server-side SEO tags even after #43). **Consequence, verified**: `SitePageController` has exactly one route (`/{slug}`), with no type branching, and `activeSlug` is globally unique across every `PageType` (confirmed via the `pages_active_slug_idx` conflict message). So until this PR lands, a published `BLOG_POST` sits at the bare site root, reachable only by its exact URL and listed nowhere — §5's PR2 acceptance test needs to say that plainly instead of implying a normal publish. | Bundle into the same PR as blog-post creation. | Decoupling lets each PR stay reviewable and independently revertible; the routing/SEO gap isn't blog-specific (it'd block any future `BLOG_INDEX`/`services`/`projects` content equally) so it reads clearer as its own slice — at the cost of an interim state (§5) where a published post is orphaned until this PR ships. |
| d | **PageEditor's missing `BLOG_POST` dropdown option does *not* need to wait for #47.** #47 is a drag-and-drop section-library/reorder UI for editing *within* a page's body — orthogonal to "can an editor start a page of type `BLOG_POST` with its metadata fields at all". #41's own issue text confirms both #41 and #50 are independent of #47 "in ihrem Entwicklungsschritt". **Correction after verification**: this is *not* "wire fields into the existing generic editor form" as first written — no such form exists. `PageEditor.tsx` edits only page-level metadata (slug/title/type/home/nav/SEO); `PageBuilder.tsx` is the unrelated *legacy* Settings-based block editor. There is no UI anywhere in the new Page system for editing a page's `content` (its sections). PR2 is therefore: the first section-content editing UI the new CMS has ever had, scoped to the six `blog-post` fields (title/excerpt/body/image/date/author) plus tags (§3a) — and it must fix §0's content-wipe bug as a precondition, or it will ship pages whose content is destroyed on the next metadata edit. | Wait for #47 before touching PageEditor; or build the full #47 drag-and-drop editor first and get blog-post editing for free. | #47 is labeled XL and unstarted; blocking on it would stall this ticket's decoupled dev-track for no code reason. But building a one-off, blog-post-shaped content form is itself real, not-yet-sized work — size this PR as "new editor surface", not "add fields to a dropdown". |

## 4. Non-goals (this phase)

- No `system.pages.cutover` flip, no write-lock on `content.*`, no legacy `BlogManager` removal, no settings-key removal.
- No rollback rehearsal (that's the existing, separate, unchecked staging checklist in `pages-cutover.md` — still a human/staging
  step, not something this dev-track produces).
- No change to `TRANSLATION_PARITY_READY` or any other `CutoverGate` constant.

## 5. Proposed slicing (after §3 and §6 are confirmed)

0. **Hotfix: stop Save Draft from wiping content** (§0) — independent of everything below, smallest possible diff, no
   relation to #50. Worth doing first regardless of what else gets picked, since every PR after it edits pages through the
   same broken save path.
1. **Tags schema** (§3a) — schema + generator + Jest.
2. **PageEditor: BLOG_POST authoring** — new content-editing UI for the six `blog-post` fields + tags (§3d, corrected
   sizing), the `BLOG_POST` dropdown option, the slug editor for this type (§1, confirm not a special case), built on top
   of #0's fix. Playwright: create → draft → publish a `BLOG_POST` page end to end — **acceptance note**: per §3c, the
   published post is reachable only by its direct URL and appears in no listing until PR3 ships; the test should assert
   exactly that interim state, not imply normal discoverability.
3. **Routes + SEO-stamping** (§3c) — `/services/:slug`, `/projects/:slug`, extend #43's stamping to two-segment slugs,
   and give `BLOG_POST` somewhere real to be linked from. Moved ahead of translate (was #4) since it's what makes PR2's
   output actually reachable, where translate is additive either way.
4. **DeepL-for-Pages** (§3b) — only once the question in §6 is answered; as a storage-only feature it has no demo and no
   way to confirm end-to-end correctness beyond raw API calls.

Each PR stays behind the same "new system runs in parallel, legacy untouched" pattern #41 already established. Dependencies:
2 needs 0 and 1; 4 needs nothing but is only worth building per §6's answer.

## 6. Decided (2026-12-23)

1. **The §0 bug**: fix immediately, its own PR — done, see §0.
2. **DeepL-for-Pages (§3b / slicing #4)**: hold. Not built until a rendering consumer exists; may end up scoped outside #50.
3. **PR2's acceptance test**: keep PR2 and PR3 (routes) separate — a published `BLOG_POST` sitting orphaned at its bare
   slug between the two PRs is accepted.
4. Next to start: #0 (done, PR #110). §5.1 (tags schema) or §5.2 (BLOG_POST authoring UI) are open for the next session.
