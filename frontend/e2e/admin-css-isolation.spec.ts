import fs from 'fs';
import path from 'path';
import { expect, test, type Page } from '@playwright/test';
import { listSelectors } from '../src/utils/cssRules';
import { makeDeterministic, openSettled } from './support/stablePage';
import { openHeroes, PICTURE, VARIANTS } from './support/heroPage';

/**
 * The stylesheets of the admin (src/components/admin/*.css) are in the bundle of every page: the build puts all the stylesheets of the
 * app into one file. A rule of theirs that matches an element of the public site styles that element. That is how the primary button of
 * the hero got the width of the whole page (#35): AdminLogin.css had a bare `.btn-primary { width: 100% }`, for the login screen. The
 * same held for `.form-group` (contact form), `.section-title` and the `.btn-secondary` of the hero, in three more sheets.
 *
 * Every rule of an admin sheet whose class names the public site uses as well is now kept to its screen, `:where(.admin-layout)` or
 * `:where(.admin-login-page)` in front of it (which adds no specificity, so the admin looks as it did). This is the check that none
 * is left and none is added: the selectors of all the admin sheets, asked of the DOM of the public site in the states in which it has
 * the most on screen. The jsdom check next to the sheets (adminCssScope.test.js) finds the same by the names; this one by the elements.
 */
const ADMIN_CSS = path.join(process.cwd(), 'src', 'components', 'admin');

// What a rule says about the state of an element, not about which element it is: the probe asks which elements the rule is for.
const STATES = 'hover|focus|focus-visible|focus-within|active|visited|target|disabled|enabled|checked|invalid|valid|required|optional|read-only|placeholder-shown';

function probeSelector(selector: string): string | null {
  const kept = selector
    .replace(/:where\(([^()]*)\)/g, '$1') // `:where(.admin-layout) .x` is `.admin-layout .x`: it does not match the public site, and must stay so
    .replace(new RegExp(`:not\\(\\s*:(?:${STATES})\\s*\\)`, 'g'), '')
    .replace(/::?[\w-]*(?:before|after|first-line|first-letter|placeholder|selection|marker|backdrop)\b/g, '')
    .replace(new RegExp(`:(?:${STATES})\\b`, 'g'), '')
    .trim();
  return kept && !/[>+~,(]$/.test(kept) ? kept : null;
}

function adminSelectors(): Array<{ file: string; selector: string; probe: string }> {
  const found: Array<{ file: string; selector: string; probe: string }> = [];
  for (const file of fs.readdirSync(ADMIN_CSS).filter((name) => name.endsWith('.css'))) {
    for (const selector of listSelectors(fs.readFileSync(path.join(ADMIN_CSS, file), 'utf8'))) {
      const probe = probeSelector(selector);
      if (probe) found.push({ file, selector, probe });
    }
  }
  return found;
}

/** The elements of the page that a selector of an admin sheet matches, as "file: selector -> element". */
async function leaks(page: Page, state: string): Promise<string[]> {
  const all = adminSelectors();
  const matched = await page.evaluate((probes) => {
    const out: Array<[number, string]> = [];
    probes.forEach((probe, index) => {
      let nodes: Element[] = [];
      try {
        nodes = Array.from(document.querySelectorAll(probe));
      } catch {
        return; // not a selector that a browser can ask for
      }
      if (nodes.length) out.push([index, `${nodes[0].tagName.toLowerCase()}.${(nodes[0].getAttribute('class') || '').trim().split(/\s+/).join('.')}`]);
    });
    return out;
  }, all.map((entry) => entry.probe));
  return matched.map(([index, element]) => `${state}: ${all[index].file} "${all[index].selector}" styles ${element}`);
}

test.describe('the stylesheets of the admin do not reach the public site', () => {
  test('the selectors are read (a check that reads nothing proves nothing)', () => {
    const selectors = adminSelectors();
    expect(selectors.length).toBeGreaterThan(100);
    // the rules that did leak are still there, with their scope in front of them
    expect(selectors.some((entry) => /^:where\(\.admin-login-page\) \.btn-primary$/.test(entry.selector))).toBe(true);
    expect(selectors.some((entry) => /^:where\(\.admin-layout\) \.btn-secondary$/.test(entry.selector))).toBe(true);
  });

  test('the home page: wide, with the contact form shown with its mistakes, and narrow with the menu open', async ({ page, baseURL }) => {
    await makeDeterministic(page, baseURL!);
    await page.setViewportSize({ width: 1280, height: 900 });
    await openSettled(page, '/');
    const found = [...(await leaks(page, 'home, 1280px'))];

    // the form of the page with an error shown: a mistake is a state that has its own elements
    await page.locator('#contact form').first().evaluate((form) => (form as HTMLFormElement).requestSubmit());
    found.push(...(await leaks(page, 'home, contact form with its mistakes')));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => document.querySelector<HTMLElement>('.mobile-menu-btn')?.click());
    found.push(...(await leaks(page, 'home, 390px, menu open')));

    expect(found, 'a selector of an admin stylesheet matches an element of the public site').toEqual([]);
  });

  test('the four layouts of the hero, with and without a picture, as a page of the editor draws them', async ({ page, baseURL }) => {
    await openHeroes(
      page,
      baseURL!,
      VARIANTS.flatMap((variant) => [
        { variant, id: `with-${variant}`, picture: variant === 'default' ? undefined : PICTURE },
        { variant, id: `without-${variant}` },
      ]),
    );
    expect(await leaks(page, 'a page of heroes'), 'a selector of an admin stylesheet matches an element of the public site').toEqual([]);
  });

  test('the pages that are not the home page: a post that is not there, and a route that is not there', async ({ page, baseURL }) => {
    await makeDeterministic(page, baseURL!);
    const found: string[] = [];
    for (const [route, state] of [['/blog/does-not-exist', 'blog post that is not there'], ['/does-not-exist', 'unknown route']]) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      found.push(...(await leaks(page, state)));
    }
    expect(found, 'a selector of an admin stylesheet matches an element of the public site').toEqual([]);
  });
});
