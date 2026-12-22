import { test, expect, type APIRequestContext } from '@playwright/test';

/**
 * Issue #43: per-route SEO meta tags, stamped server-side into the HTML document itself (SitePageController
 * + SeoHtml) so a crawler that does not execute JS sees them - this is the acceptance criterion's "curl test".
 * Playwright's `request` fixture is exactly that: a raw HTTP client, no browser, no JS.
 */

// Same credentials as the other admin specs: a CI-only admin provisioned by .github/workflows/ci.yml, never hardcoded.
const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const RUN = Date.now().toString(36);
const TITLE = `E2E SEO ${RUN}`;

function section(id: string) {
  return [{ id, type: 'custom', variant: 'text', visible: true, anchor: id, content: { text: 'SEO-Testseite' } }];
}

let api: APIRequestContext;
let auth: Record<string, string>;

test.beforeAll(async ({ playwright }, testInfo) => {
  api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
  const login = await api.post('/api/auth/login', { data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD } });
  expect(login.ok(), `admin login: ${login.status()}`).toBeTruthy();
  auth = { Authorization: `Bearer ${(await login.json()).data.token}` };
});

test.afterAll(async () => {
  await api.dispose();
});

async function createPublishedPage(slug: string, title: string, seo: Record<string, unknown> | null) {
  const created = await api.post('/api/admin/pages', {
    headers: auth,
    data: { slug, title, content: section(`sec-${slug}`), seo },
  });
  expect(created.ok(), `create ${slug}: ${created.status()} ${await created.text()}`).toBeTruthy();
  const page = (await created.json()).data;
  const published = await api.post(`/api/admin/pages/${page.id}/publish`, {
    headers: auth,
    data: { expectedVersion: page.version },
  });
  expect(published.ok(), `publish ${slug}: ${published.status()} ${await published.text()}`).toBeTruthy();
}

test('a published page is served with its own title, description, canonical and OG tags - no JS executed', async () => {
  const slug = `e2e-seo-${RUN}`;
  await createPublishedPage(slug, TITLE, {
    description: `Beschreibung ${RUN}`,
    ogImage: 'https://example.test/og.png',
    canonicalUrl: `https://example.test/${slug}`,
  });

  const response = await api.get(`/${slug}`);
  expect(response.status()).toBe(200);
  const html = await response.text();

  expect(html).toContain(`<title>${TITLE}</title>`);
  expect(html).toContain(`name="description" content="Beschreibung ${RUN}"`);
  expect(html).toContain('property="og:image" content="https://example.test/og.png"');
  expect(html).toContain(`<link rel="canonical" href="https://example.test/${slug}">`);
  expect(html).not.toContain('name="robots"');
  // the real app shell, not a bot-only stub: the hashed JS bundle is still referenced so a browser can hydrate
  expect(html).toMatch(/<script[^>]+src="\/static\/js\/main\.\w+\.js"/);
});

test('seo.robotsIndex = false adds a noindex meta tag', async () => {
  const slug = `e2e-seo-noindex-${RUN}`;
  await createPublishedPage(slug, `${TITLE} Noindex`, { robotsIndex: false });

  const html = await (await api.get(`/${slug}`)).text();
  expect(html).toContain('<meta name="robots" content="noindex">');
});

test('without a canonical override, the link still defaults to the page\'s own URL', async () => {
  const slug = `e2e-seo-default-${RUN}`;
  await createPublishedPage(slug, `${TITLE} Default`, null);

  const html = await (await api.get(`/${slug}`)).text();
  expect(html).toMatch(new RegExp(`<link rel="canonical" href="[^"]*/${slug}">`));
});
