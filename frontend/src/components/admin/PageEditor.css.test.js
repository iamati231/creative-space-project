const fs = require('fs');
const path = require('path');
const { parseRules } = require('../../utils/cssRules');

// The focus stays on a button that has moved its section to an end: `opacity` on the button would fade its focus ring with it.
test('an end button of the section controls is dimmed without opacity, so its focus ring stays', () => {
  const end = parseRules(fs.readFileSync(path.join(__dirname, 'PageEditor.css'), 'utf8')).filter(
    ({ selector }) => selector.includes('.pe-section-controls') && selector.includes('aria-disabled'),
  );

  expect(end.length).toBeGreaterThan(0);
  expect(end.filter(({ body }) => /opacity/.test(body))).toEqual([]);
});
