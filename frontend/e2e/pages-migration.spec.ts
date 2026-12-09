import { test, expect, type APIRequestContext } from '@playwright/test';

/**
 * Epic #24, issue #33: the Settings content is mirrored into the new page tables at startup (and on demand), while
 * the site keeps reading the Settings. This smoke test proves the two halves of that promise on the real stack:
 *
 *  1. the site is unchanged - every built-in section and a custom section render on the home page, and a published
 *     post has its detail page, exactly as before the migration;
 *  2. nothing unpublished leaks - the text of a draft post is in none of the public responses (the old endpoints the
 *     site reads and the new /api/pages/*), while the mirror does hold it as a draft (a positive control, so a test
 *     that merely finds nothing cannot pass);
 *  3. the cutover switch is guarded - the settings API refuses system.pages.cutover = true with the reasons and changes
 *     nothing (the lock is never set here: it would block the content writes of the specs that run beside this one, so
 *     the reasons are the missing lock and TRANSLATION_PARITY_NOT_READY, the blocker that no operator action removes
 *     until the cutover ticket (24.3.1) has proven DOM and pixel parity for every language and lifts it in the code; every
 *     other path, spelling and parameter, with the lock set, is the backend's CutoverGateTest);
 *  4. the rollback path works through the real proxy - the export of all pages goes back in unchanged (the same text, as
 *     the runbook does it with curl), and afterwards the public pages, the mirror and the export itself are as before.
 *
 * It writes a custom section, a published post and a draft post through the admin API, rebuilds the mirror, and puts
 * everything back afterwards: the other specs compare screenshots of the seeded content and must not see this one.
 */

// Same credentials as the theme suite: a CI-only admin provisioned by .github/workflows/ci.yml, never hardcoded.
const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const RUN = Date.now().toString(36);
const CUSTOM_ID = `e2e-sektion-${RUN}`;
const CUSTOM_TITLE = `E2E Sektion ${RUN}`;
const CUSTOM_TEXT = `Sichtbarer Sektionstext ${RUN}`;
const PUBLISHED_TITLE = `E2E Beitrag ${RUN}`;
const PUBLISHED_TEXT = `Veroeffentlichter Beitragstext ${RUN}`;
const DRAFT_TITLE = `E2E Entwurf ${RUN}`;
const DRAFT_TEXT = `Geheimer Entwurfstext ${RUN}`;

/** The site's own slug rule (frontend/src/utils/slug.js), enough for the ASCII titles used here. */
const slugOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const PUBLISHED_SLUG = slugOf(PUBLISHED_TITLE);
const DRAFT_SLUG = slugOf(DRAFT_TITLE);

const BUILT_IN = ['hero', 'about', 'services', 'portfolio', 'blog', 'contact'] as const;
const TOUCHED_KEYS = ['content.page.blockOrder', 'content.page.customSections', 'content.blog.posts'] as const;

let api: APIRequestContext;
let auth: Record<string, string>;
let originals: Record<string, string> = {};

async function putSetting(key: string, value: string) {
  const response = await api.put(`/api/admin/settings/${key}`, { headers: auth, data: { value } });
  expect(response.ok(), `PUT ${key}: ${response.status()}`).toBeTruthy();
}

async function rebuildMirror() {
  const response = await api.post('/api/admin/pages/migration/run?force=true', { headers: auth });
  expect(response.ok(), `migration run: ${response.status()} ${await response.text()}`).toBeTruthy();
  return (await response.json()).data;
}

/** A normal run (no force): it must find the mirror as the last run left it. */
async function rebuildIfChanged() {
  const response = await api.post('/api/admin/pages/migration/run', { headers: auth });
  expect(response.ok(), `migration run: ${response.status()} ${await response.text()}`).toBeTruthy();
  return (await response.json()).data;
}

async function publicBody(path: string): Promise<string> {
  const response = await api.get(path);
  expect(response.ok(), `GET ${path}: ${response.status()}`).toBeTruthy();
  return response.text();
}

test.describe('Settings-to-Pages migration (#33)', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test.beforeAll(async ({ playwright }, testInfo) => {
    api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
    const login = await api.post('/api/auth/login', { data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD } });
    expect(login.ok(), `admin login: ${login.status()}`).toBeTruthy();
    auth = { Authorization: `Bearer ${(await login.json()).data.token}` };

    const settings = await api.get('/api/admin/settings/category/CONTENT', { headers: auth });
    expect(settings.ok()).toBeTruthy();
    const rows: Array<{ key: string; value: string }> = (await settings.json()).data;
    for (const key of TOUCHED_KEYS) {
      const row = rows.find((r) => r.key === key);
      expect(row, `seeded setting ${key}`).toBeTruthy();
      originals[key] = row!.value;
    }

    const blockOrder = [...BUILT_IN.map((id) => ({ id, enabled: true })), { id: CUSTOM_ID, enabled: true }];
    const posts = [
      ...JSON.parse(originals['content.blog.posts']),
      { title: PUBLISHED_TITLE, excerpt: 'Kurztext', content: PUBLISHED_TEXT, date: '01.01.2026', author: 'E2E' },
      { title: DRAFT_TITLE, excerpt: 'Entwurf', content: DRAFT_TEXT, date: '01.01.2026', author: 'E2E', published: false },
    ];
    await putSetting('content.page.blockOrder', JSON.stringify(blockOrder));
    await putSetting('content.page.customSections', JSON.stringify([
      { id: CUSTOM_ID, title: CUSTOM_TITLE, template: 'text', heading: 'E2E Ueberschrift', text: CUSTOM_TEXT },
    ]));
    await putSetting('content.blog.posts', JSON.stringify(posts));
    await rebuildMirror();
  });

  test.afterAll(async () => {
    if (!api) return;
    for (const key of TOUCHED_KEYS) {
      if (originals[key] !== undefined) await putSetting(key, originals[key]);
    }
    if (Object.keys(originals).length === TOUCHED_KEYS.length) await rebuildMirror();
    await api.dispose();
  });

  test('the mirror matches the Settings: verify reports no deviation', async () => {
    const response = await api.get('/api/admin/pages/migration/verify', { headers: auth });
    expect(response.ok()).toBeTruthy();
    const verify = (await response.json()).data;
    expect(verify.deviations).toEqual([]);
    expect(verify.sourceHashMatches).toBe(true);
    expect(verify.cutover).toBe(false);
  });

  test('the new home page carries every built-in section and the custom one, in block order', async () => {
    const home = JSON.parse(await publicBody('/api/pages/home')).data;
    expect(home.home).toBe(true);
    expect(home.content.map((s: { anchor: string }) => s.anchor)).toEqual([...BUILT_IN, CUSTOM_ID]);
    expect(home.content.every((s: { visible: boolean }) => s.visible)).toBe(true);
    const custom = home.content.find((s: { anchor: string }) => s.anchor === CUSTOM_ID);
    expect(custom.type).toBe('custom');
    expect(custom.content.text).toBe(CUSTOM_TEXT);
  });

  test('the site still renders every built-in section and the custom one', async ({ page }) => {
    await page.goto('/');
    for (const id of BUILT_IN) {
      await expect(page.locator(`section#${id}`), `built-in section #${id}`).toBeAttached({ timeout: 30_000 });
    }
    const custom = page.locator(`section#${CUSTOM_ID}`);
    await expect(custom).toBeAttached();
    await expect(custom).toContainText(CUSTOM_TITLE);
    await expect(custom).toContainText(CUSTOM_TEXT);
    await expect(page.locator('section#blog')).toContainText(PUBLISHED_TITLE);
  });

  test('a published post keeps its detail page and exists as a page', async ({ page }) => {
    await page.goto(`/blog/${PUBLISHED_SLUG}`);
    await expect(page.getByRole('heading', { level: 1, name: PUBLISHED_TITLE })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('body')).toContainText(PUBLISHED_TEXT);

    const post = JSON.parse(await publicBody(`/api/pages/${PUBLISHED_SLUG}`)).data;
    expect(post.type).toBe('BLOG_POST');
    expect(post.title).toBe(PUBLISHED_TITLE);
    expect(post.content[0].type).toBe('blog-post');
    expect(post.content[0].content.content).toBe(PUBLISHED_TEXT);
  });

  test('a draft post is a draft page: not public, not on the site', async ({ page }) => {
    const gone = await api.get(`/api/pages/${DRAFT_SLUG}`);
    expect(gone.status(), 'a draft page has no public URL').toBe(404);

    await page.goto(`/blog/${DRAFT_SLUG}`);
    await expect(page.locator('body')).not.toContainText(DRAFT_TEXT);
    await expect(page.locator('body')).not.toContainText(DRAFT_TITLE);

    await page.goto('/');
    await expect(page.locator('section#blog')).toContainText(PUBLISHED_TITLE, { timeout: 30_000 });
    await expect(page.locator('body')).not.toContainText(DRAFT_TITLE);
  });

  test('no public response contains any text of the draft post (and the mirror does hold it as a draft)', async () => {
    const publicPaths = [
      '/api/public/content',
      '/api/public/settings',
      '/api/public/translations/de',
      '/api/public/translations/en',
      '/api/pages/home',
      '/api/pages/blog',
      `/api/pages/${PUBLISHED_SLUG}`,
    ];
    for (const path of publicPaths) {
      const body = await publicBody(path);
      expect(body, `${path} leaks the draft text`).not.toContain(DRAFT_TEXT);
      expect(body, `${path} leaks the draft title`).not.toContain(DRAFT_TITLE);
    }

    // Positive control: the same markers are stored, so the checks above can fail.
    const settings = await (await api.get('/api/admin/settings/category/CONTENT', { headers: auth })).text();
    expect(settings).toContain(DRAFT_TEXT);
    const pages: Array<{ state: string; draftSlug: string }> = (await (await api.get('/api/admin/pages', { headers: auth })).json()).data;
    expect(pages.find((p) => p.draftSlug === DRAFT_SLUG)?.state).toBe('DRAFT');
  });

  test('the cutover switch is refused: with the reasons (no write lock, and the translation parity), and nothing changes', async () => {
    const attempt = await api.put('/api/admin/settings/system.pages.cutover', { headers: auth, data: { value: 'true' } });
    try {
      expect(attempt.status(), 'cutover = true with the write lock off').toBe(409);
      const body = await attempt.json();
      expect(body.success).toBe(false);
      expect(JSON.stringify(body.data), 'the answer names the write lock').toContain('Schreibsperre');
      expect(body.data[body.data.length - 1], 'and ends with the blocker no operator action removes').toMatch(/^TRANSLATION_PARITY_NOT_READY:/);
    } finally {
      // Only if the gate failed: leave the switch off, whatever the assertions above said.
      if (attempt.ok()) await putSetting('system.pages.cutover', 'false');
    }

    const verify = (await (await api.get('/api/admin/pages/migration/verify', { headers: auth })).json()).data;
    expect(verify.cutover).toBe(false);
    expect(verify.cutoverBlockers.join(' ')).toContain('Schreibsperre');
    expect(verify.cutoverBlockers[verify.cutoverBlockers.length - 1], 'verify shows it before anyone tries').toMatch(/^TRANSLATION_PARITY_NOT_READY:/);
    expect((await rebuildMirror()).outcome, 'a rebuild is still allowed: nothing was switched').toBeTruthy();
  });

  test('export and re-import of the page tables through the proxy change nothing: pages, mirror and the export itself', async () => {
    const json = { ...auth, 'Content-Type': 'application/json' };
    const publicBefore = [await publicBody('/api/pages/home'), await publicBody('/api/pages/blog'), await publicBody(`/api/pages/${PUBLISHED_SLUG}`)];
    const verifyBefore = (await (await api.get('/api/admin/pages/migration/verify', { headers: auth })).json()).data;

    const exported = await api.get('/api/admin/pages/export', { headers: auth });
    expect(exported.ok(), `export: ${exported.status()}`).toBeTruthy();
    const text = await exported.text();
    const document = JSON.parse(text);
    expect(document.formatVersion).toBe(1);
    // Everything the mirror holds is in it, the draft post too (the export is for the admin, never public) ...
    const slugs: string[] = document.revisions.map((r: { slug: string }) => r.slug);
    expect(slugs).toEqual(expect.arrayContaining([PUBLISHED_SLUG, DRAFT_SLUG]));
    expect(text).toContain(DRAFT_TEXT);

    // ... and the same text goes back in. Pages exist, so a plain import is refused and changes nothing.
    const refused = await api.post('/api/admin/pages/import', { headers: json, data: text });
    expect(refused.status(), 'import without mode into filled tables').toBe(409);

    const imported = await api.post('/api/admin/pages/import?mode=REPLACE', { headers: json, data: text });
    expect(imported.ok(), `import: ${imported.status()} ${await imported.text()}`).toBeTruthy();
    const result = (await imported.json()).data;
    expect(result).toEqual({ pages: document.pages.length, revisions: document.revisions.length, replaced: true });

    // Nothing moved: the public pages, the mirror's reference point and the export are what they were.
    expect([await publicBody('/api/pages/home'), await publicBody('/api/pages/blog'), await publicBody(`/api/pages/${PUBLISHED_SLUG}`)]).toEqual(publicBefore);
    expect((await api.get(`/api/pages/${DRAFT_SLUG}`)).status(), 'the draft page is still a draft').toBe(404);
    const verifyAfter = (await (await api.get('/api/admin/pages/migration/verify', { headers: auth })).json()).data;
    expect(verifyAfter.deviations).toEqual([]);
    expect(verifyAfter.editedPages).toEqual(verifyBefore.editedPages);
    expect((await rebuildIfChanged()).outcome, 'a run after the import finds the mirror in place').toBe('UNCHANGED');
    expect(JSON.parse(await (await api.get('/api/admin/pages/export', { headers: auth })).text())).toEqual(document);
  });
});
