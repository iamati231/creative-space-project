const fs = require('fs');
const path = require('path');
const { parseRules } = require('../../utils/cssRules');

const rules = parseRules(fs.readFileSync(path.join(__dirname, 'PageEditor.css'), 'utf8'));

/** The declarations of every rule that names `selector`. */
const declared = (selector) =>
  rules
    .filter((rule) => rule.selector.split(',').some((part) => part.trim() === `:where(.admin-layout) ${selector}`))
    .map((rule) => rule.body)
    .join(' ');

const selectors = rules.flatMap(({ selector }) => selector.split(',').map((part) => part.trim()));

// A tile of the library is a picture of the site: what the editor changes about a section is for the sections of the preview only.
test('the editor rules for site components apply inside a section of the preview only', () => {
  const site = selectors.filter((selector) => /portfolio-card|faq-split/.test(selector));
  expect(site.length).toBeGreaterThan(0);
  expect(site.filter((selector) => !selector.startsWith(':where(.admin-layout) .pe-section '))).toEqual([]);
});

// Worst case for the overlay's text: a white picture, at the top of the scrim. White there, the subtitle's at .85 (App.css), has
// 4.5:1 from a top stop of .6 on.
test('the text of the portfolio overlay is white, on a scrim dark enough for a white picture', () => {
  const top = declared('.pe-section .portfolio-card .portfolio-card__overlay').match(/rgba\(0, 0, 0, (\.\d+)\)\)/);
  expect(Number(top[1])).toBeGreaterThanOrEqual(0.6);
  expect(declared('.pe-section .portfolio-card__overlay p')).toContain('color: #fff;');
});

// The site anchors the overlay to the card's bottom with no height bound: it would grow past the card, which clips it.
test('the portfolio overlay of the preview is bounded by its card, so that it scrolls', () => {
  expect(declared('.pe-section .portfolio-card .portfolio-card__overlay')).toContain('inset: 0;');
});

// The site draws the hovered and the open question of the split FAQ in colours of its own (PR 116).
test('no rule of the editor colours the questions of the split FAQ', () => {
  expect(selectors.filter((selector) => /faq-split__q-btn(:hover|\.is-active)/.test(selector))).toEqual([]);
});

test('the select of the section controls has the size and the focus ring of their buttons', () => {
  expect(declared('.pe-section-controls select')).toMatch(/min-width: 24px; min-height: 24px/);
  expect(declared('.pe-section-controls select:focus-visible')).toMatch(/outline: 2px solid/);
});

// Over its section the bar covered titles and fields where it wrapped, so it takes room of its own.
test('the bar of a section is a row above it, which wraps', () => {
  const bar = declared('.pe-section-controls');
  expect(bar).toMatch(/flex-wrap: wrap/);
  expect(bar).toMatch(/scroll-margin: \.5rem/);
  expect(bar).not.toMatch(/position:/);
  // The line above ties the row to the section below. The padding holds the 4px of the focus ring, which that section would paint over.
  expect(bar).toMatch(/padding: \.375rem; border-top: 1px solid/);
  // The gap is inside the wrapper, not a margin of the bar: a move scrolls to the wrapper, then to the bar with its scroll margin,
  // which has to end within the wrapper, or that second scroll pulls the view off the section.
  expect(declared('.pe-section')).toMatch(/padding-top: 1rem/);
  expect(bar).not.toMatch(/[ ;]margin(-top)?:/);
  // Room that was kept for a bar lying over its section.
  expect(declared('.pe-section')).not.toMatch(/min-height/);
});

// The word has the ground and the letters of the controls.
test('the label of the variant select has the text style of the bar', () => {
  expect(declared('.pe-section-controls label')).toContain('background: var(--admin-card-bg, #fff); color: var(--text-main); font: 600 .8rem/1 var(--font-family);');
});

// The site colours its labels and inputs for its own theme: the field of a link's target is in the admin's, and as large as the controls.
test('the target field of a link has the size, the colours and the focus ring of the controls', () => {
  expect(declared('.pe-link-target label')).toContain('background: var(--admin-card-bg, #fff); color: var(--text-main);');
  expect(declared('.pe-link-target input')).toMatch(/min-height: 24px/);
  // It adds nothing to the width of a column that is as wide as its content asks for: the input's own width would widen it.
  expect(declared('.pe-link-target')).toContain('contain: inline-size; width: 100%;');
  expect(declared('.pe-link-target input:focus-visible')).toMatch(/outline: 2px solid var\(--text-main\)/);
  // Its notes have a ground of their own, whatever the section behind them: neutral, and red for a mistake.
  expect(declared('.pe-link-target div span')).toContain('background: var(--admin-card-bg, #fff); color: var(--text-main);');
  expect(declared(".pe-link-target [role='alert'] span")).toContain('color: #b91c1c;');
});

// The places to add a section, and the library's buttons, are as large and as visibly focused as the other controls of the editor.
test.each(['.pe-insert button', '.pe-library-head button', '.pe-tile > button'])('%s has the size of the section controls', (button) => {
  expect(declared(button)).toMatch(/min-width: 24px; min-height: 24px/);
});

test.each(['.pe-insert button:focus-visible', '.pe-library-head button:focus-visible', '.pe-tile > button:focus-visible::after'])('%s draws a focus ring', (ring) => {
  expect(declared(ring)).toMatch(/outline: 2px solid var\(--text-main\)/);
});

// The site colours a paragraph for its own theme (styles/base.css `p`): light in dark mode, unreadable on the light dialog.
test.each(['.pe-library-head h2', '.pe-library-group > h3', '.pe-library-note'])("%s is in the admin's colour", (text) => {
  expect(declared(text)).toContain('color: var(--text-main);');
});

// styles/base.css zeroes every margin, the `margin: auto` that centres a modal dialog too.
test('the library is centred', () => {
  expect(declared('.pe-library')).toContain('margin: auto;');
});

// A tile of the library is a picture: what a section animates on the site stands still in it (WCAG 2.2.2).
test.each(['*', '*::before', '*::after'])('nothing in a tile of the library is animated (%s)', (part) => {
  expect(declared(`.pe-thumbnail ${part}`)).toContain('animation: none !important; transition: none !important;');
});

// After "Entfernen" in a list, also one by mouse, the focus goes to an item's controls or to a heading of the section.
test('what takes the focus inside a section of the preview shows a ring', () => {
  expect(declared(".pe-section [tabindex='-1']:focus")).toMatch(/outline: 2px solid var\(--text-main\)/);
});

test('the empty list shows its focus', () => {
  // After the last removal by mouse, :focus-visible would draw nothing.
  expect(declared('p.pe-empty:focus')).toMatch(/outline: 2px solid/);
});

// The focus stays on a button that has moved its section to an end: `opacity` on the button would fade its focus ring with it.
test('an end button of the section controls is dimmed without opacity, so its focus ring stays', () => {
  const end = parseRules(fs.readFileSync(path.join(__dirname, 'PageEditor.css'), 'utf8')).filter(
    ({ selector }) => selector.includes('.pe-section-controls') && selector.includes('aria-disabled'),
  );

  expect(end.length).toBeGreaterThan(0);
  expect(end.filter(({ body }) => /opacity/.test(body))).toEqual([]);
});
