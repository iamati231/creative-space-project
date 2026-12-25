const fs = require('fs');
const path = require('path');
const { parseRules } = require('../../utils/cssRules');

/** The declarations of every rule that names `selector`. */
const declared = (selector) =>
  parseRules(fs.readFileSync(path.join(__dirname, 'PageEditor.css'), 'utf8'))
    .filter((rule) => rule.selector.split(',').some((part) => part.trim() === `:where(.admin-layout) ${selector}`))
    .map((rule) => rule.body)
    .join(' ');

test('the select of the section controls has the size and the focus ring of their buttons, and the bar wraps', () => {
  expect(declared('.pe-section-controls select')).toMatch(/min-width: 24px; min-height: 24px/);
  expect(declared('.pe-section-controls select:focus-visible')).toMatch(/outline: 2px solid/);
  expect(declared('.pe-section-controls')).toMatch(/flex-wrap: wrap;.*max-width: calc\(100% - 1rem\)/);
});

// The word lies over the section as the controls do, so it has their ground and their letters.
test('the label of the variant select has the text style of the bar', () => {
  expect(declared('.pe-section-controls label')).toContain('background: var(--admin-card-bg, #fff); color: var(--text-main); font: 600 .8rem/1 var(--font-family);');
});

test('a section without height keeps its bar off the next one, and the empty list shows its focus', () => {
  expect(declared('.pe-section')).toMatch(/min-height: 2\.5rem/);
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
