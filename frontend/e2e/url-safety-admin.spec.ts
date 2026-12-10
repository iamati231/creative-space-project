import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import {
  TRACKER_HOST,
  clickTheHostileLinks,
  findDangerousUrls,
  serveContent,
  trackRequestsToTheTracker,
  useLanguage,
  withHostileContent,
  type Content,
} from './support/urlSafety';

// The admin side of url-safety.spec.ts: the live preview and the admin API. Desktop only (playwright.config.ts): the
// login is limited to a few attempts a minute, and the API checks write to the shared stack. The preview test replaces
// the public responses in the browser like the live-site tests do (nothing is written); the API test changes only the
// hero buttons, with valid values, and puts the original value back.

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

async function login(page: Page) {
  await page.goto('/admin/login');
  await page.getByTestId('admin-username-input').fill(ADMIN_USERNAME);
  await page.getByTestId('admin-password-input').fill(ADMIN_PASSWORD);
  await page.getByTestId('admin-login-submit').click();
  await page.waitForURL('**/admin/dashboard');
}

test.describe('URL safety: the admin live preview', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test('the preview renders hostile stored values inert', async ({ page }) => {
    const trackerHits = trackRequestsToTheTracker(page);
    await useLanguage(page, 'de');
    await login(page);
    await serveContent(page, withHostileContent);

    await page.goto('/admin/live-preview');
    const frame = await (await page.locator('[data-testid="live-preview-iframe"]').elementHandle())!.contentFrame();
    expect(frame, 'the preview iframe').toBeTruthy();
    await frame!.waitForSelector('.hero-buttons a');
    await expect(frame!.getByText('E2E Karten').first()).toBeAttached();

    expect(await frame!.evaluate(findDangerousUrls, TRACKER_HOST)).toEqual([]);
    await clickTheHostileLinks(frame!, ['Kontakt aufnehmen', 'Portfolio entdecken']);
    expect(await frame!.evaluate(() => (window as any).__xss)).toBeUndefined();
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
    expect(trackerHits).toEqual([]);
  });
});

test.describe('URL safety: the admin API', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  const KEY = 'content.hero.buttons';
  let api: APIRequestContext;
  let auth: Record<string, string>;
  let original = '';

  const unsafeButtons = () => JSON.stringify({ primary: { label: 'A', href: 'javascript:alert(1)' }, secondary: { label: 'B', href: '#portfolio' } });
  const publicValue = async () => ((await (await api.get('/api/public/content?lang=de')).json()).data as Content)[KEY];
  const put = (value: string) => api.put(`/api/admin/settings/${KEY}`, { headers: auth, data: { value } });

  test.beforeAll(async ({ playwright }, testInfo) => {
    api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
    const login = await api.post('/api/auth/login', { data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD } });
    expect(login.ok(), `admin login: ${login.status()}`).toBeTruthy();
    auth = { Authorization: `Bearer ${(await login.json()).data.token}` };
    original = await publicValue();
    expect(original, `seeded ${KEY}`).toBeTruthy();
  });

  test.afterAll(async () => {
    if (original) await put(original); // only a valid change was ever stored, and this puts the seeded value back
    await api?.dispose();
  });

  test('an unsafe link is refused with a message, in a setting, a draft and a translation, and nothing is stored', async () => {
    const refused = await put(unsafeButtons());
    expect(refused.status()).toBe(400);
    const message: string = (await refused.json()).message;
    expect(message).toContain(`'${KEY}'`);
    expect(message).toContain('/primary/href');
    expect(message).toContain("'javascript:'");

    const logo = await api.put('/api/admin/settings/branding.logoUrl', { headers: auth, data: { value: 'data:text/html,<script>alert(1)</script>' } });
    expect(logo.status()).toBe(400);

    const draft = await api.post(`/api/admin/settings/${KEY}/draft`, { headers: auth, data: { value: unsafeButtons() } });
    expect(draft.status()).toBe(400);

    const translation = await api.post('/api/admin/translations', {
      headers: auth,
      data: { key: 'content.hero.buttons.primary.href', langCode: 'en', value: 'javascript:alert(1)', category: 'CONTENT' },
    });
    expect(translation.status()).toBe(400);

    expect(await publicValue(), 'the stored value is as it was').toBe(original);
    const english = (await (await api.get('/api/public/translations/en')).json()).data as Content;
    expect(english['content.hero.buttons.primary.href'] ?? '').not.toContain('javascript:');
  });

  test('valid links are accepted and stored', async () => {
    expect((await put(original)).status(), 'the seeded value itself').toBe(200);

    const valid = JSON.stringify({
      primary: { label: 'A', href: 'https://example.org/start' },
      secondary: { label: 'B', href: 'mailto:hallo@example.org' },
    });
    expect((await put(valid)).status()).toBe(200);
    expect(await publicValue()).toBe(valid);
  });

  test('the audit lists nothing for what the API accepted, and needs the admin role', async () => {
    const audit = await api.get('/api/admin/settings/url-audit', { headers: auth });
    expect(audit.status()).toBe(200);
    const findings: Array<{ key: string }> = (await audit.json()).data;
    expect(Array.isArray(findings)).toBeTruthy();
    expect(findings.filter((finding) => finding.key === KEY)).toEqual([]);

    const anonymous = await api.get('/api/admin/settings/url-audit');
    expect([401, 403]).toContain(anonymous.status());
  });
});
