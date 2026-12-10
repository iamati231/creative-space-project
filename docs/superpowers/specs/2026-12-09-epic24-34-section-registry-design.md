# 24.2.3 (#34) — Section registry and PageRenderer: design

Status: **architecture agreed in principle (2026-12-09)** · 34a implemented on its branch: the frontend half (schema, generator, drift
check, registry data) and the backend half (validation on every writer, migration findings and cutover blocker, contract tests); its PR
waits for #33, whose code the backend half sits on · 34b (props refactor, `SectionRenderer`, snapshots) is implemented on its branch and
waits for 34a · 34c (`PageRenderer`, the `MainSite` switch, the mirror route and its parity test) is implemented on its branch and waits for 34b ·
builds on #32 and on the section shapes #33 writes · feeds 24.2.4 (hero variants), 24.3.x (page editor), 24.3.1 (cutover).

Agreed on 2026-12-09 (binding for 34a to 34c):

- The TypeScript types are the **only** source of the section schema.
- The backend JSON Schema is **generated** from them, and CI fails on any drift between the two.
- The section envelope is **strict**; content validation is **compatible with the legacy content** (decisions 2 and 5).
- Unknown content fields are **never removed silently**: not on save, restore, import or rebuild, and not by the renderer (§4).
- The slicing stays: 34a, 34b, 34c, one PR each. 34a starts with its frontend half (it needs neither #32 nor #33); the backend half
  and the PR follow once #76 and #33 are merged.

The epic plan (`2026-12-04-epic24-github-tickets-plan.md`, 24.2.3) already fixes the direction: a TypeScript type is the
single source of truth, a generated JSON Schema is checked in, the backend validates against it on write, `SectionRenderer`
replaces the if/else block, `PageRenderer` has a `live` and a `preview` mode. This document does not reopen that. It fills the
gaps the plan leaves (tooling, the exact shapes, strictness, where `live` gets its page before the cutover, slicing) so that
the schema can be agreed **before** anything is built. Everything marked ⚑ is my call and stands unless corrected.

## 1. Decisions

| # | Decision (my call ⚑) | Alternative | Why |
|---|---|---|---|
| 1 | `frontend/src/sections/schema.ts` is the source. `ts-json-schema-generator` (dev dependency) writes `backend/.../resources/sections/section-schema.json`; the file is committed. A `schema:check` script in the Frontend CI job regenerates it in memory and fails on any difference to the committed one (the line ends of a Windows checkout do not count). The backend validates with `com.networknt:json-schema-validator` 3.x (Jackson 3, Java 17+, draft 2020-12). | JSON Schema as the source and `json-schema-to-typescript` for the types; or a hand-written Java validator. | The plan names the TS type as the source. A library validator avoids a second hand-written definition. Each Docker build context is its own app directory (`backend/creative-space-backend`, `frontend`), so neither image build can read the other's files: the schema has to be committed inside the backend module, generated from the frontend source. |
| 2 | Section envelope = exactly what #33 writes: `id`, `type`, `variant`, `visible`, `anchor`, `content`; no other keys (typos fail). | — | Nothing to migrate. |
| 3 | Type names are lower case: `hero, about, services, portfolio, blog, contact, custom, blog-post`. The plan and the issue say `CUSTOM`; the issue text gets corrected. | Upper case. | #33 already writes lower case into every mirror revision; a rename is a data migration for no gain. `blog-post` is new (the body of a post page) and must be registered. |
| 4 | Variants in v1: built-ins and `blog-post` have only `default`; `custom` has `text` and `cards` (the legacy `template`). 24.2.4 adds `split`, `editorial`, `bento` **next to** `default`, which stays the centered layout. | Rename `default` to `centered`. | `default` is already stored by #33; adding variants needs no data migration. |
| 5 | **Compatible v1.** The schema validates the envelope, the `type`/`variant` pair, and the kinds of the known content fields (string, array, object, number) including nested elements as the components read them. Content fields are optional and unknown extra fields are allowed and kept (§4). Required fields come with the variants that need them (24.2.4). The 1,000,000 character document limit stays the only size limit. | Strict from the start. | Legacy Settings are free-form JSON edited by hand; the components tolerate missing fields. Strict would reject content that renders fine today and could block a rebuild or an import. |
| 6 | **All writers validate:** create, saveDraft, restore, import and publish (a draft can predate the schema or have been written when it was looser, and publish is the step that puts it on the site: 400, nothing changes). The migration does not fail on a violation: `verify` validates every mirror revision, reports violations as `SCHEMA_VIOLATION` findings and lists them as cutover blockers; its own publish of the copy it made is the one exemption (`publishMigratedCopy`), and a `legacy_ref` on a page exempts nothing. | Migration fails hard; or no validation on import. | An editor gets the exact JSON pointer of the problem. A backup must not be refused later than it was written, so v1 has to accept everything the system itself wrote (contract test, §5). Legacy content with a wrong kind shows up before the cutover instead of aborting a rebuild. |
| 7 | Ids: `id` unique per page (the translation snapshot keys depend on it); `anchor` is a non-empty string up to 100 characters, no pattern and no uniqueness rule in v1. | Pattern plus uniqueness. | Custom section ids from the legacy Page Builder are free text and are copied into `anchor`. A rule would be a second source of rejections; the editor (24.3.x) can warn instead. |
| 8 | **Components become props-driven.** `Hero, About, Services, Portfolio, Contact` take `content` instead of calling `useContent()`. `Blog` gets its posts from its own data hook (it is a dynamic type: its posts are the published post pages, not content); `Contact` keeps the form behaviour. | Keep the context and override it with a provider. | The registry contract is `<SectionRenderer type variant content />`; a context cannot hold two sections of one type. |
| 9 | **Before the cutover `live` is fed from the Settings** by a frontend adapter (`settingsToPage`), because the site must keep reading the Settings until 24.3.1 (rule of #33). At the cutover only the data source changes to `GET /api/pages/{slug}`. A Playwright test additionally renders the home page from the mirror API and compares it with the Settings-fed page: that is the proof that the mirror is ready for the cutover. | `live` reads the mirror now. | Reading the mirror before the cutover turns every mirror deviation into a public bug and breaks the one-direction rule. |
| 10 | Feature flags stay `feature.*` Settings. The registry entry of a type may name a flag (`portfolio`, `blog`); `PageRenderer` live honours it exactly as `MainSite` does today. | Copy flags into the page. | Design of #33 (flags are not copied). |
| 11 | Three PRs, each after its predecessor merged: **34a** schema, generator, drift check, backend validation, registry data; **34b** `SectionRenderer`, props refactor, Jest snapshots; **34c** `PageRenderer` (`live`, `preview`), `MainSite` switch, Playwright. | One PR. | The three have different risk: 34a is data and security, 34b is a refactor with snapshots, 34c is visible behaviour with a pixel check. |

## 2. The schema, v1

[`frontend/src/sections/schema.ts`](../../../frontend/src/sections/schema.ts) **is** the schema; this document does not repeat it (a copy
would be a second source). Its types are derived from what the components read today and what #33 writes
(`LegacyContentMapper.FIELDS`, the `SettingsSeeder` values). What the implementation settles:

- `Section` is a discriminated union over `Envelope<Type, Variant, Content>`: one alternative per type (`custom` has the variants
  `text` and `cards`), `type` is a strict union without a `string` escape hatch. `schema.typecheck.ts` pins that at compile time
  (`yarn build` type-checks it): a plain string, an unknown type, a variant of another type and a typo in an envelope key do not compile.
- The envelope is closed (the generator's default). Every content type **and every nested element type** extends `Open`
  (`{ [extra: string]: unknown }`), so the generator emits no `additionalProperties: false` below `content`: an unknown field is
  allowed and kept (§4). `schema.test.ts` walks the generated schema and fails on a closed object at any depth, which covers all types
  at once instead of one fixture per type.
- `@x-translatable true` on a string (or a string array) becomes the keyword `x-translatable`; it marks text a visitor reads. It is a
  hint for the editor and DeepL, not a gate: the legacy translations apply to **every** string leaf (`collectStringLeaves`) and #33
  carries every leaf whose translation differs. Whether the two agree is the contract test of §5.2.
- `contact.form` lists the keys the component reads (all translatable) and stays open; the draft's `Record<string, string>` would have
  lost both the keys and the marks. `Social.label` (the accessible name of an icon link) and `Image.alt` are translatable too.
- The generated file has **no `$ref`s** (every type is inlined) and an `anyOf` of eight alternatives. ⚑ The alternatives exclude each
  other through the `type` constant, so `anyOf` and `oneOf` accept the same documents; but a plain validation of a wrong content kind inside
  a `hero` would answer with the errors of all eight alternatives. The backend therefore picks the alternative by `type` and `variant`
  itself and validates the section against that one (§4). An unknown `type` or `variant` is refused with the allowed values in the message.
- The 1,000,000 character document limit of #32 stays the only size limit. `anchor` is 1 to 100 characters, `id` at least 1; the
  uniqueness of `id` within a page cannot be expressed in a schema, so the backend checks it next to the validation (§4).

## 3. Registry (frontend)

```ts
export const sectionRegistry: { [T in SectionType]: SectionDefinition<T> } = { /* … */ };
// 34a: SectionDefinition<T> = { allowedVariants }   34b adds component, 34c adds feature? and dynamic?
```

The mapped type is exhaustive: a type added to the union without a registry entry, or an entry for a type that does not exist, does not
compile (`yarn build` type-checks). A variant that is not in the schema does not compile either. `registry.test.ts` checks the other
direction against the generated schema: no type and no variant of the schema may be missing, so the two cannot drift apart. ⚑ Each
field is added by the slice that reads it (`component` in 34b, `feature` and `dynamic` in 34c; `defaultVariant` would only repeat the
first of `allowedVariants`, `defaultContent` belongs to the editor of 24.3.x). `contentSchema` of the plan is the generated JSON Schema
node of the type; the editor of 24.3.x reads it from there.

**As built in 34b.** Every component takes `SectionProps<T>`: `content` (typed by the schema), `variant`, and two things only the
renderer knows, `anchor` and `loading`. ⚑ The rest is my call and stands unless corrected:

- `anchor` is the element id of the section (`id={anchor}`), and each built-in falls back to the id it always had (`hero`, `about`, ...),
  so the markup of the migrated site does not change: #33 writes the type name as the anchor of a built-in and the custom id as the
  anchor of a custom section. `blog-post` has no id: it is the body of a page, not a target of the navigation.
- `loading` replaces the `isLoading` the components read from the context. Only the three sections with a status line use it
  (`services`, `portfolio`; `blog` gets its loading state from its data hook together with its posts, `useBlogPosts`).
- `Contact` reads the upload flag (`feature.contact.upload.enabled`) from the Settings itself instead of from a prop of `MainSite`.
  Like `portfolio` and `blog`, it is a Settings flag (decision 10), but it hides a field, not a section, so it does not belong to the
  registry.
- `SectionRenderer` skips a section of a type this build does not know and logs it. A section that throws is `PageRenderer`'s job (§6).
- `MainSite` already renders through `SectionRenderer` (one call per block, same data, same wrappers) and `BlogDetailPage` renders
  its article through `type="blog-post"`; everything else of `MainSite` (order, flags, parity) moves in 34c.
- The proof that nothing changed is `sections.snapshot.test.tsx`: 18 snapshots (every type and variant, filled and empty) were written
  against the components before the refactor and are untouched by it; the refactor changed only the helper that hands a content to a
  component, and the context stays empty in that test, so a component that still read it would fail.
- The empty snapshots found one real defect before it could reach a page: `Contact` read `info.address` and `form.*` without a default.
  The legacy provider always filled both, but the schema makes them optional, so a page without them would have thrown. Both
  default to `{}` now (`a contact content without info and form renders instead of throwing`).

## 4. Backend validation

- **Validation only accepts or refuses.** It never strips, normalises or rewrites: the backend validates the `JsonNode` it received and stores that same
  node (no typed DTO in between, which would drop unknown fields without a word). What is stored is what was sent, apart from the normalisation of
  `jsonb` described in V11. The renderer ignores unknown fields and the editor of 24.3.x edits known fields in place, so a save keeps the rest.
- `SectionSchemaValidator` (package `pages`) loads `sections/section-schema.json` at startup and **fails the start** when it is missing or
  not a valid schema. It validates each section against the one alternative its `type` and `variant` select (§2) and refuses an unknown
  type or variant with the allowed values. It also refuses a duplicate `id` within a page (decision 7), which a schema cannot say.
  `PageService.validated(...)` calls it for `createPage`, `saveDraft` and the import (which validates each revision through it);
  `restore` checks the content of the revision it brings back. All throw the existing `PageValidationException` (HTTP 400). The message
  gives at most 10 violations as JSON pointers (`/2/content/items/0/delay: …`). The library's messages are fixed to German, the language
  of the service's own messages, instead of following the default locale of the JVM.
- The migration's own `createPage(draft, legacyRef)` skips the check. `run` and `verify` validate every stored mirror revision instead: the
  draft and, when it is another row (an editor saved since), the published one. A violation becomes one `SCHEMA_VIOLATION` finding per
  revision (the first three pointers) in both reports, and a cutover blocker that the gate of #33 lists like the others. An editor's
  fix counts once it is published, because the published revision is what the site serves.
- **Consequence for backups.** The import checks every revision of an export, the history included, so an export of a database whose mirror
  carried a violation (or whose history still holds the revision an editor has since replaced) is refused with 422. That is the price of
  "no weakened validator": the emergency paths (the `pg_dump` extract of the page tables, a corrected document, a rebuild before the
  cutover) are in the runbook, section 4, and there is deliberately no switch that turns the import's check off. `verify` checks the
  current revisions only, so it can be clean while an export is not importable.
- The 34a PR has to change the fixtures of #32 and #33 tests that save placeholder sections (`{"type":"x"}`): they must use valid sections.

## 5. Contract with #33

1. **Mapper output validates.** Every page of a complete site passes the schema (`everyPageOfACompleteSite_passesTheSectionSchema`), the
   mapper's drafts pass the service's own validation (`everyMappedDraft_passesTheServicesOwnValidation`), and the Settings the application
   seeds survive the page import of the round-trip tests. This is what proves that v1 accepts what the system itself writes. Fixtures
   with a value of the wrong kind are carried as they are on purpose and do violate the schema: the migration tests pin that they are
   reported and block the cutover, not rejected.
2. **Translatable fields agree.** `x-translatable` is a hint, not a gate (§2): the legacy site applies a translation row to every string
   leaf, so the mapper carries every leaf, display text or not (`href`, `src`, `icon`), and "every routed string is marked" would fail by
   design. The test makes the check that can break silently: a complete legacy site (every marked text exists in it) gets an English row
   for each of its texts, and every text the schema marks must come out of the mapper as an entry of a snapshot. A mark on a path the
   legacy content has no text for, or one the mapper cannot route, fails it with the type and the path
   (`everyTextTheSchemaMarksAsTranslatable_isOneThatALegacyTranslationReaches`).
3. The blog section carries no posts (they are the post pages); the schema has no `posts` field on `blog`.

## 6. PageRenderer

```tsx
<PageRenderer page={{ slug, title, type, sections }} mode="live" | "preview" />
```

- Moves the logic of `MainSite` into one place: `visible` filter, feature flags (decision 10), the alternating background
  (`data-section-parity`, hero excluded) and the wrapper elements, **unchanged** so that the pixel check can pass.
- A section whose type is unknown or whose render throws is skipped behind an error boundary and logged: a bad revision never
  takes the page down.
- `preview` writes nothing global. The renderer itself touches no storage; the writers are the providers (`ThemeContext`: `localStorage` and
  `document.documentElement`; `SettingsContext`: `document.title`; `i18n`: `localStorage`; `AuthContext`: `localStorage`). `preview` renders
  without them. A Jest test spies on `localStorage`, `sessionStorage`, `document.cookie`, `document.title` and the attributes and style of
  `document.documentElement` during render and effects.
- **Known pitfall:** the sections carry `data-aos` attributes and `aos.css` hides them until `AOS.init()` ran, which only the live site does. The
  preview root therefore gets a scoped rule that shows `[data-aos]` elements, and `PageRenderer` never calls `AOS.init()`.
- `BlogDetailPage` keeps reading the Settings before the cutover but renders its body through `SectionRenderer type="blog-post"`.

**As built in 34c.** `PageRenderer({ page, mode, loading })` is `MainSite` without its data. ⚑ The rest is my call and stands unless corrected:

- The page it draws is a `PageModel` (`slug`, `title`, `type`, `sections`): what the pages API serves (`PublicPageView`) reduced to what is
  drawn. `settingsToPage` builds the same model from the Settings, `usePage` from the API, so the renderer cannot tell the two sources apart.
  `settingsToPage` follows the rules #33's mapper writes into the mirror (a block is a section, a built-in id wins over a custom section of the
  same id, the `template` of a custom section is its variant, an empty block order means the default order, a block without a section is dropped).
- The alternating background is what it was: the hero is bare and does not count, every other visible section is wrapped in
  `div[data-section-parity]` and counts, **a section whose feature flag is off included** (it renders nothing but keeps its place, as `MainSite`
  always did; a snapshot of the unchanged `MainSite` shows it). A section of an unknown type is skipped, logged, and takes no place.
- A feature flag is the `feature` of a registry entry (`portfolio`, `blog`). `live` honours it; `preview` shows the section whatever the flags of
  the site say, because the editor works on a section the site may currently hide.
- A section that throws is skipped and logged by `SectionBoundary`, and tried again when its content changes (the editor's next edit).
- `preview` writes nothing global. `PageRenderer.preview.test.tsx` watches the storage, the cookie, the title and the attributes of the root
  element while a page with every section type renders and its timers run, and it has a control: the same watch records a component that
  writes all of them. AOS is handled as §6 says: the scoped rule `.page-preview [data-aos]` (with a test) and no `AOS.init()` in the renderer.
- `MainSite` is `settingsToPage` plus `PageRenderer live`. Its seven snapshots (block orders, flags, loading) were written against the unchanged
  `MainSite` and are byte-identical after the switch.
- The mirror entry is `/?mirror=<slug>` (`MirrorEntry`, `MirrorPage`, `usePage`): it draws a published page of the pages API **at the address of
  the site**, so that header and footer are the ones `/` has (the header looks at the path; at `/_pages/home`, the first address tried, it was drawn
  differently, which a pixel run showed). It is temporary, not linked, and **off by default**: `HomeRoute`, which `App` mounts at `/`, is `MainSite`
  itself unless the build sets `REACT_APP_ENABLE_MIRROR_ROUTE=true`, which only `docker-compose.ci.yml` does (the `frontend/Dockerfile` default is
  `false`). The entry is required inside that build-time condition, so a build that sets the variable to `false`, like every Docker build without
  the CI file, has neither the entry nor the code of the mirror page in its bundle (checked); a build that leaves it unset (`yarn start`, the
  Frontend CI job) has the code but nothing reaches it. A draft and a page that does not exist are both "missing" (the API does not tell them
  apart). The cutover (24.3.1) replaces the entry by making the pages the source of `/`.
- **Element parity** (`pages-migration.spec.ts`) draws `/` and `/?mirror=home` and compares them element by element (tags, attributes, values and
  text; the attribute order and the classes AOS and the slider's timer set are not part of it). Controls: every section is there, with its text;
  a negative control: a Settings change the mirror has not seen makes the two differ.
- **Pixel parity** (`home-page-pixels.spec.ts`) is the acceptance criterion of §7: a delta of at most 1 % of the pixels, on the desktop and the
  mobile project. What varies by itself is held still (`e2e/support/stablePage.ts`): requests to other origins are refused (CDN fonts and icons)
  or answered with a grey stand-in (photos); a fake clock starts at a fixed time and is paused two minutes after the load, with the slider put on
  its first slide; AOS is in its final state and no transition runs; lazy images are loaded and decoded; the theme is light; and the page is
  photographed at **one device pixel per CSS pixel**. The last one was found, not chosen: the phone's page is 8229 CSS px tall, which at the phone's
  2.625 device pixels per CSS pixel is more than the 16384 px Chromium seems to rasterise in one piece, and two photographs of the very same page
  then differed in up to 1.2 % of the pixels (text anti-aliasing) in about half of ten rounds; at one device pixel per CSS pixel they never did, in
  ten rounds (the limit as the cause is likely, not proven; the font-rendering flags tried did not help). Controls: two photographs of one page
  differ in at most 0.01 %, and a negative control: another hero title in the page the API serves shows in the pixels.
  Three comparisons: the two sources against each other (any platform; measured: identical, 0 %, in the Linux container in ten of ten rounds, and
  0.0003 % desktop and 0 % mobile on Windows), and `/` and `/?mirror=home` each against **one Linux baseline of the site as it was before 34 (dev
  `a85cb460`)**, `home-<project>-linux.png`. The existing Linux baselines were run against that same unchanged build first (86 of them, untouched),
  as the control that the environment renders as CI does. There are no Windows baselines for it.
- **Translations.** German is the only language of the temporary mirror entry in Phase 2 (accepted). **Binding precondition of the cutover:** complete
  translation parity for every supported language. The pages already carry the translated texts (`translations` of `PublicPageView`); the renderer
  does not apply them yet. The guard is in `pages-migration.spec.ts`: a table of the languages the site supports (a language that is added fails
  its test until it has a line), a test that the pages carry a translated text and the site shows it, and the comparison itself, marked
  `test.fail()` while the language is `open`: when the renderer closes the gap the test passes, Playwright fails the run ("expected to fail"), and
  whoever closed it makes the comparison real and the language `proven`. Before the cutover every language needs the element parity above **and**
  the pixel parity. The backend holds the cutover on the same ground: since #33 (33c) the cutover gate always refuses with
  `TRANSLATION_PARITY_NOT_READY` (409), and only the cutover ticket (24.3.1) lifts it, in the same change that proves the parity. The
  `test.fail()` guards document the gap; they are not evidence of parity.
- `usePage`: the one mutant that survives its mutation test (`'page' in state` instead of `state.status === 'ready'`) is equivalent, since only
  the `ready` state has a `page`; no test can tell them apart and none was added for it.

## 7. Acceptance criteria and their tests

| Criterion | Test |
|---|---|
| Every existing type is in the registry | Jest: registry keys equal the union (type-level and runtime) |
| Unknown `type` or `variant` on write → 400 | Backend: create, saveDraft, restore, import each reject an unknown type, an unknown variant and a wrong content kind |
| `SectionRenderer` renders all variants without regressions | Jest snapshots per type and variant, taken against the **current** components before the refactor |
| `type` is a strict union | `schema.typecheck.ts`: `@ts-expect-error` lines that `yarn build` (tsc) fails on when they stop being errors |
| `live` renders identically to the site | Playwright `home-page-pixels.spec.ts`: pixel delta ≤ 1 % against one Linux baseline of the unchanged site, from the Settings adapter and from the mirror API; element parity in `pages-migration.spec.ts`; per supported language before the cutover (see 34c) |
| `preview` leaks no state | Jest spy test (§6) |
| One common definition | CI: `schema:check` regenerates and diffs; Jest: registry variants equal the schema; backend: the schema file is the one that is validated against |
| Unknown fields are never removed | Backend: create, saveDraft, restore and import keep an unknown field at section level and in nested objects (the stored revision still has it); the validator test passes a document with unknown fields |

## 8. Out of scope

Hero variants (24.2.4), the editor UI (24.3.x), the cutover wiring (24.3.1), redirects (24.3.2), header and footer as registry entries
(planned later in the epic).

## 9. Risks

- `ts-json-schema-generator` does not support every TypeScript feature; the types stay plain interfaces and unions, and an unsupported
  construct fails the CI drift check loudly instead of producing a wrong schema.
- The generator version is pinned (`yarn.lock`), otherwise the drift check would fail on every upgrade; an upgrade regenerates the file in the same PR.
- Create-react-app's Jest does not type-check; the exhaustiveness and union guarantees come from `yarn build`, which CI runs.
- The pixel check compares against baselines that exist for the current site; if the refactor changes a pixel on purpose, the baseline
  change needs its own proof, as with the earlier baselines.
- The home page baselines exist for Linux only. If CI renders them differently from the container they were made in (fonts), the first CI run says
  so, and the baselines are taken from CI's own output, as for the earlier ones; the 1 % limit is never widened.
