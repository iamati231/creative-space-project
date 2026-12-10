const fs = require('fs');
const path = require('path');
const { listSelectors } = require('../../utils/cssRules');

/**
 * The stylesheets of the admin are in the bundle of every page: the build puts all the stylesheets of the app into one file. A rule of
 * theirs styles an element of the public site as soon as it asks for nothing that only the admin has. That is how the primary button of
 * the hero got the width of the whole page (#35): AdminLogin.css had a bare `.btn-primary { width: 100% }` for the login screen; the
 * contact form had the same with `.form-group`, `.alert-error` and `.field-error`, and a heading with `.section-title`.
 *
 * So a selector of an admin sheet either asks for a class that no public stylesheet and no public component uses (`.pb-block-item`, `.lp-tab`),
 * or it has the root of its screen in front of it: `:where(.admin-layout)` or `:where(.admin-login-page)`, which adds no specificity, so the
 * admin looks as it did. This reads the names. admin-css-isolation.spec.ts asks the DOM of the public site the same question, which also
 * finds what no name says: a bare `button { ... }`, or a class that a component computes.
 *
 * shortcut: `:is(.a, .b)` and `:where(.a, .b)` with alternatives are not expanded: a selector with one admin-only class counts as kept to
 * the admin. None of the sheets has one; the DOM check would find it.
 */
const SRC = path.join(__dirname, '..', '..');

const filesUnder = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
const inAdmin = (file) => file.startsWith(__dirname + path.sep);

/** The class names that a selector asks for: those it excludes with :not(...) are not among them. */
const classesAsked = (selector) =>
  Array.from(selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '').matchAll(/\.(-?[_a-zA-Z][\w-]*)/g), (match) => match[1]);

const files = filesUnder(SRC);
const adminSheets = files.filter((file) => file.endsWith('.css') && inAdmin(file));

/** Every class name the public site has a use for: those of its stylesheets, and those written as a className in its components. */
const publicClasses = new Set();
for (const file of files.filter((f) => f.endsWith('.css') && !inAdmin(f))) {
  listSelectors(fs.readFileSync(file, 'utf8')).forEach((selector) => classesAsked(selector).forEach((name) => publicClasses.add(name)));
}
for (const file of files.filter((f) => /\.(tsx?|jsx?)$/.test(f) && !inAdmin(f) && !/\.test\.|__snapshots__/.test(f))) {
  for (const match of fs.readFileSync(file, 'utf8').matchAll(/className=(?:"([^"]*)"|\{\s*[`'"]([^`'"]*)[`'"])/g)) {
    (match[1] || match[2] || '').split(/\s+/).filter(Boolean).forEach((name) => publicClasses.add(name));
  }
}

/** A selector reaches the public site if every class it asks for is one the public site has (and so if it asks for none). */
const reachesPublicSite = (selector) => classesAsked(selector).every((name) => publicClasses.has(name));

describe('the stylesheets of the admin do not reach the public site', () => {
  it('has read the sheets, and the public class names that they once shared', () => {
    expect(adminSheets.length).toBeGreaterThan(10);
    for (const name of ['btn-primary', 'btn-secondary', 'form-group', 'section-title', 'alert-error', 'field-error']) {
      expect(publicClasses.has(name)).toBe(true);
    }
    const scoped = adminSheets.flatMap((file) => listSelectors(fs.readFileSync(file, 'utf8'))).filter((selector) => selector.startsWith(':where(.admin-'));
    expect(scoped.length).toBeGreaterThan(20);
  });

  it.each(adminSheets.map((file) => [path.basename(file), file]))('%s: every selector is kept to the admin', (name, file) => {
    const reaching = listSelectors(fs.readFileSync(file, 'utf8')).filter(reachesPublicSite);
    expect(reaching).toEqual([]);
  });
});
