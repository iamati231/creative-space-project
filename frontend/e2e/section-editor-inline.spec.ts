/**
 * #47: the texts of a STANDARD page's section, typed into the preview of the page editor, saved as a draft and published, all
 * through the real UI. Setup and cleanup as in blog-post-authoring.spec.ts (through the API, every page put back afterwards),
 * the login as in csp-admin.spec.ts. Desktop only (playwright.config.ts): it writes pages, and logins are rate limited.
 */
import { test, expect, type APIRequestContext } from '@playwright/test';

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const SLUG = 'e2e-section-editor-inline';
// The link of the button leads out of the editor: a click into its label must not follow it.
const HERO = {
  id: 'hero', type: 'hero', variant: 'default', visible: true, anchor: 'hero',
  content: { title: 'Alter Titel', subtitle: 'Bleibt stehen', buttons: { primary: { label: 'Alter Button', href: '/e2e-nirgendwo' } } },
};

let api: APIRequestContext;
let auth: Record<string, string>;
let baseline = '';
let pageId = 0;

const asJson = () => ({ ...auth, 'Content-Type': 'application/json' });

test.describe('Admin: editing the sections of a page in place (#47)', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test.beforeAll(async ({ playwright }, testInfo) => {
    api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
    const login = await api.post('/api/auth/login', { data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD } });
    expect(login.ok(), `admin login: ${login.status()}`).toBeTruthy();
    auth = { Authorization: `Bearer ${(await login.json()).data.token}` };
    const exported = await api.get('/api/admin/pages/export', { headers: auth });
    expect(exported.ok(), `snapshot of the pages: ${exported.status()}`).toBeTruthy();
    baseline = await exported.text();
    const created = await api.post('/api/admin/pages', {
      headers: asJson(),
      data: { slug: SLUG, title: 'E2E Inline', type: 'STANDARD', home: false, navVisible: false, content: [HERO] },
    });
    expect(created.ok(), `create: ${created.status()} ${await created.text()}`).toBeTruthy();
    pageId = (await created.json()).data.id;
  });

  test.afterAll(async () => {
    if (!api) return;
    try {
      if (baseline) {
        const restored = await api.post('/api/admin/pages/import?mode=REPLACE', { headers: asJson(), data: baseline });
        expect(restored.ok(), `putting the pages back: ${restored.status()} ${await restored.text()}`).toBeTruthy();
      }
    } finally {
      await api.dispose();
    }
  });

  test('type into the hero, save the draft, publish: the public page has the new texts', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByTestId('admin-username-input').fill(ADMIN_USERNAME);
    await page.getByTestId('admin-password-input').fill(ADMIN_PASSWORD);
    await page.getByTestId('admin-login-submit').click();
    await page.waitForURL('**/admin/dashboard');
    await page.goto(`/admin/pages/${pageId}`);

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

    const direct = await api.get(`/api/pages/${SLUG}`);
    expect(direct.ok(), `GET /api/pages/${SLUG}: ${direct.status()}`).toBeTruthy();
    // The whole section: the two texts are new, and everything else is as it was.
    expect((await direct.json()).data.content).toEqual([{
      ...HERO,
      content: { ...HERO.content, title: 'Neuer Titel', buttons: { primary: { ...HERO.content.buttons.primary, label: 'Neuer Button' } } },
    }]);
  });
});
