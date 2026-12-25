# 24.4.1 (#47) — Section library + content editor UI: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the admin UI from #47: a generic, inline (WYSIWYG) content editor for every section of a `Page`, with keyboard-accessible drag reorder, a variant switcher, remove/duplicate, and a Library Panel (live-rendered thumbnails) to add new sections — replacing `PageEditor`'s BLOG_POST-only "Inhalt" card.

**Architecture:** Two shared, context-driven primitives (`Editable`, `EditableList`) that render their children verbatim when no edit context is present, so the public site and `mode="live"` never change. `PageRenderer` grows an `editable` prop that, only in `mode="preview"`, wraps each rendered section in its own `EditModeContext.Provider` and a chrome row (drag handle, variant select, remove, duplicate); each of the 14 non-structural section components swaps its text/array interpolations for the two primitives. `PageEditor` holds `sections` as local state (existing manual-save model, unchanged) and feeds it to `PageRenderer`.

**Tech Stack:** React 18.3.1 + TypeScript (CRA), Jest + `@testing-library/react` (`yarn test`), Playwright (`frontend/e2e`, `yarn e2e`). New dependency (PR3 only): `@dnd-kit/core` + `@dnd-kit/sortable`.

**Spec:** [docs/superpowers/specs/2026-12-24-epic24-47-section-library-editor-design.md](../specs/2026-12-24-epic24-47-section-library-editor-design.md) — read it alongside this plan; task notes below cite its sections (§1.1 etc.) instead of repeating them.

## Amendments (pre-flight scan, 2026-12-24)

Checked against the code; where these differ from the spec, the reason is the code.

- The array primitive is a hook (`useEditableList`), not a wrapper component: items that are `<a>`/`<button>` and split layouts (`[first, ...rest]`) cannot be cloned or sliced safely.
- Spec §1.4 assumed inline editing covers every blog field. It does not (`excerpt`, `image`, `tags`), so PageEditor keeps those three inputs and seeds the `blog-post` section on a new BLOG_POST page.
- Images, URLs and icons get no editor in #47 (the spec asks for none). Follow-up.

## Global Constraints

- Edit-mode-only behaviour is gated by `useEditing()` (Task 2): with no `EditModeContext`, every component renders what it renders today.
- No new runtime dependency except `@dnd-kit/core` + `@dnd-kit/sortable`, added in PR3 only (spec §1.5).
- New section/array-item ids: `crypto.randomUUID()`, never a counter (spec §1.8).
- Persistence stays the existing manual "Entwurf speichern" model — nothing calls the API on a per-field edit, reorder, add or remove; only `saveDraft()` does (spec §1.3).
- `mode="live"` must never be able to set `editable` — it is a literal code path (the live site's own callers never pass the prop), not a flag anyone can flip (spec §2).
- The 54 existing cases in `sections.snapshot.test.tsx` must render byte-identical snapshots after every PR1 task — this is the regression gate for "zero behaviour change outside edit mode."
- `header`, `footer`, `blog-post` are excluded from the Library Panel's addable types (13 of 14) but `blog-post` is still inline-editable on an existing BLOG_POST page (spec §1.6).
- The home page (`/`) and `PageBuilder.tsx`/`ContentEditor.tsx` are never touched by any task (spec §1.6b).
- Translations (`translationsSnapshot`) are carried through unchanged by every task — no task adds translation-invalidation logic (spec §1.7).
- UI copy introduced by this plan is German, matching `PageEditor`'s existing strings (e.g. `discardDraft`'s `"Entwurf wirklich verwerfen?"`). Use exactly: "Entfernen" (remove), "Duplizieren" (duplicate), "Hinzufügen" (add), "Nach oben verschieben" / "Nach unten verschieben" (move, as `aria-label`s), "Section wirklich entfernen?" (remove confirm, `window.confirm`, matching `discardDraft`'s phrasing).
- New CSS classes follow the existing `pe-*` convention in `PageEditor.css` (e.g. `pe-section-item`, `pe-section-controls`), not a new `section-edit__*` namespace.

## Review Focus

- **Editable text nested inside an interactive ancestor.** `Faq`'s question sits inside a `<button>` that toggles the accordion; `Contact`'s `dropzoneText`/`dropzoneDragging` sit inside a `<div>` whose `onClick` opens the native file picker. Clicking into the text to edit it must not also fire the ancestor's handler. Owned by Task 2 (`Editable` stops click propagation) and exercised by Tasks 15 (Faq) and 10 (Contact).
- **An existing section of an excluded type still renders and is inline-editable.** §1.6 excludes `header`/`footer`/`blog-post` from the *Library Panel*, not from rendering: an existing BLOG_POST page's one `blog-post` section must still load, display and accept inline edits exactly like any other section. Exercised by Task 12 (BlogPost) and Task 20 (PageEditor loads a BLOG_POST page's section through the generic mechanism).
- **Conflict resolution discards in-flight local edits correctly.** `resolveConflict(true)` replaces `page` wholesale and calls `populateForm`, which must re-derive `sections` from the server's revision — an admin's unsaved inline edits are abandoned the same way an unsaved `title` edit already is today. Exercised by Task 20.
- **Duplicating a section twice does not collide.** The anchor-collision counter (spec §4) must consider every existing anchor, not just the original section's, or a second duplicate produces the same anchor as the first. Exercised by Task 28.
- **Removing the only remaining section leaves a valid, empty page.** `sections` becoming `[]` must not crash `PageRenderer` (it already renders nothing for an empty `page.sections`) or the Library Panel's insertion-point logic (there must still be exactly one "+" affordance with zero sections). Exercised by Task 27 and Task 31.

---

## PR1 — Editing primitives (spec §2)

### Task 1: `setAtPath` utility

**Files:**
- Create: `frontend/src/sections/sectionPath.ts`
- Test: `frontend/src/sections/sectionPath.test.ts`

**Interfaces:**
- Produces: `setAtPath<T extends object>(obj: T, path: string, value: unknown): T` — every later task's `onChange`/`onSectionsChange` wiring calls this. `path` is dot-separated; a numeric segment indexes into an array (e.g. `"items.2.title"` → `obj.items[2].title = value`). Returns a new object; nodes not on the path are reused by reference (shallow-immutable deep-set, same convention as `sections` state itself).

- [ ] **Step 1: Write the failing tests** — three cases: `setAtPath({title: 'a'}, 'title', 'b')` → `{title: 'b'}`; `setAtPath({items: [{title: 'a'}, {title: 'b'}]}, 'items.1.title', 'c')` → index 1's title changes, index 0 unchanged by reference (`result.items[0] === original.items[0]`); `setAtPath({a: {b: {c: 1}}}, 'a.b.c', 2)` → deep nested set, `result !== original` at every level on the path. Two more for missing intermediates (optional schema fields): `setAtPath({}, 'button.label', 'x')` → `{button: {label: 'x'}}`; `setAtPath({}, 'paragraphs.0', 'x')` → `{paragraphs: ['x']}` (a numeric next segment creates an array).
- [ ] **Step 2: Run tests to verify they fail** — `yarn test sectionPath --watchAll=false`. Expected: FAIL, `setAtPath is not a function`.
- [ ] **Step 3: Implement `setAtPath` in `sectionPath.ts`.** Split `path` on `.`; recurse, cloning arrays with slice/spread and objects with spread, assigning at the final segment.
- [ ] **Step 4: Run tests to verify they pass** — same command. Expected: PASS, all 3 cases plus the reference-reuse assertion.
- [ ] **Step 5: Commit.**

```bash
git add frontend/src/sections/sectionPath.ts frontend/src/sections/sectionPath.test.ts
git commit -m "feat(47): add setAtPath, the shared deep-set used by inline section editing"
```

### Task 2: `EditModeContext` + `Editable`

**Files:**
- Create: `frontend/src/sections/EditModeContext.tsx`
- Create: `frontend/src/sections/Editable.tsx`
- Test: `frontend/src/sections/Editable.test.tsx`

**Interfaces:**
- Produces: `EditModeContextValue { onChange(path: string, value: unknown): void }`, `EditModeContext = createContext<EditModeContextValue | null>(null)` and `useEditing(): boolean` (true when a context is present), exported from `EditModeContext.tsx`. `Editable({ path, children, multiline, placeholder }: { path: string; children?: string; multiline?: boolean; placeholder?: string })`, exported from `Editable.tsx`. `children` is optional because most schema fields are. `placeholder` is a short German field name (default `'Text'`), used as `aria-label` and `data-placeholder`. Tasks 5–18 import both.
- Consumes: nothing new.

- [ ] **Step 1: Write the failing tests** (`Editable.test.tsx`, provider `value={{ onChange }}` unless noted):
  - "renders children verbatim with no context": `textContent` is exactly `"Hallo"`, no `[contenteditable]` element.
  - "calls onChange on blur with the edited text": `textContent = 'Servus'`, blur → `('title', 'Servus')`.
  - "does not call onChange when the text is unchanged", including an `Editable` without children that is blurred untouched.
  - "a click is swallowed": inside `<a href="#x" onClick={outer}>`, `fireEvent.click` returns `false` (preventDefault) and `outer` is not called.
  - "keydown does not reach ancestors": a parent `onKeyDown` spy is not called for `ArrowDown` or `' '`.
  - "Enter in a single-line field is prevented and blurs; in a multiline field it is left to the browser".
  - "a multiline field keeps line breaks": define `innerText` on the element (jsdom has none) as `'a\nb\n'`, blur → `(path, 'a\nb')`.
  - "paste inserts plain text": `document.execCommand = jest.fn()`, paste `text/plain` = `"a\nb"` → `preventDefault`, then `('insertText', false, 'a b')` single-line, `'a\nb'` multiline.
  - "an empty field is still there": no children → the textbox exists, `aria-label` and `data-placeholder` equal `placeholder`.
- [ ] **Step 2: Run tests to verify they fail** — `yarn test Editable --watchAll=false`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** No context → `return <>{children}</>` (no wrapper: this keeps `sections.snapshot.test.tsx` byte-identical). Otherwise `<span contentEditable suppressContentEditableWarning role="textbox" aria-multiline={!!multiline} aria-label={placeholder} data-editable data-placeholder={placeholder}>` with:
  - `onClick`: `preventDefault()` and `stopPropagation()` (labels sit inside `<a>`, `<button>` and `<label>`);
  - `onKeyDown`: `stopPropagation()`; Enter in a single-line field also `preventDefault()` and `blur()`;
  - `onBlur`: text = `multiline ? (innerText ?? textContent).replace(/\n$/, '') : textContent`; call `onChange` only if it differs from `children ?? ''`;
  - `onPaste`: `preventDefault()`, `document.execCommand('insertText', false, plain)`, newlines collapsed to a space when single-line.
- [ ] **Step 4: Run tests to verify they pass** — same command. Expected: PASS.
- [ ] **Step 5: Commit.**

```bash
git add frontend/src/sections/EditModeContext.tsx frontend/src/sections/Editable.tsx frontend/src/sections/Editable.test.tsx
git commit -m "feat(47): add EditModeContext and the Editable inline-text primitive"
```

### Task 3: `useEditableList`

**Files:**
- Create: `frontend/src/sections/useEditableList.tsx`
- Test: `frontend/src/sections/useEditableList.test.tsx`

**Interfaces:**
- Consumes: `EditModeContext` (Task 2).
- Produces (named export): `useEditableList<T>(path: string, items: readonly T[], newItem?: () => T): { controls: (index: number) => React.ReactNode; add: React.ReactNode }`. Without context `controls()` returns `null` and `add` is `null`. With context `controls(i)` is `<span className="pe-item-controls">` with three `type="button"` buttons (`aria-label` "Nach oben verschieben", "Nach unten verschieben", "Entfernen"), and `add` is a "+ Hinzufügen" button (`aria-label="Hinzufügen"`), or `null` when `newItem` is omitted. `index` is always the index in the full `items` array. The component places both itself; nothing is cloned or wrapped.

- [ ] **Step 1: Write the failing tests** (a harness that calls the hook and renders `<ul>` of `<li>{item}{list.controls(i)}</li>`, then `{list.add}`):
  - "no context: exactly the items, no buttons".
  - "Entfernen calls onChange('items', <items without that index>)".
  - "move buttons swap neighbours and are disabled at the ends".
  - "Hinzufügen appends newItem()"; "no newItem, no add button"; "zero items still show Hinzufügen".
  - "a control click is swallowed": inside an `<a href="#x">` with an `onClick` spy, `fireEvent.click` returns `false` and the spy is not called.
- [ ] **Step 2: Run tests to verify they fail.**
- [ ] **Step 3: Implement** with `useContext(EditModeContext)`; every button's `onClick` does `preventDefault()`, `stopPropagation()`, then `onChange(path, nextArray)` (plain filter/swap, no dnd-kit).
- [ ] **Step 4: Run tests to verify they pass.**
- [ ] **Step 5: Commit.**

```bash
git add frontend/src/sections/useEditableList.tsx frontend/src/sections/useEditableList.test.tsx
git commit -m "feat(47): add useEditableList, the shared inline array-editing primitive"
```

### Task 4: `PageRenderer` gains `editable` + `onSectionsChange`

**Files:**
- Modify: `frontend/src/sections/PageRenderer.tsx`
- Test: `frontend/src/sections/PageRenderer.editable.test.tsx` (new file, alongside the existing `PageRenderer.preview.test.tsx`/`.heroArrow.test.tsx`/`.urlSafety.test.tsx`)

**Interfaces:**
- Consumes: `EditModeContext` (Task 2).
- Produces: `PageRendererProps` gains `editable?: boolean` (default `false`) and `onSectionsChange?: (sectionId: string, path: string, value: unknown) => void`. Task 20 (`PageEditor`) is the only caller that sets both.

- [ ] **Step 1: Write the failing tests.** No section component is wired yet, so mock `./SectionRenderer` with a probe that renders an `<Editable path="title">`, a link `<a href="/elsewhere">` and a `<form onSubmit={spy}>`; otherwise the assertions pass vacuously:
  - "editable preview: a link click is defaultPrevented, and a form submit is prevented without reaching the section's onSubmit" (a link would leave the editor and lose edits; the Contact form would send a real message).
  - "mode=live ignores editable": render with `mode="live"` and `editable` (even if accidentally passed true) → no element has `contenteditable="true"` anywhere (grep `container.querySelectorAll('[contenteditable]')` is empty) — pins spec §2's "a code path, not a flag" guarantee.
  - "mode=preview, editable=false (today's MirrorPage/default): unchanged" — same assertion, `editable` omitted.
  - "mode=preview, editable=true: each section gets its own EditModeContext scoped to its own id": two sections (`hero` id `"s1"`, `about` id `"s2"`); `onSectionsChange` is a jest.fn(); trigger an edit in section `"s1"` (e.g. blur its title's contentEditable span) → `onSectionsChange` called with `("s1", "title", <text>)`, never `"s2"`.
  - "a leak check with editable on: still touches nothing global" — reuse the existing `PageRenderer.preview.test.tsx` convention (check it first for the exact assertions it makes about storage/cookies/`document`, and add the same checks with `editable` now on).
- [ ] **Step 2: Run tests to verify they fail.**
- [ ] **Step 3: Implement.** In the `rendered` map, when `mode === 'preview' && editable`, wrap `element` in `<EditModeContext.Provider value={{ onChange: (path, value) => onSectionsChange!(section.id, path, value) }}>`. In that case only, the `.page-preview` wrapper also gets `onClickCapture` (`preventDefault()` when the target is inside an `<a>`) and `onSubmitCapture` (`preventDefault()` and `stopPropagation()`). Nothing else in the function changes.
- [ ] **Step 4: Run tests to verify they pass**, AND run the full existing suite to confirm no regression: `yarn test sections --watchAll=false` (covers `sections.snapshot.test.tsx`'s 54 cases plus every `PageRenderer.*.test.tsx`). Expected: all PASS, 0 snapshot diffs.
- [ ] **Step 5: Commit.**

```bash
git add frontend/src/sections/PageRenderer.tsx frontend/src/sections/PageRenderer.editable.test.tsx
git commit -m "feat(47): PageRenderer scopes an EditModeContext per section in editable preview mode"
```

### Task 5: `Hero` inline editing (pattern task — later component tasks reference this one)

**Files:**
- Modify: `frontend/src/components/Hero.tsx`
- Test: `frontend/src/components/Hero.editable.test.tsx`

**Interfaces:**
- Consumes: `Editable`, `useEditing` (Task 2). No arrays in `HeroContent`.

**Component rules (Tasks 5–18):**
1. Wrap each listed field in `<Editable path="…" placeholder="<German field name>">`, changing no class, attribute or element.
2. Empty fields stay reachable: with `const editing = useEditing();` a guard `{x && <el>…}` becomes `{(x || editing) && <el>…}`. An element gated on a URL or image keeps that gate (there is no URL/image editor); a button the site draws only for its label is also drawn when `editing` and its button object exists (`label || (editing && button)`), so a cleared label can be typed again.
3. Arrays use `useEditableList(path, items, newItem)`: `{list.controls(i)}` inside the item's own non-interactive container, `{list.add}` right after the list container. Never put controls inside `<a>` or `<button>` (put them beside it in a fragment, or render a non-interactive element while editing). Never pass a sliced array: split layouts call `controls(i + 1)` for the rest. Omit `newItem` where a new item is unusable without an image or URL.
4. Nothing is hidden or moving while editing: collapsed content is shown, autoplay is off, navigation buttons do nothing.
5. Tests per component: with editing off there is no `[contenteditable]` and no edit control; one blur per field group calls `onChange` with the right path (first assert that the field shows the stored value); an empty-content render in edit mode still offers every listed text field (a button field appears only when its button object exists). Use small local fixtures, not copies of the snapshot test's. `sections.snapshot.test.tsx` passes unchanged.
6. Where the component shows a fallback for an empty field (`x || 'Mehr erfahren'`), wrap the displayed expression: an untouched blur writes nothing, and a cleared field shows the fallback again, as on the site.

Fields to wrap in `<Editable path="...">`, each replacing the existing raw interpolation of that field (quoting the current line from `Hero.tsx` as of this plan): `title` (`{title}` in the `heading` element), `subtitle` (`{subtitle}` in `lead`), `buttons.primary.label` and `buttons.secondary.label` (inside `HeroActions` — `HeroActions` renders the label text itself; wrap at the call site is not possible since `HeroActions` takes `primary`/`secondary` objects, not rendered text, so this task also edits `HeroActions.tsx` to wrap its own `primary.label`/`secondary.label` text node in `<Editable>`, same as any other component). `image`/`imagePosition` are not text content — left as-is.

- [ ] **Step 1: Write the failing tests** (`Hero.editable.test.tsx`): for each of the 4 variants (`default`/`split`/`editorial`/`bento`), one test "edit mode off renders exactly like the snapshot case" (reuse the `FILLED.hero` fixtures from `sections.snapshot.test.tsx` — import or copy the `default` variant's content) asserting no `[contenteditable]` exists; one test "edit mode on: blurring the title's span calls onChange with path 'title'" wrapping in `EditModeContext.Provider`.
- [ ] **Step 2: Run tests to verify they fail** (fail because `Editable` isn't wired into `Hero.tsx` yet, so there's no `role=textbox` to find).
- [ ] **Step 3: Implement** the four `<Editable>` swaps listed above (and the two in `HeroActions.tsx`).
- [ ] **Step 4: Run this test file, then the full `sections.snapshot.test.tsx`** to confirm zero snapshot diffs (hero's 4 filled + 4 empty cases). Expected: all PASS.
- [ ] **Step 5: Commit.**

```bash
git add frontend/src/components/Hero.tsx frontend/src/components/HeroActions.tsx frontend/src/components/Hero.editable.test.tsx
git commit -m "feat(47): Hero is inline-editable (title, subtitle, button labels)"
```

### Task 6: `About` inline editing

**Files:** Modify `frontend/src/components/About.tsx`; test `About.editable.test.tsx`. Follows Task 5's pattern.

- `<Editable>`: `sectionTitle`, `heading`, `badge`, `button.label`.
- `useEditableList('paragraphs', paragraphs, () => '')` — items are plain strings, each `<Editable path={`paragraphs.${i}`}>` inside the element that renders it today (single-line: the site collapses line breaks there).
- `useEditableList('stats', stats, () => ({ value: '', label: '' }))` — each item: `value` and `label` in `<Editable path={`stats.${i}.value`}>`/`.label`.
- Test cases: verbatim-with-no-context (reuse `FILLED.about` fixtures, all 3 variants), onChange for one scalar field, onChange for a paragraph edit, onChange for a stat's label edit, add/remove a paragraph.
- [ ] Steps 1–5 as Task 5 (write failing tests, confirm fail, implement, confirm pass incl. full snapshot run, commit — `git commit -m "feat(47): About is inline-editable (text, paragraphs, stats)"`).

### Task 7: `Services` inline editing

**Files:** Modify `frontend/src/components/Services.tsx`; test `Services.editable.test.tsx`.

- `<Editable>`: `sectionTitle`.
- `useEditableList('items', items, () => ({ icon: '', title: '', text: '' }))` — each item: `title`, `text` wrapped in `<Editable>`. `icon` (a CSS class name) and `delay` (an AOS animation number) are never rendered as visible text — leave them as plain interpolations in all 4 variant branches (`default`/`bento`/`list`/`split` each map `items` independently; apply the same swap in all four).
- Test cases as Task 6's shape, covering at least 2 of the 4 variant branches (default + one other) for the onChange case, all 4 for the verbatim case (reuse `FILLED.services`).
- [ ] Steps 1–5 — `git commit -m "feat(47): Services is inline-editable (title, item title/text)"`.

### Task 8: `Portfolio` inline editing

**Files:** Modify `frontend/src/components/Portfolio.tsx`; test `Portfolio.editable.test.tsx`.

- `<Editable>`: `sectionTitle`.
- `useEditableList('slides', slides)` (no `newItem`: a slide without a picture is a broken image and there is no image editor) — each slide's `title`, `subtitle`, `tag` wrapped in `<Editable>` in all four variants. `bg` is an image, left as-is. `FeaturedVariant` is a split layout (`controls(0)` for the featured slide, `controls(i + 1)` for the rest).
- `SliderVariant` (the `default` layout) auto-advances every 4 s: no autoplay while `useEditing()`. Its arrow-key handler is not reached from a field (`Editable` stops keydown).
- Test cases: verbatim for all 4 variants (reuse `FILLED.portfolio`), onChange for a grid-variant slide's title.
- [ ] Steps 1–5 — `git commit -m "feat(47): Portfolio is inline-editable (title, slide title/subtitle/tag)"`.

### Task 9: `Blog` inline editing

**Files:** Modify `frontend/src/components/Blog.tsx`; test `Blog.editable.test.tsx`.

- `<Editable>`: `sectionTitle`, `readMoreLabel` only — per spec §2, `Blog` is dynamic (posts come from `useBlogPosts()`, not `content`); do not touch `renderCard`'s post fields.
- Test cases: verbatim for all 3 variants (reuse `FILLED.blog`, mock `useBlogPosts` as the snapshot test already does via its posts fixture), onChange for `readMoreLabel`.
- [ ] Steps 1–5 — `git commit -m "feat(47): Blog's static labels are inline-editable"`.

### Task 10: `Contact` inline editing

**Files:** Modify `frontend/src/components/Contact.tsx`; test `Contact.editable.test.tsx`.

- `<Editable>`: `sectionTitle`, `heading`, `subtext`, `info.address`, `info.phone`, `info.email`, and every `form.*` placeholder/label/message field (`namePlaceholder`, `emailPlaceholder`, `subjectPlaceholder`, `messagePlaceholder`, `dropzoneText`, `dropzoneDragging`, `dropzoneHint`, `uploadLabel`, `submitLabel`, `sendingLabel`, `successMsg`) — wrap each wherever it is already rendered; `minimal` has no form, `full-width` and `default` each render their own copy of the form fields independently, so the swap is applied in both places.
- `useEditableList('socials', socials)` — reorder/remove only (no `newItem`: icon and href have no editor). Each item is an `<a>`: the controls go beside it.
- The form strings are `<label>`/button text, not attributes. Four are not on screen at rest: `form.successMsg`, `form.sendingLabel`, `form.dropzoneDragging`, `form.dropzoneHint`. While editing only, render one extra labelled block (`<dl className="pe-form-texts">`) with an `Editable` for each. The visible hint is composed by `buildUploadHint` from `dropzoneHint` plus limits: never wrap the composed text.
- **Review Focus case:** `form.dropzoneText`/`dropzoneDragging` render inside the dropzone `<div>` whose `onClick` opens the native file picker (`fileInputRef.current?.click()`). Confirm `Editable`'s `stopPropagation` (Task 2) prevents that: add a test "clicking into the dropzone text to edit it does not open the file picker" — render with context, click the `role=textbox` inside the dropzone text, assert the hidden file `<input>` was not clicked (spy/replace its `click` method).
- Other test cases: verbatim for all 3 variants (reuse `FILLED.contact`), onChange for `sectionTitle` and for one `form.*` field in both the `default` and `full-width` branches.
- [ ] Steps 1–5 — `git commit -m "feat(47): Contact is inline-editable (text, form labels); edits don't open the file picker"`.

### Task 11: `CustomSection` inline editing

**Files:** Modify `frontend/src/components/CustomSection.tsx`; test `CustomSection.editable.test.tsx`.

- `<Editable>`: `title`, `heading`, `text`, `button.label`.
- `useEditableList('cards', cards, () => ({ title: '', text: '' }))` — each item: `title`, `text` wrapped; `image` left as-is.
- Test cases: verbatim for both variants (`text`/`cards`, reuse `FILLED.custom`), onChange for `title` and for a card's `text`.
- [ ] Steps 1–5 — `git commit -m "feat(47): CustomSection is inline-editable (text, cards)"`.

### Task 12: `BlogPost` inline editing

**Files:** Modify `frontend/src/components/BlogPost.tsx`; test `BlogPost.editable.test.tsx`.

- `<Editable>`: `title`, `date`, `author`, `content` (`multiline`: the body is `pre-wrap`). The "← Zurück" button does nothing while editing (`navigate(-1)` would leave the editor). Not `excerpt` — it is never rendered directly in this component (only used as a fallback value for `content` when `content` is empty), so there is no interpolation of it to swap.
- **Review Focus case:** this is the one Library-Panel-excluded type that must still be fully inline-editable on an existing BLOG_POST page. Test: verbatim with no context (reuse `FILLED['blog-post']`), onChange for `title` and for `content`.
- [ ] Steps 1–5 — `git commit -m "feat(47): BlogPost is inline-editable (title, date, author, content)"`.

### Task 13: `Gallery` inline editing

**Files:** Modify `frontend/src/components/Gallery.tsx`; test `Gallery.editable.test.tsx`.

- `<Editable>`: `sectionTitle`.
- `useEditableList('images', images)` — reorder/remove only (no `newItem`: `src` has no editor). The `lightbox` variant renders each image in a `<button>`: while editing render the `<figure>` of the other variants instead, so the controls are not inside a button.
- Test cases: verbatim for all 3 variants (reuse `FILLED.gallery`), onChange for `sectionTitle`, remove/reorder on the `images` array does not break the lightbox's index state (add one assertion: after removing image 0 with the lightbox closed, opening image 0 shows what was image 1).
- [ ] Steps 1–5 — `git commit -m "feat(47): Gallery is inline-editable (title); images stay reorderable/removable"`.

### Task 14: `RichText` inline editing

**Files:** Modify `frontend/src/components/RichText.tsx`; test `RichText.editable.test.tsx`.

- `<Editable>`: `sectionTitle`, and the body field (destructured as `content: body` — pass `path="content"`, referring to `RichTextContent.content`, not the outer section `content` prop). Use `multiline` for the body field.
- Test cases: verbatim (reuse `FILLED['rich-text']`), onChange for `content` (body).
- [ ] Steps 1–5 — `git commit -m "feat(47): RichText is inline-editable (title, body)"`.

### Task 15: `Faq` inline editing

**Files:** Modify `frontend/src/components/Faq.tsx`; test `Faq.editable.test.tsx`.

- `<Editable>`: `sectionTitle`.
- `useEditableList('items', items, () => ({ question: '', answer: '' }))` — each item: `question` (inside the `<button>` of both variants), `answer` (single-line: the site collapses line breaks there). While editing, the accordion shows every panel (`hidden={!isOpen && !editing}`) and the split variant lists every answer, not only the open one; controls sit beside the `<button>`, not in it.
- **Review Focus case (the clearest instance):** `question` sits inside a `<button onClick={() => toggle(i)}>`. Test: "clicking into a question to edit it does not toggle the accordion" — render with context, click the question's `role=textbox`, assert `aria-expanded` on the button did not change and the answer panel's `hidden` state is unchanged.
- Other test cases: verbatim for both variants (reuse `FILLED.faq`), onChange for a question and an answer.
- [ ] Steps 1–5 — `git commit -m "feat(47): Faq is inline-editable; editing a question doesn't toggle it"`.

### Task 16: `Cta` inline editing

**Files:** Modify `frontend/src/components/Cta.tsx`; test `Cta.editable.test.tsx`.

- `<Editable>`: `sectionTitle`, `heading`, `text`, `button.label`.
- Test cases: verbatim (reuse `FILLED.cta`), onChange for `heading`.
- [ ] Steps 1–5 — `git commit -m "feat(47): Cta is inline-editable"`.

### Task 17: `Timeline` inline editing

**Files:** Modify `frontend/src/components/Timeline.tsx`; test `Timeline.editable.test.tsx`.

- `<Editable>`: `sectionTitle`.
- `useEditableList('items', items, () => ({ title: '', text: '', date: '' }))` — each item: `title`, `text`, `date` (all visible text nodes in the existing JSX).
- Test cases: verbatim (reuse `FILLED.timeline`), onChange for an item's `title`.
- [ ] Steps 1–5 — `git commit -m "feat(47): Timeline is inline-editable"`.

### Task 18: `Testimonials` inline editing

**Files:** Modify `frontend/src/components/Testimonials.tsx`; test `Testimonials.editable.test.tsx`.

- `<Editable>`: `sectionTitle`.
- `useEditableList('items', items, () => ({ text: '', author: '' }))` — each item: `text`, `author`; `image` left as-is. Apply in both the `featured` variant's quote+rest split (`controls(0)`, then `controls(i + 1)`) and the `grid` (default) variant.
- Test cases: verbatim for both variants (reuse `FILLED.testimonials`), onChange for an item's `author` in the grid variant.
- [ ] Steps 1–5 — `git commit -m "feat(47): Testimonials is inline-editable"`.

### Task 19: PR1 full regression pass and PR

**Files:** none (verification + PR only).

- [ ] **Step 1:** `yarn test --watchAll=false` (whole frontend suite) and `yarn tsc --noEmit -p tsconfig.json` (or the project's existing type-check command). Expected: all PASS, 0 TypeScript errors, and `sections.snapshot.test.tsx` reports 54/54 passed with 0 new/changed snapshots.
- [ ] **Step 2:** Push the branch and open PR1 (title referencing #47; body summarizing "editing primitives, wired into all 14 non-structural section components — no visible UI change yet, per the design doc's §1.9 slicing").

---

## PR2 — Generic section list in `PageEditor` (spec §3)

### Task 20: Replace the BLOG_POST card with the generic section list

**Files:**
- Modify: `frontend/src/components/admin/PageEditor.tsx`
- Modify: `frontend/src/components/admin/PageEditor.content.test.tsx` (update its header comment — it currently says "PageEditor has no UI for [content]", which becomes false)
- Modify: `frontend/src/components/admin/PageEditor.blogPost.test.tsx` (adapt: excerpt/image/tags stay inputs, title/date/author/content become textboxes), `frontend/src/components/admin/PageEditor.css`
- Create: `frontend/src/components/admin/PageEditor.sections.test.tsx`

**Interfaces:**
- Consumes: `PageRenderer` with `editable`/`onSectionsChange` (Task 4), `setAtPath` (Task 1), `Section` type (`../../sections/schema`).
- Produces: nothing new for later tasks — PR3/PR4/PR5 modify `PageRenderer`'s chrome directly, not `PageEditor`.

Changes to `PageEditor.tsx`:
- Reduce the BLOG_POST card to "Beitragsdaten" with only Auszug, Bild and Tags: they have no on-page editor. `BlogPostFields`/`DEFAULT_BLOG_POST`/`extractBlogPost` shrink to those three; delete the other inputs and `buildBlogPostContent`.
- When saving a BLOG_POST page, merge the three fields into its `blog-post` section (`tags` omitted when empty, as today). A BLOG_POST page without such a section (new page, or type just switched) gets one in `sections` with today's envelope (`id: 'post'`, `type: 'blog-post'`, `variant: 'default'`, `visible: true`, `anchor: 'blog-post'`, `content: {title: '', content: '', date: '', author: ''}`), so it shows and can be edited: the Library Panel never offers `blog-post`.
- `PageEditor.css`, every selector starting with `:where(.admin-layout)` (guard: `adminCssScope.test.js`): `[data-editable]:empty::before { content: attr(data-placeholder) }` with a `min-width`, a visible hover and `:focus` outline, `display: block` for `[data-editable][aria-multiline="true"]` (its `pre-wrap` is inline since PR1), small buttons for `.pe-item-controls button` and `.pe-item-add`, and a readable labelled list for `.pe-form-texts` (the form texts that are not on screen at rest, Task 10). Every field and control in a portfolio card overlay stays reachable on the smallest cards (featured supporting cards, masonry with a short picture): the overlay is `justify-content: flex-end` inside an `overflow: hidden` card. The answers the split FAQ lists while editing are visibly separated, so each reads as belonging to its own question. Editable contact details keep the look of the text around them (`.contact-item span` in App.css makes the field small and muted).
- Add: `const [sections, setSections] = useState<Section[]>([])`.
- In `populateForm`: replace `setBlogPost(extractBlogPost(src))` with `setSections(Array.isArray(src.content) ? (src.content as Section[]) : [])`.
- In `draft()`: replace `content: pageType === 'BLOG_POST' ? buildBlogPostContent(blogPost) : (src ? src.content : null)` with `content: sections` (unconditional).
- Add `const onSectionsChange = (sectionId: string, path: string, value: unknown) => setSections(prev => prev.map(s => s.id === sectionId ? setAtPath(s, `content.${path}`, value) as Section : s));`.
- Replace the deleted card with a new, unconditional `<section className="pe-card"><h2>Inhalt</h2><PageRenderer mode="preview" editable page={{ slug, title, type: pageType, sections: shownSections }} onSectionsChange={onSectionsChange} /></section>`, placed where the old conditional card was, with `const shownSections = sections.filter(s => s.type !== 'header' && s.type !== 'footer')`. Spec §1.6: a page's section list drops header/footer (they render outside the page body, and `Header`'s links navigate even with `preventDefault`). `sections` itself keeps them, so saving never removes them. Add a test: a fixture with a `header` section draws no header, and saving sends it back unchanged.

- [ ] **Step 1: Write the failing tests** (`PageEditor.sections.test.tsx`, same mocking convention as `PageEditor.content.test.tsx`: mock `api`, `AdminLayout`, `AuthContext`, `react-router-dom`):
  - "loads an existing page's sections and renders them through PageRenderer" — a `PAGE` fixture with `draft.content = [{id:'s1', type:'hero', variant:'default', visible:true, anchor:'hero', content:{title:'Hallo'}}]`; render `<PageEditor />`; assert the rendered hero title text `"Hallo"` appears.
  - "editing a section's field and saving sends it back in sections, keyed by id" — same fixture; find the title's `role=textbox`, set `textContent`, `fireEvent.blur`; click "Entwurf speichern"; assert `api.pageSaveDraft`'s body `content` is `[{...same envelope, content: {title: <new text>}}]`.
  - "a BLOG_POST page's one section loads and is inline-editable the same way" — in the adapted `PageEditor.blogPost.test.tsx`: its title renders and is editable (Review Focus case), and saving keeps `excerpt`, `image` and `tags`.
  - "a new BLOG_POST page offers an editable title and saves one blog-post section" (`useParams` → `{id: 'new'}`, choose the type, assert `api.pageCreate`'s `content`).
  - "a draft save with no edits sends sections back unchanged" (keeps `PageEditor.content.test.tsx`'s existing case passing — no new test needed, just confirm it still passes).
  - "resolving a conflict by keeping the server version re-derives sections from it, discarding local edits" (Review Focus case): trigger a 409 (mock `api.pageSaveDraft` to reject once with the existing conflict shape used elsewhere in this file's sibling tests), click "Server-Version übernehmen", assert the rendered content now matches the server fixture, not the locally-edited text.
- [ ] **Step 2: Run tests to verify they fail** — `yarn test PageEditor.sections --watchAll=false`.
- [ ] **Step 3: Implement** the `PageEditor.tsx` changes above, and update `PageEditor.content.test.tsx`'s header comment (1 line) to stop claiming there is no content UI.
- [ ] **Step 4: Run `yarn test PageEditor adminCssScope --watchAll=false`.** Expected: all PASS.
- [ ] **Step 5: Commit.**

```bash
git add frontend/src/components/admin/PageEditor.tsx frontend/src/components/admin/PageEditor.css frontend/src/components/admin/PageEditor.content.test.tsx frontend/src/components/admin/PageEditor.blogPost.test.tsx frontend/src/components/admin/PageEditor.sections.test.tsx
git commit -m "feat(47): PageEditor edits any page's sections generically"
```

### Task 21: Playwright — inline edit, draft, publish on a STANDARD page

**Files:** Create `frontend/e2e/section-editor-inline.spec.ts`.

**Interfaces:** Follows `blog-post-authoring.spec.ts`'s API-setup/auth/cleanup convention (login via `/api/auth/login`, snapshot+restore all pages via `/api/admin/pages/export`+`import?mode=REPLACE` in `beforeAll`/`afterAll`) for *setup*, but — per spec §3 — drives the real browser UI for the assertion itself, logging in through the page the way `csp-admin.spec.ts` does (`page.goto('/admin/login')`, `getByTestId('admin-username-input')`/`admin-password-input`/`admin-login-submit`, `waitForURL('**/admin/dashboard')`).

- [ ] **Step 1: Write the failing test:** `beforeAll` creates a STANDARD page via the admin API (slug `e2e-section-editor-inline`, one `hero` section, `home: false` — never the home page, per §1.6b). The test logs into `/admin/login`, navigates to `/admin/pages/{id}`, finds the hero title's `role=textbox` inside the "Inhalt" card, clicks it, selects all and types a new title (Playwright `page.locator(...).click()` then `page.keyboard.press('Control+A')` then `page.keyboard.type('Neuer Titel')`), blurs it (click elsewhere), clicks "Entwurf speichern", then "Veröffentlichen", then fetches `GET /api/pages/e2e-section-editor-inline` via the test's own API context and asserts the hero section's `content.title` is `"Neuer Titel"`.
- [ ] **Step 2: Run it to verify it fails** — `yarn e2e section-editor-inline` (fails: no such page exists yet / no admin UI to drive it, pre-Task-20 state — run this after Task 20 lands, so it should actually already pass; if so, this step is the verification that Task 20's work is complete end-to-end, not a strict red/green TDD cycle, matching how `blog-post-authoring.spec.ts` was added after its PR's feature).
- [ ] **Step 3:** (only if Step 2 surfaces a gap) fix it in `PageEditor.tsx`/`PageRenderer.tsx`.
- [ ] **Step 4: Run it to verify it passes.**
- [ ] **Step 5: Commit, then open PR2** (title referencing #47; body noting that the #50 blog-post card shrinks to excerpt/image/tags, and why).

```bash
git add frontend/e2e/section-editor-inline.spec.ts
git commit -m "test(47): e2e coverage for inline-editing a STANDARD page's section, draft to publish"
```

---

## PR3 — Section-level reorder (spec §1.5, §4)

### Task 22: Install `@dnd-kit/core` + `@dnd-kit/sortable`

**Files:** Modify `frontend/package.json` (and the lockfile).

- [ ] **Step 1:** `yarn add @dnd-kit/core @dnd-kit/sortable` in `frontend/`.
- [ ] **Step 2:** `yarn build` (or `yarn tsc --noEmit`) to confirm the install doesn't break the build.
- [ ] **Step 3: Commit** — `git add frontend/package.json frontend/yarn.lock && git commit -m "chore(47): add @dnd-kit/core and @dnd-kit/sortable for section reorder"`.

### Task 23: Drag handle + keyboard reorder in `PageRenderer`

**Files:**
- Modify: `frontend/src/sections/PageRenderer.tsx`
- Test: `frontend/src/sections/PageRenderer.reorder.test.tsx`

**Interfaces:**
- Produces: `PageRendererProps` gains `onReorder?: (activeId: string, overId: string) => void` (only meaningful with `editable`). This task wires it in `PageEditor`: move `activeId` to `overId`'s place in the **full** `sections` array (`arrayMove`). `PageRenderer` draws only visible, known sections, so rebuilding the array from the drawn ids would delete the others.

- [ ] **Step 1: Write the failing tests:**
  - "editable preview wraps the section list in a sortable context with a drag handle per section" — render 2+ sections with `editable`; assert each section's chrome row has a button with `aria-roledescription="sortable"` (dnd-kit's own convention, per spec §4).
  - "Space, ArrowDown, Space on the first handle calls onReorder(firstId, secondId)" — dnd-kit's keyboard model: pick up, move, drop (Escape cancels). jsdom gives every element a zero rect, so mock `getBoundingClientRect` per section.
  - `PageEditor`: a `visible: false` section survives a reorder and is saved.
  - "mode=live or editable=false never renders a drag handle" (regression: reuses Task 4's structure).
- [ ] **Step 2: Run tests to verify they fail.**
- [ ] **Step 3: Implement.** Wrap the editable-mode rendered list in dnd-kit's `DndContext`/`SortableContext` (`sensors` including `KeyboardSensor`; verify the exact prop names for the keyboard coordinate-getter and the sortable items array against the installed `.d.ts` files in `node_modules/@dnd-kit` (Context7's current docs describe a newer API) at implementation time — this plan fixes the required behavior, not the literal prop spelling, since the installed version's exact API wasn't fully confirmable ahead of time). Each section's chrome gets a drag-handle button via `useSortable({ id: section.id })`'s `attributes`/`listeners`. On drag end (pointer or keyboard), call `onReorder(nextOrderOfIds)`.
- [ ] **Step 4: Run tests to verify they pass**, plus the full `sections` suite for regressions.
- [ ] **Step 5: Commit** — `git commit -m "feat(47): sections are reorderable by drag handle and keyboard (Arrow Up/Down)"`.

### Task 24: Reorder announcements for screen readers

**Files:** Modify `frontend/src/sections/PageRenderer.tsx`; extend `PageRenderer.reorder.test.tsx`.

- [ ] **Step 1: Write the failing test:** "a keyboard move announces the new position" — simulate the same move as Task 23; assert an ARIA live region (whatever dnd-kit's confirmed current mechanism renders, or a custom one as fallback — see Step 3) contains the text `"Section an Position 2 von 2"` (spec §4's exact wording) after the move.
- [ ] **Step 2: Run to verify it fails.**
- [ ] **Step 3: Implement.** Wire dnd-kit's announcement mechanism (confirmed via Context7 at implementation time, per Task 23's note) to produce `"Section an Position ${newIndex + 1} von ${total}"` on every keyboard move. If the installed version's built-in announcement hook doesn't accept custom per-event text directly, render the string into a `aria-live="polite"` element driven from the same `onDragMove`/keyboard-move callback instead — the test only pins the announced text, not which mechanism produces it.
- [ ] **Step 4: Run to verify it passes.**
- [ ] **Step 5: Commit** — `git commit -m "feat(47): keyboard section reorder announces the new position"`.

### Task 25: Playwright — keyboard reorder, publish, order check

**Files:** Create `frontend/e2e/section-reorder.spec.ts`.

- [ ] **Step 1: Write the failing test:** setup as Task 21 (API-created STANDARD page with 2 sections, e.g. `hero` then `about`, distinguishable anchors); log in via the UI; focus the first section's drag handle; press Space, `ArrowDown`, Space; save draft; publish; `GET /api/pages/{slug}` and assert the section order is now `about` then `hero`.
- [ ] **Step 2–5:** as Task 21 (run to verify, fix gaps if any, run to pass, commit, then open PR3).

```bash
git add frontend/e2e/section-reorder.spec.ts
git commit -m "test(47): e2e coverage for keyboard section reorder, draft to publish"
```

---

## PR4 — Variant switch, remove, duplicate (spec §4)

### Task 26: Variant switcher

**Files:** Modify `frontend/src/sections/PageRenderer.tsx`; new test `PageRenderer.variant.test.tsx`.

**Interfaces:** Produces `onVariantChange?: (sectionId: string, variant: string) => void`; add to each section's chrome row a `<select>` sourced from `sectionRegistry[type].allowedVariants` (import `sectionRegistry` from `./registry`).

- [ ] **Step 1: Write the failing tests:** "the select lists exactly that section's allowed variants"; "choosing a different option calls onVariantChange(sectionId, variant) and the same render immediately shows the new variant's markup, with no `onSectionsChange`/API call".
- [ ] **Step 2–5:** fail → implement (`PageEditor`'s side: `onVariantChange = (id, variant) => setSections(prev => prev.map(s => s.id === id ? {...s, variant} as Section : s))`, wired alongside the other `PageRenderer` props from Task 20's card) → pass → commit (`git commit -m "feat(47): per-section variant switcher, re-renders immediately"`).

### Task 27: Remove section

**Files:** Modify `frontend/src/sections/PageRenderer.tsx`; extend `PageRenderer.variant.test.tsx` or a new `PageRenderer.remove.test.tsx`.

**Interfaces:** Produces `onRemoveSection?: (sectionId: string) => void`.

- [ ] **Step 1: Write the failing tests:** "entfernen button confirms via window.confirm with the exact text 'Section wirklich entfernen?' and calls onRemoveSection only if confirmed" (mock `window.confirm`); "removing the only remaining section leaves zero sections: no section is drawn and nothing throws" (Review Focus case; Task 31 later adds an insertion button to the empty list, so do not assert an empty DOM).
- [ ] **Step 2–5:** implement (`PageEditor`: `onRemoveSection = (id) => { if (!window.confirm('Section wirklich entfernen?')) return; setSections(prev => prev.filter(s => s.id !== id)); }`) → commit (`git commit -m "feat(47): per-section remove, with a confirm dialog"`).

### Task 28: Duplicate section

**Files:**
- Create: `frontend/src/sections/sectionOps.ts`
- Test: `frontend/src/sections/sectionOps.test.ts`
- Modify: `frontend/src/sections/PageRenderer.tsx` (wires the "Duplizieren" button to a new `onDuplicateSection?: (sectionId: string) => void` prop, implemented in `PageEditor` using `duplicateSection`)

**Interfaces:**
- Produces: `uniqueAnchor(anchor: string, existingAnchors: readonly string[]): string` (Task 31 uses it) and `duplicateSection(section: Section, existingAnchors: readonly string[]): Section` — deep-clones `section` (JSON round-trip: content is JSON, and jsdom 16 has no `structuredClone`), assigns a fresh `crypto.randomUUID()` id (jsdom has no `window.crypto`: polyfill `randomUUID` from Node's `crypto` in `setupTests.ts`), and if `section.anchor` is already in `existingAnchors`, appends `-2`, `-3`, ... until it finds one that is not (checked against `existingAnchors`, which the caller passes as every OTHER section's current anchor, so duplicating the same section twice in a row still produces two distinct new anchors — Review Focus case).

- [ ] **Step 1: Write the failing tests** (`sectionOps.test.ts`): "returns a deep clone with a new id, same content"; "keeps the anchor when it doesn't collide"; "suffixes -2 when the anchor collides once"; "suffixes -3 when -2 is already taken too" (duplicate-twice case).
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Implement** `sectionOps.ts`, then wire `PageRenderer`'s "Duplizieren" button and `PageEditor`'s `onDuplicateSection = (id) => setSections(prev => { const i = prev.findIndex(s => s.id === id); const dup = duplicateSection(prev[i], prev.map(s => s.anchor)); return [...prev.slice(0, i+1), dup, ...prev.slice(i+1)]; })`.
- [ ] **Step 4: Run `sectionOps.test.ts` and the `PageRenderer`/`PageEditor` suites to verify everything passes.**
- [ ] **Step 5: Commit, then open PR4.**

```bash
git add frontend/src/sections/sectionOps.ts frontend/src/sections/sectionOps.test.ts frontend/src/sections/PageRenderer.tsx frontend/src/components/admin/PageEditor.tsx frontend/src/setupTests.ts
git commit -m "feat(47): per-section duplicate, with anchor-collision handling"
```

---

## PR5 — Library panel + add section (spec §1.1, §5)

### Task 29: `defaultContent` on the registry

**Files:**
- Modify: `frontend/src/sections/registry.ts`
- Modify: `frontend/src/sections/registry.test.ts` (extend the existing `it.each` suite)

**Interfaces:**
- Produces: `SectionDefinition<T>` gains `defaultContent: (variant: VariantOf<T>) => ContentOf<T>`. Also export `export const ADDABLE_TYPES = (Object.keys(sectionRegistry) as SectionType[]).filter(t => t !== 'header' && t !== 'footer' && t !== 'blog-post')` (13 types, spec §1.6) — consumed by Task 31.

One `defaultContent` function per type (14, excluding `header`/`footer` which keep `{}` as today), each returning placeholder content matching that type's schema shape from `schema.ts`: every text field the component shows gets a German placeholder value, lists get one or two text items, no image or external URL values. A button cannot be created later (no URL editor), so seed its object with `href: '#contact'`: hero `buttons.primary`/`buttons.secondary` and custom `button` without a label (nothing shows on the site until one is typed); about and cta `button` with `label: 'Mehr erfahren'` (their components show a button text anyway) (hero: `{ title: 'Neue Überschrift', subtitle: 'Untertitel', buttons: { primary: { href: '#contact' }, secondary: { href: '#contact' } } }`; gallery: `{ sectionTitle: 'Galerie', images: [] }`; portfolio: `{ sectionTitle: 'Portfolio', slides: [] }`, because a slide without a picture is a broken image); `blog-post`: still needs an entry since inline-editing (PR1) doesn't require it, but the registry's mapped type is exhaustive (per its own doc comment) so every key needs a `defaultContent`, even one the Library Panel never calls (`ADDABLE_TYPES` excludes it from the panel, not from the registry).

- [ ] **Step 1: Write the failing tests** (append to `registry.test.ts`, same `it.each(Object.keys(sectionRegistry))` style): "has a defaultContent function for %s"; for each type, calling `defaultContent` with every one of its `allowedVariants` returns a plain object (`typeof === 'object'`) without throwing. Also: "ADDABLE_TYPES has exactly 13 entries and excludes header, footer and blog-post".
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Implement** the 14 `defaultContent` functions (plus trivial `{}` for header/footer, unchanged) and `ADDABLE_TYPES`.
- [ ] **Step 4: Run to verify they pass.**
- [ ] **Step 5: Commit** — `git commit -m "feat(47): sectionRegistry gains defaultContent per type, and the 13 addable types"`.

### Task 30: `SectionThumbnail` (live-rendered miniature, spec §1.1)

**Files:**
- Create: `frontend/src/components/admin/SectionThumbnail.tsx`
- Test: `frontend/src/components/admin/SectionThumbnail.test.tsx`

**Interfaces:**
- Consumes: `SectionRenderer` (`../../sections/SectionRenderer`).
- Produces: `SectionThumbnail({ type, variant, content }: { type: SectionType; variant: string; content: unknown })`.
- `gallery` and `portfolio` have empty lists in `defaultContent`, so their tiles would be near-blank: the thumbnail passes its own placeholder pictures for these two (for thumbnails only, never saved into a page).

- [ ] **Step 1: Write the failing tests:** "renders the real section component inside a fixed-size frame" — for a sample of 3 types (hero, faq, gallery — one from each visual complexity tier already covered elsewhere), assert the frame's outer element has a fixed pixel size (e.g. `160×120`, exact values the implementer's call) and `overflow: hidden`, and that the section's own markup (e.g. hero's `.hero-title`) is present inside it, scaled via a CSS `transform: scale(...)` on an inner wrapper (not re-implemented markup).
- [ ] **Step 2–5:** fail → implement (fixed frame `div`, inner `div` with `transform: scale(n)`, `transformOrigin: 'top left'`, width `100/n %` so the scaled content still fills the frame's logical width, containing `<SectionRenderer type={type} variant={variant} content={content} anchor="" />`. The frame is `aria-hidden`, `inert` and `pointer-events: none` (a picture, not a second page to tab through), and the content sits in a `.page-preview` wrapper, or `data-aos` elements stay invisible) → pass → commit (`git commit -m "feat(47): SectionThumbnail, a live-rendered scaled-down section preview"`).

### Task 31: Library panel + add-section flow

**Files:**
- Create: `frontend/src/components/admin/SectionLibraryPanel.tsx`
- Test: `frontend/src/components/admin/SectionLibraryPanel.test.tsx`
- Modify: `frontend/src/sections/PageRenderer.tsx` (adds "+" insertion-point affordances before the first section, between every pair, and after the last, each opening `SectionLibraryPanel`; new prop `onAddSection?: (afterSectionId: string | null, type: SectionType, variant: string) => void`; `null` = at the start. An id, not an index: the drawn list omits hidden sections)
- Modify: `frontend/src/components/admin/PageEditor.tsx` (wires `onAddSection`, importing `ADDABLE_TYPES`/`defaultContent` from the registry)

**Interfaces:**
- Consumes: `ADDABLE_TYPES`, `sectionRegistry[type].defaultContent` (Task 29), `SectionThumbnail` (Task 30).
- Produces: `SectionLibraryPanel({ onChoose }: { onChoose: (type: SectionType, variant: string) => void })` — lists `ADDABLE_TYPES` × each type's `allowedVariants`, one `SectionThumbnail` tile per combination, calling `onChoose` on click.

- [ ] **Step 1: Write the failing tests:**
  - (`SectionLibraryPanel.test.tsx`) "lists exactly the 13 addable types with every one of their variants as a tile, none for header/footer/blog-post" (Global Constraint / acceptance criterion from spec §6); "clicking a tile calls onChoose(type, variant)".
  - (`PageEditor` level, extend `PageEditor.sections.test.tsx`) "adding a Testimonials section via the library inserts it into sections with defaultContent, a fresh crypto.randomUUID() id, at the clicked insertion point, and does not call the save API" (confirms spec §1.3's manual-save model still holds for additions too).
  - "with zero sections, there is exactly one insertion point and it still opens the panel" (Review Focus case, pairs with Task 27's removal test).
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Implement** `SectionLibraryPanel` (grid of `SectionThumbnail` tiles grouped by type), the "+" affordances in `PageRenderer` (editable mode only), and `PageEditor`'s `onAddSection`: build `{ id: crypto.randomUUID(), type, variant, visible: true, anchor: uniqueAnchor(type, <all anchors>), content: sectionRegistry[type].defaultContent(variant) }` and insert it into the full `sections` array after `afterSectionId` (`null` = first). The panel is a `role="dialog"` that takes focus, closes on Escape and returns focus to the "+" button.
- [ ] **Step 4: Run to verify they pass**, plus the full frontend suite for regressions.
- [ ] **Step 5: Commit.**

```bash
git add frontend/src/components/admin/SectionLibraryPanel.tsx frontend/src/components/admin/SectionLibraryPanel.test.tsx frontend/src/sections/PageRenderer.tsx frontend/src/components/admin/PageEditor.tsx frontend/src/components/admin/PageEditor.sections.test.tsx
git commit -m "feat(47): Library Panel with live-rendered thumbnails; add a section at any insertion point"
```

### Task 32: Playwright — full add/edit/publish workflow (the issue's own acceptance criterion)

**Files:** Create `frontend/e2e/section-library-add.spec.ts`.

- [ ] **Step 1: Write the failing test:** setup as Task 21 (API-created STANDARD page, one `hero` section, never home); log in via the UI; open the Library Panel at the end-of-list insertion point; choose Testimonials/default; confirm `GET /api/pages/{slug}` still 404s (draft only, spec §6's "Section hinzufügen → Draft, nicht published" criterion, same convention as `blog-post-authoring.spec.ts`'s pre-publish 404 check); edit the new testimonial's `author` field inline; save draft; publish; `GET /api/pages/{slug}` and assert the testimonials section is present with the edited author.
- [ ] **Step 2–5:** run to verify fails → fix any gap → run to verify passes → commit → open PR5 (and note in the PR body that this closes #47, referencing all 5 PR branches/numbers once known).

```bash
git add frontend/e2e/section-library-add.spec.ts
git commit -m "test(47): e2e coverage for the full add-edit-publish workflow via the Library Panel"
```

---

## Self-Review

**Spec coverage:** §1.1 thumbnails → Task 30. §1.2 primitives → Tasks 2–3. §1.3 manual-save → honored by every task's state-only mutations (no task adds an API call outside `saveDraft`/`publish`). §1.4 retiring the blog-post card → Task 20. §1.5 dnd-kit reorder → Tasks 22–24. §1.6/§1.6b scope boundaries → Global Constraints + Task 29's `ADDABLE_TYPES` + Review Focus. §1.7 translations untouched → Global Constraints (no task touches `translationsSnapshot`). §1.8 `crypto.randomUUID()` → Tasks 28, 31. §1.9 five PRs → this plan's five sections. §2 the 14 components → Tasks 5–18. §3 generic list → Task 20–21. §4 reorder/variant/remove/duplicate → Tasks 23–28. §5 library panel → Tasks 29–32. §6 acceptance criteria → each row's test is named in its owning task above. §7 out of scope → no task touches the home page, `PageBuilder`/`ContentEditor`, translations UI, header/footer per-page editing, or page compositions. §8 risks → Task 2's paste/click handling, Task 22's dependency addition, Task 19's full-suite regression gate for the 13-components-touched risk.

**Type consistency:** `onChange(path, value)` (Editable/EditableList, Task 2–3) → `onSectionsChange(sectionId, path, value)` (PageRenderer, Task 4) → `setAtPath(section, \`content.${path}\`, value)` (PageEditor, Task 20) — one signature, traced end to end. `Section`/`SectionType`/`VariantOf`/`ContentOf` are reused from the existing `schema.ts`/`types.ts`, never redefined.

**Review Focus:** the 5 listed cases each have an owning task and test named above (Editable-in-interactive-ancestor: Tasks 15, 10; excluded-type-still-renders: Tasks 12, 20; conflict discards edits: Task 20; duplicate-twice anchor collision: Task 28; remove-last-section/zero-state: Tasks 27, 31).
