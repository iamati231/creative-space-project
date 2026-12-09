const fs = require('fs');
const path = require('path');
const { findRuleBody } = require('../utils/cssRules');

const css = fs.readFileSync(path.join(__dirname, '..', 'App.css'), 'utf8');

// aos.css hides every [data-aos] element until AOS.init() has seen it, and a preview never calls AOS.init (it would touch the
// page the preview sits in). Without this rule a preview shows empty sections.
test('the preview root shows every animated element and lets it be clicked', () => {
  const body = findRuleBody(css, '.page-preview [data-aos]');
  expect(body).toMatch(/opacity:\s*1\s*!important/);
  expect(body).toMatch(/transform:\s*none\s*!important/);
  expect(body).toMatch(/pointer-events:\s*auto\s*!important/);
});
