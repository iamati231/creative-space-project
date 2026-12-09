# 24.2.3 (#34) — Section registry and PageRenderer: design

Status: **architecture agreed in principle (2026-12-09), nothing is implemented** · builds on #32 (PR #76) and on the section
shapes #33 writes · feeds 24.2.4 (hero variants), 24.3.x (page editor), 24.3.1 (cutover).

Agreed on 2026-12-09 (binding for 34a to 34c):

- The TypeScript types are the **only** source of the section schema.
- The backend JSON Schema is **generated** from them, and CI fails on any drift between the two.
- The section envelope is **strict**; content validation is **compatible with the legacy content** (decisions 2 and 5).
- Unknown content fields are **never removed silently**: not on save, restore, import or rebuild, and not by the renderer (§4).
- The slicing stays: 34a, 34b, 34c, one PR each. Implementation starts with 34a once #33 is complete.

The epic plan (`2026-12-04-epic24-github-tickets-plan.md`, 24.2.3) already fixes the direction: a TypeScript type is the
single source of truth, a generated JSON Schema is checked in, the backend validates against it on write, `SectionRenderer`
replaces the if/else block, `PageRenderer` has a `live` and a `preview` mode. This document does not reopen that. It fills the
gaps the plan leaves (tooling, the exact shapes, strictness, where `live` gets its page before the cutover, slicing) so that
the schema can be agreed **before** anything is built. Everything marked ⚑ is my call and stands unless corrected.

## 1. Decisions

| # | Decision (my call ⚑) | Alternative | Why |
|---|---|---|---|
| 1 | `frontend/src/sections/schema.ts` is the source. `ts-json-schema-generator` (dev dependency) writes `backend/.../resources/sections/section-schema.json`; the file is committed. A `schema:check` script in the Frontend CI job regenerates it into a temporary file and fails on any difference to the committed one. The backend validates with `com.networknt:json-schema-validator` 3.x (Jackson 3, Java 17+, draft 2020-12). | JSON Schema as the source and `json-schema-to-typescript` for the types; or a hand-written Java validator. | The plan names the TS type as the source. A library validator avoids a second hand-written definition. Each Docker build context is its own app directory (`backend/creative-space-backend`, `frontend`), so neither image build can read the other's files: the schema has to be committed inside the backend module, generated from the frontend source. |
| 2 | Section envelope = exactly what #33 writes: `id`, `type`, `variant`, `visible`, `anchor`, `content`; no other keys (typos fail). | — | Nothing to migrate. |
| 3 | Type names are lower case: `hero, about, services, portfolio, blog, contact, custom, blog-post`. The plan and the issue say `CUSTOM`; the issue text gets corrected. | Upper case. | #33 already writes lower case into every mirror revision; a rename is a data migration for no gain. `blog-post` is new (the body of a post page) and must be registered. |
| 4 | Variants in v1: built-ins and `blog-post` have only `default`; `custom` has `text` and `cards` (the legacy `template`). 24.2.4 adds `split`, `editorial`, `bento` **next to** `default`, which stays the centered layout. | Rename `default` to `centered`. | `default` is already stored by #33; adding variants needs no data migration. |
| 5 | **Compatible v1.** The schema validates the envelope, the `type`/`variant` pair, and the kinds of the known content fields (string, array, object, number) including nested elements as the components read them. Content fields are optional and unknown extra fields are allowed and kept (§4). Required fields come with the variants that need them (24.2.4). The 1,000,000 character document limit stays the only size limit. | Strict from the start. | Legacy Settings are free-form JSON edited by hand; the components tolerate missing fields. Strict would reject content that renders fine today and could block a rebuild or an import. |
| 6 | **All writers validate:** create, saveDraft, restore and import. Publish does not (it moves a pointer). The migration does not fail on a violation: `verify` validates every mirror revision, reports violations as `SCHEMA_VIOLATION` findings and lists them as cutover blockers. | Migration fails hard; or no validation on import. | An editor gets the exact JSON pointer of the problem. A backup must not be refused later than it was written, so v1 has to accept everything the system itself wrote (contract test, §5). Legacy content with a wrong kind shows up before the cutover instead of aborting a rebuild. |
| 7 | Ids: `id` unique per page (the translation snapshot keys depend on it); `anchor` is a non-empty string up to 100 characters, no pattern and no uniqueness rule in v1. | Pattern plus uniqueness. | Custom section ids from the legacy Page Builder are free text and are copied into `anchor`. A rule would be a second source of rejections; the editor (24.3.x) can warn instead. |
| 8 | **Components become props-driven.** `Hero, About, Services, Portfolio, Contact` take `content` instead of calling `useContent()`. `Blog` gets its posts from its own data hook (it is a dynamic type: its posts are the published post pages, not content); `Contact` keeps the form behaviour. | Keep the context and override it with a provider. | The registry contract is `<SectionRenderer type variant content />`; a context cannot hold two sections of one type. |
| 9 | **Before the cutover `live` is fed from the Settings** by a frontend adapter (`settingsToPage`), because the site must keep reading the Settings until 24.3.1 (rule of #33). At the cutover only the data source changes to `GET /api/pages/{slug}`. A Playwright test additionally renders the home page from the mirror API and compares it with the Settings-fed page: that is the proof that the mirror is ready for the cutover. | `live` reads the mirror now. | Reading the mirror before the cutover turns every mirror deviation into a public bug and breaks the one-direction rule. |
| 10 | Feature flags stay `feature.*` Settings. The registry entry of a type may name a flag (`portfolio`, `blog`); `PageRenderer` live honours it exactly as `MainSite` does today. | Copy flags into the page. | Design of #33 (flags are not copied). |
| 11 | Three PRs, each after its predecessor merged: **34a** schema, generator, drift check, backend validation, registry data; **34b** `SectionRenderer`, props refactor, Jest snapshots; **34c** `PageRenderer` (`live`, `preview`), `MainSite` switch, Playwright. | One PR. | The three have different risk: 34a is data and security, 34b is a refactor with snapshots, 34c is visible behaviour with a pixel check. |

## 2. The schema, v1 (draft of `schema.ts`)

The types are derived from what the components read today and what #33 writes (`LegacyContentMapper.FIELDS`, the
`SettingsSeeder` values). `@translatable` becomes the schema keyword `x-translatable`; it marks the strings that
go through `translations_snapshot` (the editor and DeepL need to know them).

```ts
export type SectionType =
  'hero' | 'about' | 'services' | 'portfolio' | 'blog' | 'contact' | 'custom' | 'blog-post';

/** Every object type in `content` (nested ones too) is open: unknown fields are allowed and kept. The envelope below is the only closed type. */
interface Open { [extra: string]: unknown }

interface Link extends Open { /** @translatable */ label?: string; href?: string }

interface HeroContent extends Open {
  /** @translatable */ title?: string;
  /** @translatable */ subtitle?: string;
  buttons?: { primary?: Link; secondary?: Link };
}
interface AboutContent extends Open {   // the other content types extend Open in the same way; nested element types are written out in 34a
  /** @translatable */ sectionTitle?: string; /** @translatable */ heading?: string; /** @translatable */ badge?: string;
  /** @translatable */ paragraphs?: string[];
  stats?: { value?: string; /** @translatable */ label?: string }[];
  button?: Link; image?: { src?: string; /** @translatable */ alt?: string };
}
interface ServicesContent {
  /** @translatable */ sectionTitle?: string;
  items?: { icon?: string; /** @translatable */ title?: string; /** @translatable */ text?: string; delay?: number }[];
}
interface PortfolioContent {
  /** @translatable */ sectionTitle?: string;
  slides?: { bg?: string; /** @translatable */ title?: string; /** @translatable */ subtitle?: string; /** @translatable */ tag?: string }[];
}
interface BlogContent { /** @translatable */ sectionTitle?: string; /** @translatable */ readMoreLabel?: string }
interface ContactContent {
  /** @translatable */ sectionTitle?: string; /** @translatable */ heading?: string; /** @translatable */ subtext?: string;
  info?: { address?: string; phone?: string; email?: string };
  socials?: { icon?: string; href?: string }[];
  form?: Record<string, string>;                      // labels and messages of the form, all translatable
}
interface CustomContent {                              // the legacy custom section minus id and template
  /** @translatable */ title?: string; /** @translatable */ heading?: string; /** @translatable */ text?: string;
  cards?: { /** @translatable */ title?: string; /** @translatable */ text?: string; image?: string }[];
  button?: Link;
}
interface BlogPostContent {                            // a post minus its "published" flag
  /** @translatable */ title?: string; /** @translatable */ excerpt?: string; /** @translatable */ content?: string;
  image?: string; date?: string; author?: string;
}

interface Envelope<T extends SectionType, V extends string, C> {
  id: string; type: T; variant: V; visible: boolean; anchor: string; content: C;
}
export type Section =
  | Envelope<'hero', 'default', HeroContent>
  | Envelope<'about', 'default', AboutContent>
  | Envelope<'services', 'default', ServicesContent>
  | Envelope<'portfolio', 'default', PortfolioContent>
  | Envelope<'blog', 'default', BlogContent>
  | Envelope<'contact', 'default', ContactContent>
  | Envelope<'custom', 'text' | 'cards', CustomContent>
  | Envelope<'blog-post', 'default', BlogPostContent>;
```

`Section` is a discriminated union, so `type` is a strict union with no `string` escape hatch (acceptance criterion).
The generated schema is a `oneOf` over `type`/`variant`; an unknown pair is rejected with the allowed values in the message. The generator's
default is a closed object, so the open content types get their `additionalProperties` from the index signature of `Open`; how exactly it is emitted is
checked in 34a with a test that a document with an unknown field passes.

## 3. Registry (frontend)

```ts
export const sectionRegistry: { [T in SectionType]: SectionDefinition<T> } = { /* … */ };
// SectionDefinition<T> = { allowedVariants, defaultVariant, defaultContent(variant), component, feature?, dynamic? }
```

The mapped type is exhaustive: a type added to the union without a registry entry does not compile (`yarn build` type-checks).
`allowedVariants` is checked against the generated schema by a Jest test, so the two cannot drift apart. `contentSchema` of the plan
is the generated JSON Schema node of the type; the editor of 24.3.x reads it from there.

## 4. Backend validation

- **Validation only accepts or refuses.** It never strips, normalises or rewrites: the backend validates the `JsonNode` it received and stores that same
  node (no typed DTO in between, which would drop unknown fields without a word). What is stored is what was sent, apart from the normalisation of
  `jsonb` described in V11. The renderer ignores unknown fields and the editor of 24.3.x edits known fields in place, so a save keeps the rest.
- `SectionSchemaValidator` (package `pages`) loads `sections/section-schema.json` at startup and **fails the start** when it is missing or
  not a valid schema. `PageService.validated(...)` calls it for every writer in decision 6 and throws the existing
  `PageValidationException` (HTTP 400). The message gives at most 10 violations as JSON pointers
  (`/2/content/items/0/delay: must be a number`).
- `LegacyPagesMigration.verify()` validates every mirror revision the same way. A violation becomes a `SCHEMA_VIOLATION` finding and a
  cutover blocker (listed by the gate of #33 like the others).
- The 34a PR has to change the fixtures of #32 and #33 tests that save placeholder sections (`{"type":"x"}`): they must use valid sections.

## 5. Contract with #33

1. **Mapper output validates.** A test runs the mapper over the seeded Settings and over every edge-case fixture of
   `LegacyContentMapperTest` and validates all sections. This is what proves that v1 accepts what the system itself writes.
2. **Translatable fields agree.** A test checks that every string the mapper routes into `translations_snapshot` lies on a path the schema
   marks `x-translatable`, and that no other string is routed.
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

## 7. Acceptance criteria and their tests

| Criterion | Test |
|---|---|
| Every existing type is in the registry | Jest: registry keys equal the union (type-level and runtime) |
| Unknown `type` or `variant` on write → 400 | Backend: create, saveDraft, restore, import each reject an unknown type, an unknown variant and a wrong content kind |
| `SectionRenderer` renders all variants without regressions | Jest snapshots per type and variant, taken against the **current** components before the refactor |
| `type` is a strict union | `tsc` (a type test that `string` is not assignable) |
| `live` renders identically to the site | Playwright: pixel delta ≤ 1 % against the current site, from the Settings adapter and from the mirror API |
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
