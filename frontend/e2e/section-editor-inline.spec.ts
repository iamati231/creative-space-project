/**
 * #47: the texts of a STANDARD page's section, typed into the preview of the page editor, saved as a draft and published, all
 * through the real UI. The page is created through the API and every page put back afterwards, as in blog-post-authoring.spec.ts.
 * One login, through the UI, shared with section-reorder.spec.ts (support/adminToken.ts); its token serves the API calls too.
 * Desktop only (playwright.config.ts): it writes pages.
 */
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { adminToken } from './support/adminToken';

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const SLUG = 'e2e-section-editor-inline';
// The link of the button leads out of the editor: a click into its label must not follow it.
const HERO = {
  id: 'hero', type: 'hero', variant: 'default', visible: true, anchor: 'hero',
  content: { title: 'Alter Titel', subtitle: 'Bleibt stehen', buttons: { primary: { label: 'Alter Button', href: '/e2e-nirgendwo' } } },
};
// Its grid is at least 300px a column: wider than the preview on the narrowest phone.
const SERVICES = {
  id: 'services', type: 'services', variant: 'default', visible: true, anchor: 'services',
  content: { sectionTitle: 'Leistungen', items: [{ icon: 'fas fa-star', title: 'Erste Leistung', text: 'Beschreibung' }] },
};

// Both lay their button out in a column that is as wide as its content asks for.
const BUTTON = { label: 'Weiter', href: '#contact' };
const ABOUT = { id: 'about', type: 'about', variant: 'default', visible: true, anchor: 'about', content: { sectionTitle: 'Titel', button: BUTTON } };
const CTA = { id: 'cta', type: 'cta', variant: 'default', visible: true, anchor: 'cta', content: { heading: 'Titel', button: BUTTON } };

let auth: Record<string, string>;
let baseline = '';

const asJson = () => ({ ...auth, 'Content-Type': 'application/json' });

// Wholly on the screen with nothing over it, looked at in one go: "saved" does not stay. Both ends too: on a desktop the
// admin's sidebar is fixed on the left.
const onScreen = (page: Page, selector: string) => () => page.evaluate((s) => {
  const node = document.querySelector(s);
  if (!node) return false;
  const box = node.getBoundingClientRect();
  return box.top >= 0 && box.bottom <= window.innerHeight
    && [box.left + 4, box.x + box.width / 2, box.right - 4]
      .every((x) => node.contains(document.elementFromPoint(x, box.y + box.height / 2)));
}, selector);

test.describe('Admin: editing the sections of a page in place (#47)', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  // A hook, not the end of the test: it runs when the test failed or timed out, too.
  test.afterEach(async ({ request }) => {
    if (!baseline) return;
    const restored = await request.post('/api/admin/pages/import?mode=REPLACE', { headers: asJson(), data: baseline });
    expect(restored.ok(), `putting the pages back: ${restored.status()} ${await restored.text()}`).toBeTruthy();
  });

  /** A new page with these sections, open in the editor. */
  async function openNewPage(browser: Browser, page: Page, request: APIRequestContext, content: unknown[]): Promise<number> {
    const token = await adminToken(browser);
    await page.addInitScript((value) => localStorage.setItem('admin_token', value), token);
    auth = { Authorization: `Bearer ${token}` };

    const exported = await request.get('/api/admin/pages/export', { headers: auth });
    expect(exported.ok(), `snapshot of the pages: ${exported.status()}`).toBeTruthy();
    baseline = await exported.text();
    const created = await request.post('/api/admin/pages', {
      headers: asJson(),
      data: { slug: SLUG, title: 'E2E Inline', type: 'STANDARD', home: false, navVisible: false, content },
    });
    expect(created.ok(), `create: ${created.status()} ${await created.text()}`).toBeTruthy();
    const pageId = (await created.json()).data.id;
    await page.goto(`/admin/pages/${pageId}`);
    return pageId;
  }

  // #128: up to 700px the action buttons are at the very bottom, far below the top of the page, where the messages were.
  test('on a phone the messages of saving and publishing are on the screen and cover no button', async ({ browser, page, request }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await openNewPage(browser, page, request, [HERO]);

    await page.getByPlaceholder('Seitentitel').fill('Nicht gespeichert');
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect.poll(onScreen(page, '.pe-error'), { message: 'why nothing was published is on the screen' }).toBe(true);
    // The messages' box is no bigger than what is seen of it: an unseen strip would swallow taps.
    expect((await page.locator('.pe-notices').boundingBox())!.height, 'no unseen strip under the reason')
      .toBeCloseTo((await page.locator('.pe-error').boundingBox())!.height, 0);
    // Back through the page by keyboard: nothing that takes the focus is wholly under the reason (WCAG 2.4.11).
    const buried: string[] = [];
    let atTopBar = false;
    for (let i = 0; i < 100 && !atTopBar; i++) {
      await page.keyboard.press('Shift+Tab');
      const focused = await page.evaluate(() => {
        const el = document.activeElement!;
        const box = el.getBoundingClientRect();
        const notices = document.querySelector('.pe-notices')!;
        const under = [[0.5, 0.5], [0.03, 0.1], [0.97, 0.1], [0.03, 0.9], [0.97, 0.9]]
          .every(([x, y]) => notices.contains(document.elementFromPoint(box.x + box.width * x, box.y + box.height * y)));
        return { buried: under && !notices.contains(el) ? el.outerHTML.slice(0, 80) : '', atTopBar: !!el.closest('.admin-topbar') };
      });
      if (focused.buried) buried.push(focused.buried);
      atTopBar = focused.atTopBar;
    }
    expect(atTopBar, 'the keyboard got back to the top bar').toBe(true);
    expect(buried, 'focused and wholly under the reason').toEqual([]);
    // Back at the top the reason is still there, and the menu button is free. A trial click waits for whatever covers it.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Menü umschalten' }).click({ trial: true });

    await page.getByRole('button', { name: 'Entwurf speichern' }).click();
    await expect.poll(onScreen(page, '.pe-message'), { message: '"saved" is on the screen' }).toBe(true);

    // A long reason from the server, on the narrowest phone: paths wrap, the rest scrolls inside, the close button stays in view.
    await page.setViewportSize({ width: 320, height: 568 });
    const message = 'verletzt: ' + '/0/content/buttons/primary/href: Zeichen nicht erlaubt; '.repeat(10);
    await page.route('**/api/admin/pages/*/draft', (route) => route.fulfill({ status: 400, json: { success: false, message } }));
    await page.getByRole('button', { name: 'Entwurf speichern' }).click();
    await expect(page.getByRole('alert')).toContainText('verletzt');
    await expect(page.getByRole('button', { name: 'Meldung schließen' })).toBeInViewport({ ratio: 1 });
    expect((await page.locator('.pe-notices').boundingBox())!.height, 'the messages leave most of the screen free').toBeLessThanOrEqual(168);
  });

  // The buttons to restore are at the end of the editor, the message was at its top: above the screen on a desktop too.
  test('on a desktop the message of a restored revision is on the screen', async ({ browser, page, request }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openNewPage(browser, page, request, [HERO]);
    page.on('dialog', (dialog) => dialog.accept()); // a confirm() is cancelled otherwise
    await page.locator('.pe-revisions-head button').click();
    await page.locator('.pe-revisions').getByRole('button', { name: 'Wiederherstellen' }).click();
    await expect(page.locator('.pe-message')).toContainText('Revision wiederhergestellt');
    expect(await page.evaluate(() => window.scrollY), 'the top of the page is off the screen').toBeGreaterThan(720);
    await expect.poll(onScreen(page, '.pe-message'), { message: '"restored" is on the screen' }).toBe(true);
  });

  // From 701px the actions are a column of their own, at the top right of the editor: no message lies on save or publish.
  test('on a desktop a message covers none of the actions', async ({ browser, page, request }) => {
    await openNewPage(browser, page, request, [HERO]);
    const save = '.pe-actions .pe-btn--primary';
    const publish = '.pe-actions .pe-btn--success';
    const free = async () => [await onScreen(page, save)(), await onScreen(page, publish)()];
    // 701: the narrowest two columns. 1025: the narrowest with the admin's sidebar fixed.
    for (const width of [701, 1025, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      await page.getByPlaceholder('Seitentitel').fill(`Nicht gespeichert ${width}`);
      await page.locator(save).evaluate((b) => window.scrollTo(0, window.scrollY + b.getBoundingClientRect().top - 8));
      // Clicked by script, as a click of the mouse would scroll first.
      await page.locator(publish).evaluate((b: HTMLElement) => b.click());
      await expect.poll(onScreen(page, '.pe-error'), { message: `${width}px: why nothing was published` }).toBe(true);
      expect(await free(), `${width}px: save and publish under the reason`).toEqual([true, true]);
      await page.locator(save).evaluate((b: HTMLElement) => b.click());
      await expect.poll(onScreen(page, '.pe-message'), { message: `${width}px: "saved"` }).toBe(true);
      expect(await free(), `${width}px: save and publish under "saved"`).toEqual([true, true]);
    }
  });

  // App.css pads every <section> up to 576px by 60px above and below and nothing at the sides, the editor's cards among them.
  test('on a phone the headings of the cards are off their edges', async ({ browser, page, request }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await openNewPage(browser, page, request, [HERO]);
    await expect(page.getByRole('heading', { name: 'Revisionshistorie' })).toBeVisible();
    const cards = await page.locator('.pe-card').evaluateAll((nodes) => nodes.map((card) => {
      const heading = card.querySelector('h2')!;
      const box = card.getBoundingClientRect();
      const text = heading.getBoundingClientRect();
      return { heading: heading.textContent, left: text.left - box.left, top: text.top - box.top };
    }));
    expect(cards.length).toBeGreaterThanOrEqual(5);
    expect(cards.filter((card) => card.left < 16 || card.top > 32), 'on the side edge or far below the top one').toEqual([]);
  });

  // The narrowest phone, with the longest state badge, the revision list open and a section too wide for the preview. The
  // admin scrolls sideways inside .admin-main, so the document's own width does not show it.
  test('at 320px nothing of the editor is cut off at the side', async ({ browser, page, request }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openNewPage(browser, page, request, [HERO, SERVICES]);
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(page.locator('.pe-message')).toContainText('veröffentlicht');
    await page.getByRole('button', { name: 'Entwurf speichern' }).click();
    await expect(page.locator('.pe-state-badge')).toHaveText('Veröffentl. + Entwurf');
    await page.locator('.pe-revisions-head button').click();
    await page.evaluate(() => window.scrollTo(0, 0));
    // By its title: the icon's glyph is part of the button's name.
    await expect.soft(page.getByTitle('Vorschau öffnen')).toBeInViewport({ ratio: 1 });
    expect(await page.locator('.admin-main').evaluate((main) => main.scrollWidth - main.clientWidth), 'sideways').toBe(0);
    // Nor the field of a link's target (#125), which the preview would clip without scrolling the editor.
    const target = page.getByRole('textbox', { name: 'Ziel: Erster Button' });
    await target.scrollIntoViewIfNeeded();
    await expect(target).toBeInViewport({ ratio: 1 });
  });

  // A field with a width of its own would widen such a column (#125), and the preview clips what sticks out.
  test('on a phone the target fields do not stick out of their sections', async ({ browser, page, request }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await openNewPage(browser, page, request, [ABOUT, CTA]);
    const fields = page.getByRole('textbox', { name: 'Ziel: Button' });
    await expect(fields).toHaveCount(2);
    const out = (field: number) => fields.nth(field).evaluate((input) => Math.max(0,
      Math.round(input.closest('label')!.getBoundingClientRect().right - input.closest('.pe-section')!.getBoundingClientRect().right)));
    expect([await out(0), await out(1)], '390px').toEqual([0, 0]);
    // Über uns is wider than the preview at 320px without the field, too.
    await page.setViewportSize({ width: 320, height: 568 });
    await expect.poll(() => out(1), { message: '320px' }).toBe(0);
  });

  test('type into the hero, save the draft, publish: the public page has the new texts', async ({ browser, page, request }) => {
    const pageId = await openNewPage(browser, page, request, [HERO]);

    const heading = page.getByRole('heading', { name: 'Inhalt', exact: true });
    const card = page.locator('section.pe-card').filter({ has: heading });
    const title = card.getByRole('textbox', { name: 'Titel', exact: true });
    await title.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Neuer Titel');
    await heading.click(); // blur
    await expect(title).toHaveText('Neuer Titel');

    // The target of the button has a field of its own below it (#125). Typed key by key: every key redraws the preview.
    const target = card.getByRole('textbox', { name: 'Ziel: Erster Button' });
    await target.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('/e2e-woanders');
    await expect(target).toBeFocused();
    await expect(target).toHaveValue('/e2e-woanders');

    // A text inside a link: the click edits it. And it is saved with the caret still in it, as a user would.
    const label = card.getByRole('textbox', { name: 'Erster Button', exact: true });
    const editorUrl = page.url();
    await label.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Neuer Button');
    await expect(label).toBeFocused();
    await expect(page).toHaveURL(editorUrl);

    const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith(`/api/admin/pages/${pageId}/draft`));
    await page.getByRole('button', { name: 'Entwurf speichern' }).click();
    expect((await saved).status(), 'save the draft').toBe(200);

    const published = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/api/admin/pages/${pageId}/publish`));
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    expect((await published).status(), 'publish').toBe(200);

    const direct = await request.get(`/api/pages/${SLUG}`);
    expect(direct.ok(), `GET /api/pages/${SLUG}: ${direct.status()}`).toBeTruthy();
    // The whole section: the two texts and the target are new, and everything else is as it was.
    expect((await direct.json()).data.content).toEqual([{
      ...HERO,
      content: { ...HERO.content, title: 'Neuer Titel', buttons: { primary: { label: 'Neuer Button', href: '/e2e-woanders' } } },
    }]);
  });
});
