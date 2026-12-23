import { test, expect, type APIRequestContext } from '@playwright/test';

/**
 * #50 (blog/legacy cutover dev-track), PR2: a BLOG_POST page authored (not migrated) through the new admin
 * API, create -> draft -> publish, through the real proxy (nginx, then the backend). Same API-level
 * convention as pages-history.spec.ts: the admin pages workflow is checked through its API, not by driving
 * the React admin UI (PageEditor's own Jest tests cover the form itself).
 *
 * Per the design doc (docs/superpowers/specs/2026-12-23-epic24-50-blog-cutover-design.md, §3c/§6): routes and
 * SEO-stamping for /blog/:slug are a separate, later PR, so a freshly published post here sits at the bare
 * site root, reachable only by its exact slug - this only asserts that interim state. It does not assert
 * the post is absent from any listing: the legacy blog section's list reads Settings (useBlogPosts.ts), a
 * system this page never touches either way, so that would prove nothing about this change.
 */

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const SLUG = 'e2e-blog-post-authoring';
const SECTION = {
  id: 'post', type: 'blog-post', variant: 'default', visible: true, anchor: 'blog-post',
  content: {
    title: 'E2E Blogbeitrag', excerpt: 'Kurzfassung', content: 'Der Beitragstext.',
    image: '/images/e2e.jpg', date: '01.01.2026', author: 'E2E', tags: ['Test', 'CI'],
  },
};

let api: APIRequestContext;
let auth: Record<string, string>;
let baseline = '';

const asJson = () => ({ ...auth, 'Content-Type': 'application/json' });

test.describe('Admin: authoring a BLOG_POST page end to end (#50)', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test.beforeAll(async ({ playwright }, testInfo) => {
    api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
    const login = await api.post('/api/auth/login', { data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD } });
    expect(login.ok(), `admin login: ${login.status()}`).toBeTruthy();
    auth = { Authorization: `Bearer ${(await login.json()).data.token}` };
    // Same reset convention as pages-history.spec.ts: snapshot everything now, replace it back in afterAll -
    // there is no delete endpoint for a page, so this is the only way to leave no trace of the test page.
    baseline = await (await api.get('/api/admin/pages/export', { headers: auth })).text();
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

  test('create, draft and publish a BLOG_POST page: reachable only by its direct slug once published', async () => {
    const created = await api.post('/api/admin/pages', {
      headers: asJson(),
      data: { slug: SLUG, title: SECTION.content.title, type: 'BLOG_POST', content: [SECTION] },
    });
    expect(created.ok(), `create: ${created.status()} ${await created.text()}`).toBeTruthy();
    const page = (await created.json()).data;
    expect(page.state).toBe('DRAFT');
    expect(page.draft.content).toEqual([SECTION]);

    // Not public yet: a draft-only page 404s (PublicPageController never distinguishes "missing" from "not published").
    expect((await api.get(`/api/pages/${SLUG}`)).status()).toBe(404);

    const published = await api.post(`/api/admin/pages/${page.id}/publish`, { headers: asJson(), data: { expectedVersion: page.version } });
    expect(published.ok(), `publish: ${published.status()} ${await published.text()}`).toBeTruthy();

    const direct = await api.get(`/api/pages/${SLUG}`);
    expect(direct.ok(), `GET /api/pages/${SLUG}: ${direct.status()}`).toBeTruthy();
    expect((await direct.json()).data.content).toEqual([SECTION]);
  });
});
