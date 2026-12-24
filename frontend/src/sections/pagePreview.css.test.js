const fs = require('fs');
const path = require('path');
const { findRuleBody, parseRules } = require('../utils/cssRules');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const css = read('App.css');

// The admin layout overrides theme tokens for itself: a preview that does not take one back shows the admin's colour or font.
test('the preview takes back every theme token the admin layout overrides, in light and dark', () => {
  const theme = read('styles', 'theme.css');
  const names = (body) => Array.from(body.matchAll(/(--[\w-]+)\s*:/g), (match) => match[1]);
  // --font-size-base is read by `html` alone, which is outside the admin layout.
  const overridden = names(findRuleBody(read('components', 'admin', 'AdminLayout.css'), '.admin-layout'))
    .filter((name) => name !== '--font-size-base' && names(theme).includes(name));
  expect(overridden).toContain('--text-color');
  for (const mode of ['light', 'dark']) {
    const given = parseRules(theme)
      .filter(({ selector }) => selector.split(',').some((part) => ['.page-preview', `[data-theme='${mode}'] .page-preview`].includes(part.trim())))
      .flatMap(({ body }) => names(body));
    expect(overridden.filter((name) => !given.includes(name))).toEqual([]);
  }
  for (const own of ['font-family: var(--font-family)', 'color: var(--text-color)', 'background: var(--bg-color)']) {
    expect(findRuleBody(theme, '.page-preview')).toContain(own);
  }
});

// aos.css hides every [data-aos] element until AOS.init() has seen it, and a preview never calls AOS.init (it would touch the
// page the preview sits in). Without this rule a preview shows empty sections.
test('the preview root shows every animated element and lets it be clicked', () => {
  const body = findRuleBody(css, '.page-preview [data-aos]');
  expect(body).toMatch(/opacity:\s*1\s*!important/);
  expect(body).toMatch(/transform:\s*none\s*!important/);
  expect(body).toMatch(/pointer-events:\s*auto\s*!important/);
});
