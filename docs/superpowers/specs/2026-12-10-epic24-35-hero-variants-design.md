# 24.2.4 (#35) — Hero variants: design

Status: implemented in the PR that carries this file. The decisions marked **call** are the author's; please confirm or correct them in review.

The slice grew while it was built, by three requests that were taken in before the PR was opened: the call-to-action buttons of the hero were not one size and not arranged (a bug), the four layouts had to be reviewed as designs in all 40 combinations (4 variants x 5 themes x light/dark), and the language and colour-mode controls of the header were too dominant on a phone. They are sections 4 to 6.

## 1. What and why

The hero section (`hero`) gets three layouts next to the one it has: **default** (centered, unchanged in its content), **split**, **editorial** and **bento**. The variant is the `variant` of the section envelope (#34); the registry says which variants a type may have, the generated JSON Schema makes the backend refuse any other, and `Hero` draws the one that is stored. Nothing about the page structure, the translations or the admin editor changes.

Non-goals: an editor for the new fields (the page-builder UI is its own slice), a hero that is light in a light theme (see call 1), other section types, a sixth theme (the five stay).

## 2. Content contract

`HeroContent` (`frontend/src/sections/schema.ts`, the only source of the JSON Schema) gains two optional fields. Everything that exists stays valid, so no migration is needed.

| Field | Type | Meaning |
|---|---|---|
| `image` | `Image` (`src`, `alt` — `alt` is translatable) | The picture of split, editorial and bento. The default layout draws none. |
| `imagePosition` | `'left' \| 'right'` | Split only: the side of the picture. Right when absent. |

The backend refuses an `imagePosition` that is neither, a picture that is not an object and any variant that is not one of the four (`SectionSchemaValidatorTest`); a hostile `image.src` is refused by the URL guard of every page write (`PageUrlSafetyTest`). The frontend does not rely on that: stored data is drawn defensively (`safeMediaSrc` on the source, an unknown side is the right).

## 3. The layouts

All four are the dark band the hero has always been, with white text. The default keeps its photo; the three others replace it by a tint of the theme (`color-mix(in srgb, #0f172a 75%, var(--primary-color))`, a plain `#0f172a` for browsers without `color-mix`), so that none of them requests the default's external picture. The DOM order is the reading order in every layout; nothing is reordered by CSS. The headings use `text-wrap: balance`, so a heading of three lines is not a long line and a stub.

- **default** — as it was; it ignores `image`. On a phone it is top-aligned (section 6).
- **split** — a 50/50 grid: the text on one side, the picture on the other. A picture on the left comes first in the DOM, too. One column below 768 px. Without a picture the text has the whole width.
- **editorial** — the picture fills the section (`object-fit: cover`) under a scrim; the text is at the bottom left, above both. The section fills the screen and has the arrow that scrolls on. Without a picture the band is the background (`hero-editorial--plain`). The text stays at the bottom on a phone: that is the layout (a cover), and the picture is what fills the space above it.
- **bento** — the heading over the full width, below it two tiles of an asymmetric grid (11 : 9): the text and the buttons, then the picture. The text tile is centred in its row, so that the tile that is higher does not leave a hole in the other; the picture tile is at least 18 rem high (4 : 3 in the one-column layout below 768 px). One column below 768 px. Without a picture the text tile has the whole width.

The picture always goes through `ResponsiveImage` with `priority`: eager, `fetchpriority="high"`, never lazy, with its space reserved by an aspect ratio. Its alt text is the stored one, else the heading (as `About` does), never none.

## 4. The buttons (the bug)

**Symptom.** The two buttons of the hero had different widths and heights and sat in the wrong places: stacked on a desktop, one at 320 px and one at the width of the content.

**Root causes (four, all reproduced first: 841 violations on the unfixed tree).**

1. `AdminLogin.css` styled `.btn-primary` globally with `width: 100%; margin-top: 1rem`. Every stylesheet of a Create-React-App build is global, so the primary hero button was full width wherever the login page's CSS was in the bundle.
2. `admin-shared.css` styled `.btn-secondary` globally, so the outline button took the admin's grey.
3. `App.css` gave `.hero-buttons .btn` a `min-width: 320px`, which is wider than the room on a phone and wider than needed on a desktop.
4. The primary had no border and the secondary had 2 px, so with the same padding they were 4 px apart in height.

**Fix.**

- One component, `HeroActions`, draws the buttons of all four layouts, so they are the same button everywhere. A button without a label is not drawn (an outlined pill with nothing in it is no call to action); both links go through `safeHref`.
- One rule, `.hero-buttons`, is a grid: `repeat(auto-fill, minmax(min(100%, 13rem), 1fr))`, equal rows, a 1 rem gap, at most 35 rem wide. It answers to the room of its container, not to the screen: side by side where two columns of 13 rem fit, stacked evenly where they do not (a phone, a narrow bento tile, a split column), in the live preview as well as on the site. Both buttons have the same border (2 px, transparent on the primary), so the same height; the content is centred with the icon.
- The primary keeps the theme gradient, the secondary keeps its outline; nothing about colour changes.

**Tests.** `hero-actions.spec.ts` measures real bounding boxes: the same width and height, one row or one column, equal gaps, centred content, nothing clipped, nothing wider than its container; in the four variants, eight widths (320, 375, 390, 768, 1024, 1280, 1440, 1920), labels in German, English and Turkish (the usual pair and a long one each), on the site and in the live preview of the admin; `HeroActions.test.tsx` and `Hero.css.test.js` pin the component and the rule.

## 5. Admin CSS must not reach the public site

The same mechanism (global stylesheets) leaked more than the two button rules. Every rule of `AdminLogin.css`, `BrandingSettings.css`, `UserManager.css` and `admin-shared.css` (the status rules `.alert-*` and `.field-error` included) is now scoped to its own area with `:where(.admin-login-page)` or `:where(.admin-layout)`. `:where()` has no specificity, so a rule is exactly as strong as it was and the cascade among the admin's own rules does not change; the rules just stop matching outside of the admin.

Two guards: `adminCssScope.test.js` (Jest) fails for any selector of those four files that is not under a scope, and `admin-css-isolation.spec.ts` (e2e) loads the public pages (the home page wide and narrow with the menu open and the contact form shown with its mistakes, the four heroes with and without a picture, a post that is not there, a route that is not there) and fails for any element that an admin selector matches.

The computed styles of 16 admin pages and 6 public states were dumped before and after. Public pages changed only where a leak is gone. The admin changed in three places, all of them a leak that is gone: the user name field of the login page had the foreign style of another form (no border, 14.4 px) and the password field its own, now both are the 48 px field the login stylesheet defines; the form groups of the login page were flex columns of a branding stylesheet, now plain blocks; and the two buttons of the user page that had the login's `width: 100%` (655 px and 742 px) are the size of their label.

## 6. The header and the top of the hero on a phone

**Before (measured on the unfixed tree, Linux, DejaVu).** The header was 82 px at every width. At 390 x 844 the language pill (78 x 44), the colour slider (52 px) and the menu button (44 px) were three separate elements, and the heading of the default hero started 167 px (a screen of 844) below the header; on a landscape phone (844 x 390, 667 x 375) it was under the header (−19 px, −9 px). Between 769 and 921 px, where tablets in portrait and a phone on its side are, the inline navigation did not fit, the container overflowed by 78 to 122 px and the colour slider ran 25 to 153 px off the screen.

**Now, up to 992 px (compact).**

- One utility group at the right of the logo: the language button and the colour-mode button are one 44 px high pill (`.header-utility`, a 1 px outline and a 7 % fill in the colour of the text, a hairline between the two), then the menu button. 110 x 44 instead of 130 px plus a gap, all three centred on the header's centre line to the pixel.
- The colour-mode button is an icon button: a sun, a moon or a half-filled disc, self-drawn SVG, `aria-hidden`, in the colour of the text. The accessible name and the cycle (light, dark, automatic) are those of the slider, which stays on wide screens.
- The header is 60 px (`--header-pad`: `min(--spacing-header, 0.5rem)` up to 992 px, `--spacing-header` above; the branding can still change the padding on wide screens, so the variable is not overridden). The hero starts at `--hero-top` below it.
- The navigation is the menu up to 992 px (it was 768 px). The inline menu fits from about 929 px; 992 px is also where the layout of the about section changes. The items of the open menu are full-width rows with one separator each.
- The default hero is top-aligned on a phone (576 px and below, and landscape up to 992 x 600): at 390 x 844 the heading starts 100 px from the top instead of 249 px, and the buttons are in the first screen on every phone in portrait and landscape. The scroll arrow stays at the bottom.
- 44 x 44 px minimum for every control, a visible focus ring (white over the hero, the theme's ring over the solid bar), the same keyboard behaviour, nothing overlapping the heading, nothing too wide at 320 px.

**Tests.** `header-utility.spec.ts` measures, in all four hero variants and in the five themes in both modes, at 320, 375, 390 and 430 px (over the hero and scrolled): every control inside the screen and at least 44 x 44, the group exactly the two buttons, the controls on one centre line, no overlap, no overflow of page or bar, the colour of the group (one colour; white over the photo, with the contrast of the pill pixel on the brightest picture at least 4.5 : 1), the heading below the header on 14 screens from 320 x 568 to 1280 x 800 (landscape and tablets included), the gap between header and heading on a phone in portrait between 16 and 48 px, the three states of the colour button, and that the wide header still has the slider (checked at 992 and 993 px).

**Found by the matrix of every variant, size and state (`header-matrix.spec.ts`), and fixed.** Three defects that were in the header before this slice and that the compact header made reachable:

- **The open menu hung below the screen on a phone held sideways.** `.nav.active` is as high as its six items (374 px with the padding and the rows); at 667 x 375, 844 x 390 and 932 x 430 it ended 60, 45 and 5 px below the screen and the last items could not be reached, the header being fixed. The panel is now at most as high as what is left of the screen below the header (`max-height: calc(100dvh - 100%)`, 100 % being the header) and scrolls inside that (`overflow-y: auto`, `overscroll-behavior: contain`); up to 480 px of height the padding and the rows are a little tighter (the rule comes after the rows' own padding, which has the same weight and would win: the first version of it was overridden, and it was found by looking at the opened menu in the real build, not by a measurement), so that all six items fit without scrolling from 351 px up (the rows stay above 44 px). At 568 x 320 the panel scrolls and the last item is reached.
- **A menu that was open when a tablet was turned stayed open as a card under the header.** Turned from portrait to landscape (820 to 1180) the navigation became inline, the menu button was hidden, and the state `isMobileOpen` stayed true: the nav was still drawn as the white card of the menu, nothing could shut it, and the focus trap of the open menu held the Tab key in its links. `Header.tsx` now shuts the menu when the screen becomes wider than 992 px (`matchMedia('(min-width: 993px)')`, the same number as the stylesheet's breakpoint); the minimal header, which has the menu on every screen, keeps it.
- **The menu of the minimal header on a wide screen started at the edge of the screen.** Its links were a row from x = 0 while the logo starts at 65 px. The row is now the width of the container and padded like it.

**What the matrix asks, in 79 tests (desktop project; the mobile project would only repeat them).** Every header variant (classic, floating, minimal) with the labels of German, English and Turkish, on 16 screens (320 x 568 to 1920 x 1080: four phones, three phones on their side, four tablets in both directions, 991, 992 and 993 px, a laptop and a desktop), at the top of the page and as the bar: every control inside the screen and at least 44 x 44, one pill of the two controls (compact) or the inline navigation with room on each side of it (wide), no overlap, no overflow of the page or of the bar, the controls at least 8 px from the edge. The breakpoint itself: what is drawn at 991, 992 and 993 px in each variant. The language toggle: German and English in each variant at six widths, the header is right in both. The open menu: nine screens (and two wide ones for the minimal header), at the top and as the bar, in each variant: it fits the screen or scrolls (and does not scroll on a phone on its side from 375 px of height up), the last item is reached, the rows are 44 px, it starts where the header ends, nothing is wider than the screen. A phone turned with the menu open; a tablet turned across the breakpoint with it open. And 60 pages (3 variants x 5 themes x light, dark, auto with a light system and auto with a dark one): at 320, 390 and 1280 px, at the top, as the bar and with the menu open, the logo, the navigation, the language and the menu button are readable on the pixels the browser drew around them (4.5 : 1 for text, 3 : 1 for the icon and the menu button) and the pill, its icon and the menu button are one colour. `keyboard-a11y.spec.ts` now runs its header tests (the Tab order with an indicator on each control, the opened menu with axe) for the classic variant as well as for floating and minimal.

**Turkish is a label set, not a language of the toggle.** The interface has German and English (`supportedLngs` of `i18n.js`) and the toggle switches between those two; nothing a visitor can choose shows a Turkish interface. A site's navigation can be written in Turkish (the pages API knows `tr`), and its words are longer: the matrix draws the navigation with the Turkish labels, which fit at 993 px in the e2e font (DejaVu Sans, wider than any real one) with the controls 11 px from the edge of the screen. Labels longer than those do not fit inline at the width of a small laptop, with the breakpoint at 992 px or at any other: a stylesheet cannot know the labels. That was so before this slice (with a breakpoint of 768 px, up to about 1150 px); it is a limit, not a regression.

## 7. Calls

1. **Every variant is a dark band (call).** The header above the hero is transparent at the top of the home page and draws its menu in white; over a hero that is as light as a light theme it would be unreadable. Making the hero follow the theme's surface needs the header to know about the hero, which belongs to the header/footer entries (#38). Until then the theme shows in the tint of the band and in the buttons.
2. **Editorial scrim 0.65, not 0.6 (call, measured).** The subtitle is white at 0.9 alpha and 0.9 opacity; on the whitest possible picture under a 0.6 scrim that is 4.43 : 1, short of AA. 0.65 gives 5.2 : 1. `Hero.css.test.js` computes this from the stylesheet and fails below 4.5 : 1.
3. **No reveal animation in the new variants (call).** The default fades its text in with AOS. The picture is what a visitor waits for in the other three; hiding the text until a script has run would only delay it.
4. **No scroll arrow in split and bento (call).** They are as high as their content, so an arrow at the bottom edge would sit on top of it. Default and editorial fill the screen and keep it.
5. **Long words break (call).** `overflow-wrap: break-word` in the three new layouts, so that a German compound in a 288 px column does not push the page wider than the screen (tested at 320 px with a 41-letter word as the heading and a 58-letter one in the subtitle).
6. **A white focus ring on every hero, the default one included (call; a fix).** The themed ring (`--focus-ring`) of the light modes is a dark brand colour, and the matrix measured it at 1.0 : 1 to 2.5 : 1 on the band, the scrim and the default's darkened photo (WCAG 1.4.11 asks for 3 : 1). One rule, `.hero :is(.btn, .scroll-down):focus-visible`, gives the buttons and the arrow of all four variants a white ring (5.7 : 1 or more).
7. **The default hero is top-aligned on a phone (call; it replaces an earlier finding).** At 320 x 568 the centred content was taller than the screen and the heading touched the header; the first plan was to leave it as a `test.fixme`. The top alignment of section 6 fixes that and the empty-space complaint in one rule, so the clearance test now holds for all four variants at 320 px, and the four 320 px baselines of `typography-regression.spec.ts` are regenerated on purpose (before and after in the PR).
8. **The navigation collapses at 992 px, not 768 px (call).** Measured, not chosen: the inline menu needs about 929 px; a breakpoint at 992 px is the one the stylesheet already has. A measuring script would be exact but is code for a case that a breakpoint covers.
9. **The colour-mode control is an icon button on compact screens (call).** The slider is 52 px wide and says "technical"; a sun/moon/half-disc button is 44 px, is read at a glance and keeps the three-state cycle and the name unchanged. The slider stays where there is room (wide header), so nothing a desktop user knows changes.
10. **Editorial keeps its composition on a phone (call).** Its text is at the bottom by design; the space above it is the picture (or the tinted band with the disc, without one). Moving the text up would make it a fourth centred hero.
11. **The buttons answer to their container (call).** A rule that reads the screen would be right in the hero and wrong in a bento tile or a split column; the grid fits as many 13 rem columns as the container has.
12. **The tests make their pages up (call).** The Playwright specs draw the heroes with the mirror route from an answer of the pages API that the test supplies, instead of creating pages in the database they share with the other specs. The backend tests pin that the real API stores and refuses what those pages hold.
13. **The open menu is as high as the screen below the header and scrolls (call; a fix).** The alternative, a smaller font or tighter rows on every phone, would change the menu everywhere to fix a case that only a phone on its side has; here it is tighter only below 480 px of height.
14. **An open menu is shut when the screen grows past the breakpoint (call; a fix).** In the component, not the stylesheet: a stylesheet could draw the open card as the inline navigation, but the state, the `aria-expanded` of a button that is not there and the focus trap would still be those of an open menu.
15. **The minimal header's wide menu is aligned, not redesigned (call; a fix).** Its links stay a row; they start where the logo does. A column like the compact menu would be a design decision for #38 (Header/Footer).
16. **The scroll arrow gets a name (call; a fix).** The arrow of the default and editorial heroes is an icon in a link, and axe found the link without a name (`link-name`, serious) on `dev` and on this branch: the axe scans of `keyboard-a11y.spec.ts` cover the header, the menu, the contact form and the footer, never the hero. `aria-label="Zum nächsten Abschnitt"`, German like the other labels of the public components ("Menü öffnen", "Hauptnavigation"); the icon is `aria-hidden`. `Hero.variants.test.tsx` pins the name (red before the fix), and `hero-variants.spec.ts` scans all four layouts with axe.

## 8. Acceptance criteria and their tests

| Criterion | Test |
|---|---|
| 4 variants x 5 themes x light/dark without colour or layout errors | `e2e/hero-variants-matrix.spec.ts`: ten page loads, four heroes each; contrast of the heading, the subtitle and both buttons computed independently of the app's palette code, on the worst picture; no element outside the screen; no overflow |
| The two buttons: same size, side by side or stacked evenly, centred, nothing clipped, all variants, German/English/Turkish, 320 to 1920 px, site and live preview | `e2e/hero-actions.spec.ts` (real bounding boxes); `HeroActions.test.tsx`; `Hero.css.test.js` |
| The admin's CSS does not reach the public site | `adminCssScope.test.js`; `e2e/admin-css-isolation.spec.ts` |
| Hero image `fetchpriority="high"`, not lazy, in all variants | `Hero.variants.test.tsx` (the DOM) and `hero-variants.spec.ts` "the picture" (a real browser, the picture drawn) |
| Bento: tab order = visual order | `hero-variants.spec.ts` "the reading order": Tab through the hero at the project's viewport and at 320 px, compared with the order the elements are drawn in |
| Bento: no horizontal overflow at 320 px | `hero-variants.spec.ts` "no horizontal overflow at 320 px", for all four variants and with long words |
| No information by hover only | `Hero.css.test.js`: no rule of the variants reacts to the pointer or hides anything; the e2e specs read every text and button of every variant without hovering |
| No overlap by the header | `hero-variants.spec.ts` "the content starts below the header": all four variants at the project's screen and at 320 px; `header-utility.spec.ts` on 14 screens, landscape and tablets included |
| Mobile utility bar: compact, one group, 44 px, one centre line, no overlap or overflow, 320/375/390/430 px, 5 themes, light and dark | `e2e/header-utility.spec.ts` |
| A keyboard focus that can be seen | `hero-variants-matrix.spec.ts` (the ring of the primary button, 3 : 1 on its backdrop, in the 40 combinations), `keyboard-a11y.spec.ts` (the ring of every header control outside its 44 px box); `Hero.css.test.js` pins the rule |
| Visual-regression snapshots, 4 variants x 2 modes, Classic Indigo | `hero-variants.spec.ts` "how it looks": 8 Linux baselines per project |
| Jest: contrast in Editorial | `Hero.css.test.js` |
| The hero has no accessibility violations (names of links and buttons, alt text, ARIA) | `hero-variants.spec.ts` "axe-core on the hero" (all four layouts); `Hero.variants.test.tsx` pins the name of the scroll arrow |
| The header is right in every variant, with the labels of every language, at every size, at the breakpoint and one pixel either side, on top and as the bar | `e2e/header-matrix.spec.ts` (79 tests) |
| The open menu fits the screen or scrolls, and every item can be reached, also turned and across the breakpoint | `e2e/header-matrix.spec.ts` "the opened menu" and "turned with the menu open" |
| Every control is readable in every theme, in light, dark and auto | `e2e/header-matrix.spec.ts` (60 pages: 3 variants x 5 themes x 4 colour modes) |
| Keyboard and focus in all three header variants | `keyboard-a11y.spec.ts`, `touch-targets.spec.ts` |
| Existing baselines | every existing Linux baseline passes unless the image it holds is one this slice changes on purpose (section 9) |

## 9. Baselines

The baselines are Linux baselines (the CI's rendering); they are generated with the pinned Playwright image and DejaVu fonts, never on Windows, and only the ones whose image changed: no blanket regeneration, no change of any pixel tolerance. The Windows baselines (`-win32`) are not touched: the CI is Linux, and the Windows ones of the header already differ on `dev` (they are not regenerated, by agreement). Before and after of every change are in the description of the PR.

The header on a wide screen is pixel-identical to before (`.header-utility` is `display: contents` and `--header-pad` is `--spacing-header` there): all 30 desktop images of `header-variants` pass unchanged. What changes is every image that holds the header or the top of a hero at 992 px and below, the buttons of a hero at every width, and the places where an admin rule no longer leaks.

Run on the finished tree, without updating anything, the five specs that hold pixel baselines fail in exactly these 72 tests, each judged on its own pixels:

| Spec | Images | What changed, and why it is the intended change |
|---|---|---|
| `footer-variants` | `footer-large-cta` desktop and mobile (2) | The baseline was wrong: the button of the large call-to-action had `width: 100%; margin-top: 1rem`, the rule of the admin login's `.btn-primary` that leaked into every page (1280 x 437 became 1280 x 420, 412 x 471 became 412 x 455). It is the pill the footer's own stylesheet defines. |
| `header-variants` | the 30 mobile images | The compact header of section 6 (412 x 83 became 412 x 60): the language and colour controls as one pill, the menu button. The 30 desktop images are unchanged. |
| `hero-variants` | the 16 new images (new in this PR) | Taken again after the last design fixes (equal buttons, the bento's 11 : 9 grid); the first versions are the "before". |
| `typography-regression` | the 10 hero images per project (20) | The two hero buttons are one size and side by side (they were 800 x 53 and 320 x 56 stacked), the compact header on a phone, the default hero top-aligned on a phone. |
| `home-page-pixels` | `home.png` desktop and mobile (2; 4 tests) | The page is shorter by what the leaks added (1280 x 5892 became 1280 x 5852, 412 x 8228 became 412 x 8172): the footer's large call-to-action, the contact form (the submit button's 16 px, the form groups) and the links with a 16 px margin; on the phone the compact header and the hero. The page is the page the renderer draws: the two tests that compare the renderer's page with the Settings page still pass at 0.000 %. |

**The control of `home-page-pixels` needed a stable picture (found on the way).** The control, "two photographs of the same page are the same picture", allows 0.01 % and failed on the finished tree at 0.27 % on a desktop and 0.51 % on a phone, in about one load of three: the text of the hero was drawn 1/8 px lower after some loads (HEAD never did it). What the browser draws while the page loads is kept as long as nothing invalidates it. `openSettled` now takes the page out of the layout and puts it back before the photograph, so that the next frame is drawn from nothing; 24 loads on each device are 0.000 % each. The tolerance of the control is not changed. A pause, a viewport that changes by 2 px and back, and a promoted `html` element were tried first and did not help. The same cause showed up once in the CI as a flaky test of `typography-regression` (the dark hero at 320 px on the phone: 4157 pixels different at the first attempt, the retry passed). Reproduced locally: 7 of 200 loads failed on this branch, none of 100 on `dev`. The hero text is drawn a fraction of a pixel off in some loads, whichever the moment the photo behind it arrives (16 different pictures in 40 loads with the photo served after ten different delays; one picture when the page is drawn afresh). That test now draws the page afresh too (`redrawPage`, the function `openSettled` ends with): all 20 hero tests passed 10 times each, and the dark 320 px test 200 times of 200, without a retry. Tolerances and baselines are unchanged. The second CI run of this PR failed once more, in a test of this PR and for another cause: the reading order of the bento (`hero-variants`) asked for three boxes one after the other, and the page had been scrolled by then (a focused button is scrolled into view, and the whole page scrolls smoothly), so that the three requests measured three different pages (the heading 222 px from the top and the picture 163 px, 96 px at the last attempt). The three boxes are one measurement now, and the positions by which the order of Tab is judged are positions on the page, not on the screen. On a container with 0.6 of a CPU the test failed 15 times in 15 before and the reading-order tests pass 80 times in 80 after.

## 10. Risks

- The matrix reads colours from the page, so it depends on the theme being applied before it reads: it waits for the theme's own `--brand-bg-dark` and ends transitions first.
- The e2e environment refuses the external icon font, picture and web fonts: the icons are empty and the text is DejaVu Sans, which is wider than the real fonts. A layout that fits only with the real font would fail the specs; one that fits with DejaVu fits with the real ones (checked once in a real browser at 320, 390 and 844 x 390).
- `--spacing-header` is a branding value set on the root element, so a brand with a very large header padding is capped on compact screens only; above 992 px it is honoured as before.
