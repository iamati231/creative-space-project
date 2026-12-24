# 24.4.1 (#47) — Section library + content editor UI: design

Status: **draft, awaiting approval (2026-12-24)** · depends on #34 (registry, `PageRenderer`/`SectionRenderer`, closed) and #41
(Draft/Publish workflow; its PR is merged but the issue is still open) · retires the BLOG_POST-specific "Inhalt" card `PageEditor.tsx`
got in #50/PR2, folding `blog-post` into the generic mechanism this issue builds · feeds #48 (shared preview parity), #49 (website
compositions).

**Scope boundary (added after a builder check, §0).** This editor works on `Page`/`PageRevision` rows. The home page (`/`) is not one:
`App.js` routes it to `HomeRoute` → `MainSite`, which still reads the legacy `CONTENT` Settings through `settingsToPage()` — confirmed
current, not an assumption (`MirrorPage.tsx`'s own comment: *"Until the cutover (24.3.1) `/` keeps reading the Settings... The cutover
replaces it"*, and the mirror route that would prove otherwise is compiled in for CI only, never production). Making the home page
`Page`-backed is the remaining, uncompleted part of #41 (open despite its PR), not this issue's job. §1.6 and §7 make the boundary explicit.

## 0. What a builder check found

A fresh subagent read this document (without this section) and the referenced code to find what it would still have to guess. Two
things changed the document; nothing else survived as a real gap:

- **The home-page question above.** The original draft wrote every example against "the page the editor has open" without checking
  whether that could be the home page. It cannot, today, and §1.6/§3/§7 are corrected accordingly: `PageBuilder.tsx`/`ContentEditor.tsx`
  (the legacy Settings-backed editor the home page uses) is untouched by #47 — not relabelled, not deprecated — until whatever finishes
  #41's cutover.
- **A miscount.** §1.6/§2/§6 said "13 non-structural types" throughout, but §2's own list and `schema.ts` both have 14 (16 total minus
  `header`/`footer`). Corrected below: PR1's inline-editing primitives cover all 14; the Library Panel (§1.6, §5) covers 13 of those —
  it additionally excludes `blog-post`, since a blog-post section is the shape of a whole page of its own (`schema.ts`'s own words),
  not a section composed into an arbitrary STANDARD page. An existing BLOG_POST page's one section is still inline-editable (PR2); it
  is just never a library tile to add onto some other page.

Two approaches were agreed with the user before this document (German chat, 2026-12-24): **full WYSIWYG** inline editing (option A
of three sketched: A full WYSIWYG, B contextual panel per section, C hybrid) over a side-panel form, and **real visual thumbnails**
for the Library Panel over schematic icons. Both are binding; §1.1 proposes *how* the thumbnails are produced without a new asset
pipeline, flagged for a second look since it is not literally a captured screenshot.

## 1. Decisions

| # | Decision (my call ⚑) | Alternative | Why |
|---|---|---|---|
| 1.1 | **Library-panel thumbnails are live, scaled-down renders** of the actual section component (`<SectionRenderer type variant content={defaultContentOf(type, variant)} />` inside a fixed-size frame, `transform: scale(...)`), not captured images. | A Playwright-driven screenshot-generation script, static PNGs committed per type×variant (~40 combinations), regenerated on demand. | A live render is the real component: it can never go stale when a section's CSS or default content changes, and it reuses `SectionRenderer`/the registry that already exists — zero new pipeline, no asset storage, no CI regeneration step. A captured-PNG pipeline is ongoing maintenance for ~40 images with no behaviour a live render doesn't already give. Flagged because the user asked for "real screenshots" specifically; if a literal capture is still wanted after this reasoning, swap to a `scripts/capture-thumbnails.ts` Playwright script writing into `public/admin/thumbnails/` — contained to §5's PR5 either way. |
| 1.2 | **Inline editing is a shared primitive, not per-component rewrites.** `<Editable path="title">{content.title}</Editable>` (text) and `<EditableList path="items">{(item, i) => ...}</EditableList>` (arrays), reading an `EditModeContext`. Outside the context (every current caller: `mode="live"`, and `mode="preview"` without the new `editable` prop) both render their children verbatim — **zero behaviour change** for the public site and for `MirrorPage`/the pixel-parity tests. Inside it, `Editable` renders a `contentEditable` span/div that calls `onChange(path, text)`; `EditableList` wraps each item with remove/move-up/move-down controls and appends an "+ Add" control. | Editing happens in a side form built from the JSON Schema (generic, schema-driven form generator). | The issue is explicit: inline, no separate form panel. A schema-driven generic form is also a wrapper-based primitive, but it renders *beside* the section, not *in* it — it does not satisfy "kein separates Formular-Panel" as directly. The shared-primitive approach keeps the per-component diff mechanical (swap a raw interpolation for `<Editable>`), so 13 components (header/footer excluded, §1.6) each get a small, reviewable change instead of one big new subsystem. |
| 1.3 | **Persistence stays exactly the existing manual-save model**: edits (field text, array add/remove/reorder, section reorder, variant switch, add/remove/duplicate section) mutate one local `sections: Section[]` state array in `PageEditor`; nothing calls the API until "Entwurf speichern", same as `title`/`seo`/the current `blogPost` fields today. | Autosave per keystroke/edit (debounced PATCH). | Consistency: every other field in `PageEditor` already works this way, and "alle Änderungen landen zunächst im Draft" in the issue is satisfied by the existing Save-Draft button, not a new autosave channel. Autosave would also fight the existing 409-conflict/`ConflictDialog` flow, which assumes one `expectedVersion` per explicit save. |
| 1.4 | **This issue retires `PageEditor`'s BLOG_POST special case.** Once every section type is generically inline-editable, a BLOG_POST page's content (one `blog-post` section) is just a one-section page: `BlogPostFields`, `DEFAULT_BLOG_POST`, `extractBlogPost`, `buildBlogPostContent` and the "Inhalt" card (added in #50/PR2, this session) are dead code and get deleted in PR2 below. | Keep the blog-post card alongside the new generic editor. | Two editing mechanisms for the same kind of data is the duplication #47 exists to replace; grep confirms nothing else calls those four symbols. |
| 1.5 | **Section-level reorder uses `@dnd-kit/core` + `@dnd-kit/sortable`** (new dependency; none of any drag-and-drop library is installed today). A drag handle button per section; `KeyboardSensor` + `sortableKeyboardCoordinates` gives Arrow-Up/Down reordering out of the box, and dnd-kit's `announcements` option is used to announce the new position to a screen reader on every keyboard move. | `react-beautiful-dnd` (unmaintained since 2022); hand-rolled pointer+keyboard handling. | dnd-kit is maintained, accessible by default, and the keyboard story is a first-class feature, not a bolt-on — matching the issue's explicit keyboard-alternative acceptance criterion and this epic's existing accessibility bar (#92/#95-97 lang-mark work, #94 VoiceOver ticket). An unannounced keyboard reorder would be the same class of gap those tickets exist to fix, so the announcement is in scope here, not deferred. |
| 1.6 | **`header`/`footer`/`blog-post` are excluded from the Library Panel's addable types (13 of the 14 non-structural types).** `header`/`footer` stay in `sectionRegistry` (for #38's branding-settings UI) but a page's own section list is filtered to drop them: you cannot add, remove or reorder a page's header/footer, because there isn't one — they render outside the page body from branding settings. `blog-post` is excluded too: it is the shape of a whole BLOG_POST page (`schema.ts`: "a blog post as the page of its own"), not a section composed into an arbitrary page; its one existing instance (on a BLOG_POST page) still goes through the same `Editable`/`EditableList` primitives as any other section (PR1/PR2), it is just never offered as a library tile. | Show header/footer disabled; let `blog-post` be addable like any other type. | Nothing to toggle for header/footer: a control that can never apply to a page is a different problem (confusion), not a smaller version of this one. A library tile that creates a second, orphaned blog-post-shaped section on a STANDARD page has no reader (`BlogPost.tsx` is only ever rendered as a BLOG_POST page's content) and no acceptance criterion asks for it. |
| 1.6b | **This editor never applies to the home page.** `/` is `HomeRoute` → `MainSite`, which reads the legacy `CONTENT` Settings via `settingsToPage()`, not a `Page` row — confirmed in the current code, not assumed (`MirrorPage.tsx`'s own comment, and the mirror route that would prove otherwise is compiled in for CI/E2E only, `REACT_APP_ENABLE_MIRROR_ROUTE`, never production). `PageBuilder.tsx`/`ContentEditor.tsx`, the home page's existing Settings-backed editor, is untouched: no relabelling, no "legacy" notice, nothing — that is whatever ticket finishes cutting `/` over to Pages (the remaining, unfinished part of #41, which is open despite its PR being merged), not this one. | Also migrate the home page / relabel `PageBuilder`. | #47's own issue text and its two named dependencies (#34, #41) only concern `Page`/`PageRevision` data; the home-page cutover is larger, separately gated work (`CutoverGate`, translation parity, per #34's design doc) that nothing here asks for. |
| 1.7 | **Translations are untouched, explicitly out of scope.** An edit changes the base-language `content` object only; `translationsSnapshot` is carried through unchanged, exactly as `PageEditor.tsx`'s existing comment already states for every field it doesn't have UI for. No warning, no invalidation. | Flag a translatable field as "needs re-translation" after an edit. | `PageEditor` has no translation UI at all yet (unrelated, later work); inventing a partial warning mechanism here is scope the issue does not ask for. |
| 1.8 | **New section ids are `crypto.randomUUID()`.** No uuid/nanoid dependency exists in the frontend; the native API is available in every evergreen browser, which an authenticated admin tool can assume. | A short counter-based id. | Matches `id` unique-per-page requirement (schema doc §2) without a collision check. |
| 1.9 | **Five PRs**, each buildable and independently reviewable (§5): primitives → generic inline editing (retires the blog-post card) → section reorder → variant switch/remove/duplicate → library panel/add section. | Fewer, larger PRs. | XL-sized issue; this mirrors the slicing #34 and #50 already used in this repo. Each PR before the last is usable on its own (e.g. PR2 alone already lets an editor fix a typo in an existing Hero without the library panel existing yet). |

## 2. Editing primitives (PR1)

```tsx
// sections/EditModeContext.tsx
interface EditModeContextValue {
  onChange(path: string, value: unknown): void; // path: e.g. "items.2.title"
}
const EditModeContext = createContext<EditModeContextValue | null>(null);

// sections/Editable.tsx
function Editable({ path, children, multiline }: { path: string; children: string; multiline?: boolean }) {
  const ctx = useContext(EditModeContext);
  if (!ctx) return <>{children}</>;
  return (
    <span
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={!!multiline}
      onBlur={(e) => ctx.onChange(path, e.currentTarget.textContent ?? '')}
    >
      {children}
    </span>
  );
}
```

- `SectionProps<T>` gains nothing; `Editable`/`EditableList` read `EditModeContext` directly, so a component that wants editing wraps
  its own interpolations — no new prop threading through `SectionRenderer`/`PageRenderer`.
- `PageRenderer` gains an `editable?: boolean` prop (default `false`, only meaningful with `mode="preview"`); when true it wraps
  `rendered` in an `EditModeContext.Provider` whose `onChange` calls up to a prop `onSectionsChange` from `PageEditor`. `mode="live"`
  never sets it — a code path, not a flag, carries the guarantee that the public site cannot render `contentEditable`.
- Each of the 14 non-structural components (`Hero`, `About`, `Services`, `Portfolio`, `Blog`, `Contact`, `CustomSection`, `BlogPost`,
  `Gallery`, `RichText`, `Cta`, `Timeline`, `Testimonials`, `Faq`) swaps its string/string-array interpolations for `<Editable>` and
  its array maps (`items`, `slides`, `stats`, `cards`, `images`, `socials`) for `<EditableList>`. `Blog` (dynamic, reads posts from
  its own hook) only wraps its two static strings (`sectionTitle`, `readMoreLabel`); the posts themselves are edited on their own
  BLOG_POST pages, not here.
- Jest: one test per component, edit mode on vs off, asserting (a) without the context nothing changes from today's snapshot, (b) with
  it, blurring an edited field calls `onChange` with the right path and text. Plus a `PageRenderer.preview.test.tsx`-style leak check
  with `editable` on: still nothing touches storage/cookies/`document`.

## 3. Generic section list in `PageEditor` (PR2)

- Replaces the "Inhalt" card with a new "Inhalt" section that renders `page.sections` through
  `<PageRenderer mode="preview" editable page={{ slug, title, type: pageType, sections }} onSectionsChange={...} />`, inside the
  existing `pe-card` visual language.
- `sections` becomes its own piece of `PageEditor` state (`useState<Section[]>`), populated in `populateForm` from
  `src.content as Section[]` (replacing `extractBlogPost`), and `draft()` sends `content: sections` unconditionally (replacing the
  `pageType === 'BLOG_POST' ? buildBlogPostContent(...) : ...` branch) — §1.4's deletions land here.
- Playwright (extends the existing `pages-history.spec.ts`/`blog-post-authoring.spec.ts` API-level convention *for setup*, but this
  criterion is explicitly about the admin UI, so it drives the real editor): load an existing **non-home** STANDARD page (created via
  the API, exactly as `blog-post-authoring.spec.ts` does) with a Hero section, edit its title inline, save draft, publish, assert the
  public page shows the new title. Never the home page — see §1.6b.

## 4. Reorder, variant switch, remove, duplicate (PR3 + PR4)

- **Reorder (PR3):** each section in the list gets a drag handle (`aria-roledescription="sortable"`, dnd-kit convention); pointer drag
  and Arrow-Up/Down both update `sections` order in local state only (no request per move). `useAnnouncements` (dnd-kit) announces
  "Section an Position N von M" on every keyboard move. Playwright: keyboard-reorder two sections, draft, publish, assert order on
  the public page (the issue's own Playwright AC); a Jest test asserts the announcement text on a simulated keyboard move.
- **Variant switch (PR4):** a `<select>` per section sourced from `sectionRegistry[type].allowedVariants`; changing it updates that
  section's `variant` in local state, which re-renders it immediately in the same preview — no round trip, since the preview is
  already local-state-driven.
- **Remove (PR4):** a per-section "entfernen" button, `window.confirm` (matching `discardDraft`'s existing confirm convention),
  filters the section out of local state.
- **Duplicate (PR4):** a per-section "duplizieren" button, deep-clones the section with a fresh `id` (§1.8) and `anchor` suffixed
  with a counter on collision, inserted directly after the original.

## 5. Library panel + add section (PR5)

- `sectionRegistry`'s `SectionDefinition<T>` gains `defaultContent: (variant: VariantOf<T>) => ContentOf<T>` (anticipated but left
  undone by #34's own design doc, §3: "`defaultContent` belongs to the editor of 24.3.x"). One function per type, returning sane
  placeholder content (e.g. Hero's default: a title, a subtitle, no image).
- The panel lists the 13 addable types (§1.6) with their variants; each tile is the live-rendered miniature of §1.1, built
  from `defaultContent(variant)`. Choosing a type+variant inserts a new section (fresh `crypto.randomUUID()` id, §1.8) at the clicked
  insertion point (a "+" affordance between any two existing sections, and at the end of the list) into local state.
- Playwright: open the library, add a Testimonials section, draft, publish, assert the public page has it — the issue's own listed
  "vollständiger Add-Edit-Publish-Workflow" criterion.

## 6. Acceptance criteria and their tests

| Criterion (from #47) | Where it lands | Test |
|---|---|---|
| Alle Sektionstypen in Library mit korrekten Thumbnails | PR5 | Jest: panel lists exactly the 13 addable registry keys (§1.6); each tile renders without throwing for every one of its variants |
| Drag-and-drop Neuanordnung; Keyboard-Alternative | PR3 | Playwright keyboard-reorder → publish → order check; Jest announcement text |
| Section hinzufügen → Draft, nicht published | PR5 | Playwright: add, confirm `GET /api/pages/{slug}` 404 before publish (same convention as `blog-post-authoring.spec.ts`) |
| Varianten-Switcher ändert Darstellung sofort | PR4 | Jest: switching the select re-renders the section with the new variant's markup, no network call |
| Playwright: Add-Edit-Publish-Workflow | PR5 | §5's test |

## 7. Out of scope

The home page / `PageBuilder.tsx`/`ContentEditor.tsx` (§1.6b — not `Page`-backed yet; that is #41's remaining work), translations
(§1.7), header/footer per-page editing (§1.6, belongs to #38's branding UI), `blog-post` as an addable library tile (§1.6), shared
preview parity between admin and public beyond what `PageRenderer(mode="preview")` already guarantees (#48), page
*compositions*/templates (#49), undo/redo beyond the existing "Entwurf verwerfen" whole-draft discard.

## 8. Risks

- `contentEditable` has known cross-browser quirks (cursor jumps on controlled re-render, paste bringing in formatting). Mitigation:
  `Editable` is *uncontrolled* during editing (reads `textContent` only on blur, never re-renders its own children while focused) and
  strips formatting on paste (`onPaste` → `e.preventDefault()` + `insertText` of plain text).
  <!-- shortcut: no mid-edit validation (e.g. required-field feedback while typing); the schema still rejects an invalid save on "Entwurf speichern" exactly as it does today, and PageEditor already surfaces that as `error`. Upgrade once a field needs inline validation. -->
- Adding `@dnd-kit/core`/`@dnd-kit/sortable` is a new runtime dependency; both are widely used, maintained, and small (no further
  transitive UI deps).
- 14 components each get touched in PR1 (§2); mechanical but broad. Jest coverage per component (§2) is the safety net, run in full
  before the PR, not sampled.
