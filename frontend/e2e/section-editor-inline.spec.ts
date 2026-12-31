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

let auth: Record<string, string>;
let baseline = '';

const asJson = () => ({ ...auth, 'Content-Type': 'application/json' });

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
    // Wholly on the screen with nothing over it, looked at in one go: "saved" does not stay.
    const onScreen = (selector: string) => () => page.evaluate((s) => {
      const node = document.querySelector(s);
      if (!node) return false;
      const box = node.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= window.innerHeight
        && node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }, selector);

    await page.getByPlaceholder('Seitentitel').fill('Nicht gespeichert');
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect.poll(onScreen('.pe-error'), { message: 'why nothing was published is on the screen' }).toBe(true);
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
    await expect.poll(onScreen('.pe-message'), { message: '"saved" is on the screen' }).toBe(true);

    // A long reason from the server, on the narrowest phone: paths wrap, the rest scrolls inside, the close button stays in view.
    await page.setViewportSize({ width: 320, height: 568 });
    const message = 'verletzt: ' + '/0/content/buttons/primary/href: Zeichen nicht erlaubt; '.repeat(10);
    await page.route('**/api/admin/pages/*/draft', (route) => route.fulfill({ status: 400, json: { success: false, message } }));
    await page.getByRole('button', { name: 'Entwurf speichern' }).click();
    await expect(page.getByRole('alert')).toContainText('verletzt');
    await expect(page.getByRole('button', { name: 'Meldung schließen' })).toBeInViewport({ ratio: 1 });
    expect((await page.locator('.pe-notices').boundingBox())!.height, 'the messages leave most of the screen free').toBeLessThanOrEqual(168);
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

    // A text inside a link: the click edits it. And it is saved with the caret still in it, as a user would.
    const label = card.getByRole('textbox', { name: 'Erster Button' });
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
    // The whole section: the two texts are new, and everything else is as it was.
    expect((await direct.json()).data.content).toEqual([{
      ...HERO,
      content: { ...HERO.content, title: 'Neuer Titel', buttons: { primary: { ...HERO.content.buttons.primary, label: 'Neuer Button' } } },
    }]);
  });
});
