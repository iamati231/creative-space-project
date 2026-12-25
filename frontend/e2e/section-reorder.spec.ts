/**
 * #47: the sections of a STANDARD page, moved in the preview of the page editor by keyboard, by their buttons and with the mouse, saved
 * as a draft and published, all through the real UI. The page is created through the API and every page put back after each test, as in
 * section-editor-inline.spec.ts, with which it shares one login through the UI (support/adminToken.ts). Desktop only
 * (playwright.config.ts): it writes pages.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { adminToken } from './support/adminToken';

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const SLUG = 'e2e-section-reorder';
const section = (id: string, type: string, content: object, variant = 'default') => ({ id, type, variant, visible: true, anchor: id, content });
type Section = ReturnType<typeof section>;
const HERO = section('hero', 'hero', { title: 'Der Held', subtitle: 'Füllt den Bildschirm' });
const ABOUT = section('about', 'about', { sectionTitle: 'Über uns', heading: 'Wer wir sind', paragraphs: ['Ein Absatz.'] });
const CTA = section('cta', 'cta', { heading: 'Jetzt anfragen', text: 'Ein kurzer Aufruf' });
const TEXT = section('text', 'rich-text', { sectionTitle: 'Ein Text', content: 'Noch ein Absatz.' });
const FAQ = section('faq', 'faq', { sectionTitle: 'Fragen', items: [{ question: 'Eins?', answer: 'Ja.' }, { question: 'Zwei?', answer: 'Nein.' }] }, 'accordion');
// The hero is as tall as the screen: a page of several screens.
const LONG = [CTA, HERO, TEXT, FAQ, ABOUT];
// Rich text that runs on: taller than the screen.
const TALL = section('tall', 'rich-text', { sectionTitle: 'Viel Text', content: 'Noch ein Satz. '.repeat(300) });

let token = '';
let baseline = '';

const auth = () => ({ Authorization: `Bearer ${token}` });
const asJson = () => ({ ...auth(), 'Content-Type': 'application/json' });

const handle = (page: Page, place: number) => page.getByRole('button', { name: `Section ${place} verschieben`, exact: true });
const button = (page: Page, place: number, direction: 'oben' | 'unten') =>
  page.getByRole('button', { name: `Section ${place} nach ${direction} verschieben`, exact: true });
// What dnd-kit reads out during a drag, by keyboard or with the mouse.
const dragSays = (page: Page) => page.locator('[id^="DndLiveRegion"]');
const at = (place: number, of: number) => `Section an Position ${place} von ${of}`;
/** How much of a section is off the screen that could be on it: nothing, once all of it is in view or it fills the screen. */
const unseen = (shown: Locator) =>
  shown.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return Math.min(box.height, innerHeight) - (Math.min(box.bottom, innerHeight) - Math.max(box.top, 0));
  });

/**
 * One key of a keyboard drag and what is read out for it. Then a pause, as a person makes: dnd-kit is ready for the next key only some
 * milliseconds after it has spoken (it listens after a tick, and measures the sections after that).
 */
async function press(page: Page, key: string, words: string) {
  await page.keyboard.press(key);
  await expect(dragSays(page)).toHaveText(words);
  await page.waitForTimeout(100);
}

/** The mouse button up, and what is read out. dnd-kit swallows clicks until 50 ms after a drop, which no person is quick enough to meet. */
async function drop(page: Page, words: string) {
  await page.mouse.up();
  await expect(dragSays(page)).toHaveText(words);
  await page.waitForTimeout(100);
}

/** A new page of `sections`, open in the editor. */
async function openEditor(page: Page, request: APIRequestContext, sections: Section[]): Promise<number> {
  const created = await request.post('/api/admin/pages', {
    headers: asJson(),
    data: { slug: SLUG, title: 'E2E Reihenfolge', type: 'STANDARD', home: false, navVisible: false, content: sections },
  });
  expect(created.ok(), `create: ${created.status()} ${await created.text()}`).toBeTruthy();
  const id: number = (await created.json()).data.id;
  await page.goto(`/admin/pages/${id}`);
  await expect(handle(page, sections.length)).toBeVisible();
  // A web font that arrives during a drag changes heights dnd-kit has already measured. The theme asks for the font's stylesheet only
  // once the branding is in, so `fonts.ready` alone can come before the font is known at all.
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  return id;
}

/** Saves the draft and publishes it in the editor: both the draft and the public page hold `sections`, in this order and unchanged. */
async function saveAndPublish(page: Page, request: APIRequestContext, id: number, sections: Section[]) {
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith(`/api/admin/pages/${id}/draft`));
  await page.getByRole('button', { name: 'Entwurf speichern' }).click();
  const draft = await saved;
  expect(draft.status(), 'save the draft').toBe(200);
  expect((await draft.json()).data.draft.content).toEqual(sections);

  const published = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/api/admin/pages/${id}/publish`));
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  expect((await published).status(), 'publish').toBe(200);

  const direct = await request.get(`/api/pages/${SLUG}`);
  expect(direct.ok(), `GET /api/pages/${SLUG}: ${direct.status()}`).toBeTruthy();
  expect((await direct.json()).data.content).toEqual(sections);
}

test.describe('Admin: reordering the sections of a page (#47)', () => {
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

  test('keyboard: the first section one place down, draft to publish', async ({ page, request }) => {
    const id = await openEditor(page, request, [HERO, ABOUT]);
    await handle(page, 1).focus();
    await press(page, 'Space', `${at(1, 2)} aufgenommen.`);
    await press(page, 'ArrowDown', at(2, 2));
    await press(page, 'Space', `${at(2, 2)} abgelegt.`);
    await saveAndPublish(page, request, id, [ABOUT, HERO]);
  });

  test('keyboard: three places, past a section as tall as the screen', async ({ page, request }) => {
    const id = await openEditor(page, request, LONG);
    // What makes this a test of scrolling: the hero fills the screen, and the page is several screens long.
    const screen = await page.evaluate(() => ({ height: innerHeight, page: document.documentElement.scrollHeight }));
    expect((await page.locator('section#hero').boundingBox())!.height).toBeGreaterThanOrEqual(screen.height);
    expect(screen.page).toBeGreaterThan(3 * screen.height);

    await handle(page, 1).focus();
    await press(page, 'Space', `${at(1, 5)} aufgenommen.`);
    const start = await page.evaluate(() => scrollY);
    await press(page, 'ArrowDown', at(2, 5));
    await press(page, 'ArrowDown', at(3, 5));
    await press(page, 'ArrowDown', at(4, 5));
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(start + screen.height);

    // The drop leaves the section where the drag showed it, with the focus on its handle: the page does not jump.
    const dragged = page.locator('.pe-section').filter({ has: page.locator('section#cta') });
    await dragged.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished))); // it eases into place
    const shown = (await dragged.boundingBox())!.y;
    await press(page, 'Space', `${at(4, 5)} abgelegt.`);
    await expect(handle(page, 4)).toBeFocused();
    expect(Math.abs((await dragged.boundingBox())!.y - shown)).toBeLessThan(2);
    await saveAndPublish(page, request, id, [HERO, TEXT, FAQ, CTA, ABOUT]);
  });

  test('buttons: two places down, then another section up, the focus and the view going with each', async ({ page, request }) => {
    const id = await openEditor(page, request, [ABOUT, CTA, TALL]);
    const says = page.locator('.pe-announcer');
    const drawn = (anchor: string) => page.locator('.pe-section').filter({ has: page.locator(`section#${anchor}`) });
    expect((await drawn('tall').boundingBox())!.height).toBeGreaterThan(page.viewportSize()!.height);
    await button(page, 1, 'unten').click();
    await expect(says).toHaveText(at(2, 3));
    await button(page, 2, 'unten').click();
    await expect(says).toHaveText(at(3, 3));

    await expect(drawn('about').getByRole('button', { name: 'Section 3 nach unten verschieben' })).toBeFocused();
    expect(await unseen(drawn('about'))).toBeLessThan(2);

    // Pressed at the top of the screen, a section taller than it lands above it: the view follows to its top, where the button is.
    const up = button(page, 2, 'oben');
    await up.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await up.click();
    await expect(says).toHaveText(at(1, 3));
    const pressed = drawn('tall').getByRole('button', { name: 'Section 1 nach oben verschieben' });
    await expect(pressed).toBeFocused();
    await expect(pressed).toBeInViewport({ ratio: 1 });
    expect(await unseen(drawn('tall'))).toBeLessThan(2);
    await saveAndPublish(page, request, id, [TALL, CTA, ABOUT]);
  });

  test('mouse: the handle dragged two places down', async ({ page, request }) => {
    // All three sections on screen, so that nothing scrolls during the drag.
    await page.setViewportSize({ width: 1280, height: 3000 });
    const id = await openEditor(page, request, [CTA, TEXT, ABOUT]);
    const centre = async (sectionId: string) => {
      const box = (await page.locator('.pe-section').filter({ has: page.locator(`section#${sectionId}`) }).boundingBox())!;
      return box.y + box.height / 2;
    };
    // The place is chosen by the centre of the dragged section, not by the pointer.
    const down = (await centre('about')) - (await centre('cta'));
    const grip = (await handle(page, 1).boundingBox())!;
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + down, { steps: 20 });
    await expect(dragSays(page)).toHaveText(at(3, 3));
    await drop(page, `${at(3, 3)} abgelegt.`);
    await saveAndPublish(page, request, id, [TEXT, ABOUT, CTA]);
  });

  test('mouse: a drag held at the bottom of the screen scrolls on to the last place', async ({ page, request }) => {
    const id = await openEditor(page, request, LONG);
    await handle(page, 1).hover();
    const grip = (await handle(page, 1).boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2, page.viewportSize()!.height - 5, { steps: 10 });
    // Within the expect's five seconds: the page scrolls by itself, a screen or two a second.
    await expect(dragSays(page)).toHaveText(at(5, 5));
    await drop(page, `${at(5, 5)} abgelegt.`);
    await saveAndPublish(page, request, id, [HERO, TEXT, FAQ, ABOUT, CTA]);
  });

  test('keyboard: arrows pressed as fast as a held key repeats count one place each', async ({ page, request }) => {
    const id = await openEditor(page, request, LONG);
    await handle(page, 5).focus();
    await page.waitForTimeout(1000); // any scroll to the handle is over: the arrows alone are looked at
    await press(page, 'Space', `${at(5, 5)} aufgenommen.`);
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(33); // a held key repeats about this often, and nothing here waits for the page
    }
    await expect(dragSays(page)).toHaveText(at(2, 5));
    await press(page, 'Space', `${at(2, 5)} abgelegt.`);
    await saveAndPublish(page, request, id, [CTA, ABOUT, HERO, TEXT, FAQ]);
  });

  test('keyboard: Space right after the Tab to a handle picks the section up where it is', async ({ page, request }) => {
    await openEditor(page, request, LONG);
    // The control before the first handle, focused without scrolling to it.
    await page.getByRole('button', { name: 'Section hinzufügen am Anfang' }).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    // Off screen, so that the Tab to it scrolls.
    await expect(handle(page, 1)).not.toBeInViewport();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(handle(page, 1)).toBeFocused();
    // Nothing to wait for: a scroll that was still running would by now have carried the section along.
    await page.waitForTimeout(1000);
    await expect(dragSays(page)).toHaveText(`${at(1, 5)} aufgenommen.`);
    await page.keyboard.press('Escape');
  });
});
