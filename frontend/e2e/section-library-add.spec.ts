/**
 * #47: sections added from the library of the page editor to a STANDARD page, saved as a draft and published, all through the real UI:
 * one of them typed into, and then every one the library offers, which the backend has to take and the site to draw. The sections are
 * drawn by the mirror route (`/?mirror=<slug>`), and by the page's own route `/<slug>` (#131), where a visitor finds them. Pages are
 * created through the API and every page put back after each test, as in section-reorder.spec.ts, with which it shares one login
 * (support/adminToken.ts). Desktop only (playwright.config.ts): it writes pages.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { adminToken } from './support/adminToken';

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const SLUG = 'e2e-section-library';
const HERO = { id: 'hero', type: 'hero', variant: 'default', visible: true, anchor: 'hero', content: { title: 'Der Held' } };

let token = '';
let baseline = '';

const auth = () => ({ Authorization: `Bearer ${token}` });
const asJson = () => ({ ...auth(), 'Content-Type': 'application/json' });

const addButtons = (page: Page) => page.getByRole('button', { name: /^Section hinzufügen (am Anfang|nach Section \d+)$/ });
const library = (page: Page) => page.getByRole('dialog', { name: 'Section hinzufügen' });
const tile = (page: Page, name: string) => library(page).getByRole('button', { name, exact: true });
const handle = (page: Page, place: number) => page.getByRole('button', { name: `Section ${place} verschieben`, exact: true });

/** A new page of `sections`, open in the editor. */
async function openEditor(page: Page, request: APIRequestContext, sections: object[]): Promise<number> {
  const created = await request.post('/api/admin/pages', {
    headers: asJson(),
    data: { slug: SLUG, title: 'E2E Bibliothek', type: 'STANDARD', home: false, navVisible: false, content: sections },
  });
  expect(created.ok(), `create: ${created.status()} ${await created.text()}`).toBeTruthy();
  const id: number = (await created.json()).data.id;
  await page.goto(`/admin/pages/${id}`);
  // One place to add a section before the first, and one after each.
  await expect(addButtons(page)).toHaveCount(sections.length + 1);
  return id;
}

/** Saves the draft and publishes it in the editor, and gives back the sections the public API then serves. */
async function saveAndPublish(page: Page, request: APIRequestContext, id: number) {
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith(`/api/admin/pages/${id}/draft`));
  await page.getByRole('button', { name: 'Entwurf speichern' }).click();
  const draft = await saved;
  expect(draft.status(), `save the draft: ${await draft.text()}`).toBe(200);
  // A saved draft is not public.
  expect((await request.get(`/api/pages/${SLUG}`)).status()).toBe(404);

  const published = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/api/admin/pages/${id}/publish`));
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  const answer = await published;
  expect(answer.status(), `publish: ${await answer.text()}`).toBe(200);

  const direct = await request.get(`/api/pages/${SLUG}`);
  expect(direct.ok(), `GET /api/pages/${SLUG}: ${direct.status()}`).toBeTruthy();
  return (await direct.json()).data.content;
}

test.describe('Admin: adding sections from the library (#47)', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');
  // Serial: a failed test does not start a new worker for the rest, which would log in again.
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ browser, request }) => {
    token = await adminToken(browser);
    const exported = await request.get('/api/admin/pages/export', { headers: auth() });
    expect(exported.ok(), `snapshot of the pages: ${exported.status()}`).toBeTruthy();
    baseline = await exported.text();
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('admin_token', value), token);
  });

  // A hook, not the end of a test: it runs when the test failed or timed out, too.
  test.afterEach(async ({ request }) => {
    if (!baseline) return;
    const restored = await request.post('/api/admin/pages/import?mode=REPLACE', { headers: asJson(), data: baseline });
    expect(restored.ok(), `putting the pages back: ${restored.status()} ${await restored.text()}`).toBeTruthy();
  });

  test('a testimonials section, added after the hero and typed into, is a draft until it is published', async ({ page, request }) => {
    const id = await openEditor(page, request, [HERO]);
    const after = page.getByRole('button', { name: 'Section hinzufügen nach Section 1', exact: true });

    // The library takes the focus; Escape closes it and the focus is back where it was.
    await after.click();
    await expect(library(page).getByRole('button', { name: 'Schließen' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(library(page)).toBeHidden();
    await expect(after).toBeFocused();

    await page.keyboard.press('Enter');
    // Tab goes from tile to tile: the pictures, the contact form in one of them included, are inert.
    await tile(page, 'Blog – featured').focus();
    await page.keyboard.press('Tab');
    await expect(tile(page, 'Kontakt – default')).toBeFocused();
    // The pictures of the tiles load under the site's Content-Security-Policy, and nothing in the library moves.
    const picture = library(page).locator('img[src="/placeholder.svg"]').first();
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect(await library(page).evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    await tile(page, 'Kundenstimmen – grid').click();

    await expect(library(page)).toBeHidden();
    await expect(page.locator('.pe-announcer')).toHaveText('Section an Position 2 von 2 eingefügt.');
    await expect(handle(page, 2)).toBeFocused();
    await expect(handle(page, 2)).toBeInViewport();
    // A draft only: nothing is published.
    expect((await request.get(`/api/pages/${SLUG}`)).status()).toBe(404);

    await page.locator('.pe-section').nth(1).getByRole('textbox', { name: 'Autor' }).first().click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Erika Beispiel');
    await page.getByRole('heading', { name: 'Inhalt', exact: true }).click(); // blur

    const content = await saveAndPublish(page, request, id);
    expect(content).toHaveLength(2);
    expect(content[0]).toEqual(HERO);
    expect(content[1]).toMatchObject({ type: 'testimonials', variant: 'grid', visible: true, anchor: 'testimonials' });
    expect(content[1].content.items[0].author).toBe('Erika Beispiel');
  });

  test('every section the library offers, added at once, is taken by the backend and drawn by the site', async ({ browser, page, request }) => {
    test.setTimeout(180_000);
    const id = await openEditor(page, request, []);
    await addButtons(page).click();
    const tiles = library(page).getByRole('button', { name: / – / });
    await expect(tiles).toHaveCount(33);
    // Contact once: with the first, its tiles are gone (the form has element ids of its own).
    const names = (await tiles.allTextContents()).filter((name) => !name.startsWith('Kontakt') || name === 'Kontakt – default');
    await page.keyboard.press('Escape');

    for (const [index, name] of names.entries()) {
      await addButtons(page).last().click();
      await tile(page, name).click();
      await expect(page.locator('.pe-announcer')).toHaveText(`Section an Position ${index + 1} von ${index + 1} eingefügt.`);
    }
    await addButtons(page).last().click();
    await expect(library(page)).toContainText('Kontakt: Die Seite hat schon ein Kontaktformular.');
    await expect(tiles).toHaveCount(30);
    await page.keyboard.press('Escape');

    const content = await saveAndPublish(page, request, id);
    expect(content).toHaveLength(31);

    // As a visitor: of the mirror, and of the page's own address (#131).
    for (const url of [`/?mirror=${SLUG}`, `/${SLUG}`]) {
      const site = await browser.newPage();
      const errors: string[] = [];
      site.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      site.on('pageerror', (error) => errors.push(String(error)));
      await site.goto(url);
      for (const { anchor } of content) await expect(site.locator(`[id="${anchor}"]`), url).toHaveCount(1);
      await site.waitForLoadState('networkidle');
      // The new "Über uns" has no picture: no empty box takes its place.
      await expect(site.locator('.about-image img:not([src]):visible'), url).toHaveCount(0);
      const ids = await site.evaluate(() => Array.from(document.querySelectorAll('[id]'), (el) => el.id));
      expect(ids.filter((one, i) => ids.indexOf(one) !== i), url).toEqual([]);
      expect(errors, url).toEqual([]);
      await site.close();
    }
  });
});
