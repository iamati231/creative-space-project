import { test, expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';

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
 *     the runbook does it with curl), and afterwards the public pages, the mirror and the export itself are as before;
 *  5. the section schema (#34) guards the page data - every write path refuses a section it does not accept and names the
 *     place, and a legacy value it does not accept is reported by the migration and blocks the cutover;
 *  6. the mirror is ready to take the site over - the home page drawn from the pages API (/?mirror=home, an entry only the
 *     E2E build has) is, section by section and element by element, the home page the site draws from the Settings.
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
const TOUCHED_KEYS = ['content.page.blockOrder', 'content.page.customSections', 'content.blog.posts', 'content.about.paragraphs'] as const;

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

/**
 * What a page draws between header and footer: the hero and the alternating wrappers around the other sections, one line per
 * start tag, end tag and text, with the attributes sorted. The order in which React set the attributes of an element depends on
 * its update history (a link that first rendered without its `href`, then got it, lists `class` first), so it is not compared;
 * nor are the classes AOS and the slider's timer set while a page is open. Everything else is: tags, attributes, values, text.
 */
async function drawnHome(page: Page, path: string): Promise<Array<{ anchor: string; html: string[] }>> {
  await page.goto(path);
  await expect(page.locator(`section#${CUSTOM_ID}`), `${path} draws the custom section`).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('section#blog'), `${path} draws the published post`).toContainText(PUBLISHED_TITLE, { timeout: 30_000 });
  return page.evaluate(() => {
    const lines = (node: Node, depth: number, into: string[]) => {
      const indent = '  '.repeat(depth);
      if (node.nodeType === Node.TEXT_NODE) {
        into.push(`${indent}"${node.textContent}"`);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const element = node as Element;
        const classes = Array.from(element.classList).filter(
          (name) => name !== 'aos-init' && name !== 'aos-animate' && !(name === 'active' && element.matches('.slide, .slider-dot')),
        );
        const attributes = Array.from(element.attributes)
          .filter((attribute) => attribute.name !== 'class')
          .map((attribute) => `${attribute.name}="${attribute.value}"`);
        if (classes.length > 0) attributes.push(`class="${classes.join(' ')}"`);
        into.push(`${indent}<${element.localName}${attributes.sort().map((a) => ` ${a}`).join('')}>`);
        node.childNodes.forEach((child) => lines(child, depth + 1, into));
        into.push(`${indent}</${element.localName}>`);
      }
    };
    const container = document.querySelector('section#hero')!.parentElement!;
    return Array.from(container.children)
      .filter((block) => block.matches('section, [data-section-parity]'))
      .map((block) => {
        const copy = block.cloneNode(true) as HTMLElement;
        copy.normalize(); // adjacent text nodes are one text: how React split it is not what the page is
        const html: string[] = [];
        lines(copy, 0, html);
        return { anchor: (copy.matches('section') ? copy : copy.querySelector('section')!).id, html };
      });
  });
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

  test.describe('the mirror is ready to take the site over', () => {
    // The mirror holds the source language, the site applies the translation overlay of the visitor's language: German is the source.
    test.use({ locale: 'de-DE' });

    test('the home page drawn from the pages API is the one the site draws from the Settings', async ({ page }) => {
      const fromSettings = await drawnHome(page, '/');
      const fromMirror = await drawnHome(page, '/?mirror=home');

      // The controls: both draw every section of the seeded site, with its text, so "equal" cannot mean "both empty".
      expect(fromSettings.map((s) => s.anchor)).toEqual([...BUILT_IN, CUSTOM_ID]);
      expect(fromMirror.map((s) => s.anchor)).toEqual(fromSettings.map((s) => s.anchor));
      for (const drawn of [fromSettings, fromMirror]) {
        expect(drawn.find((s) => s.anchor === CUSTOM_ID)!.html.join('\n')).toContain(CUSTOM_TEXT);
        expect(drawn.every((s) => s.html.length > 5)).toBe(true);
      }
      fromSettings.forEach((section, index) => {
        expect(fromMirror[index].html, `#${section.anchor} drawn from the mirror differs from the one drawn from the Settings`).toEqual(section.html);
      });
    });

    test('the comparison can fail: a Settings change the mirror has not seen makes the two pages differ', async ({ page }) => {
      const marker = `Kontrollabsatz ${RUN}`;
      const aboutOf = (drawn: Awaited<ReturnType<typeof drawnHome>>) => drawn.find((s) => s.anchor === 'about')!.html.join('\n');
      try {
        await putSetting('content.about.paragraphs', JSON.stringify([marker]));
        const fromSettings = await drawnHome(page, '/');
        const fromMirror = await drawnHome(page, '/?mirror=home');

        expect(aboutOf(fromSettings)).toContain(marker);
        expect(aboutOf(fromMirror)).not.toContain(marker);
      } finally {
        await putSetting('content.about.paragraphs', originals['content.about.paragraphs']);
      }
    });

    test('a page that does not exist, and a draft, are told apart from a failure', async ({ page }) => {
      await page.goto(`/?mirror=${DRAFT_SLUG}`);
      await expect(page.getByTestId('mirror-page-missing')).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('body')).not.toContainText(DRAFT_TEXT);
      await expect(page.locator('body')).not.toContainText(DRAFT_TITLE);
    });

    // Translations. The mirror route draws the source language only (accepted for the temporary route). The pages already carry the
    // translated texts (`translations` in /api/pages/<slug>), but the renderer does not apply them yet. Before the cutover (24.3.1)
    // EVERY language the site supports needs the same proof German has above, so this table says where each language stands:
    //  - 'open': the guard below documents the gap. When the renderer closes it the guard passes, Playwright fails the run ("expected
    //    to fail"), and whoever did it turns the guard into the real comparison by deleting the test.fail() line and marking 'proven'.
    //  - a language that is not in the table (one was added in the admin) fails the first test: it has no proof at all.
    // The backend refuses the cutover meanwhile (TRANSLATION_PARITY_NOT_READY, 33c): these guards document the gap and are no evidence of parity.
    const LANGUAGES: Record<string, 'proven' | 'open'> = { de: 'proven', en: 'open' };
    const MARKED_KEY = 'content.hero.title';

    test('the translation proof knows every language the site supports', async () => {
      const response = await api.get('/api/public/languages');
      expect(response.ok(), `GET /api/public/languages: ${response.status()}`).toBeTruthy();
      const supported = (await response.json()).data.map((language: { code: string }) => language.code).sort();
      expect(Object.keys(LANGUAGES).sort(), 'a language was added or removed: give it a line in LANGUAGES, and a proof before the cutover').toEqual(supported);
    });

    for (const language of Object.keys(LANGUAGES).filter((code) => LANGUAGES[code] === 'open')) {
      test.describe(`translation parity in ${language} (open until the cutover)`, () => {
        test.use({ locale: language });
        const MARKER = `Uebersetzter Titel ${language} ${RUN}`;

        test.beforeAll(async () => {
          const saved = await api.post('/api/admin/translations', {
            headers: auth,
            data: { key: MARKED_KEY, langCode: language, value: MARKER, category: 'content' },
          });
          expect(saved.ok(), `POST translation: ${saved.status()}`).toBeTruthy();
          await rebuildMirror();
        });

        test.afterAll(async () => {
          const deleted = await api.delete(`/api/admin/translations/${MARKED_KEY}/${language}`, { headers: auth });
          expect(deleted.ok(), `DELETE translation: ${deleted.status()}`).toBeTruthy();
          await rebuildMirror();
        });

        test(`the pages carry the ${language} text, and the site shows it`, async ({ page }) => {
          const home = JSON.parse(await publicBody('/api/pages/home')).data;
          expect(JSON.stringify(home.translations?.[language]), `the pages carry no ${language} text`).toContain(MARKER);

          await page.goto('/');
          await expect(page.locator('section#hero'), `the site shows no ${language} text`).toContainText(MARKER, { timeout: 30_000 });
        });

        test(`OPEN (binding before the cutover): the mirror draws the ${language} page as the site does`, async ({ page }) => {
          test.fail(true, `the mirror route draws the source language: the renderer does not apply the ${language} text the pages carry yet`);
          const fromSettings = await drawnHome(page, '/');
          const fromMirror = await drawnHome(page, '/?mirror=home');

          expect(fromSettings.find((s) => s.anchor === 'hero')!.html.join('\n'), 'control: the site draws the translated text').toContain(MARKER);
          fromSettings.forEach((section, index) => {
            expect(fromMirror[index].html, `#${section.anchor} drawn from the mirror differs from the one drawn from the Settings, in ${language}`).toEqual(section.html);
          });
        });
      });
    }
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

  test('every page write refuses a section the schema does not accept, names the place, and changes nothing', async () => {
    // A section of a type that does not exist: create, save and import are refused alike (restore and publish are covered by the backend tests, where a draft that predates the schema can be set up).
    const unknownType = [{ id: 'e2e-bad', type: 'carousel', variant: 'default', visible: true, anchor: 'e2e-bad', content: {} }];
    const listBefore = await (await api.get('/api/admin/pages', { headers: auth })).text();
    const exportBefore = await (await api.get('/api/admin/pages/export', { headers: auth })).text();
    const home = (JSON.parse(listBefore).data as Array<{ id: number; version: number; draftSlug: string; activeHome: boolean }>).find((p) => p.activeHome);
    expect(home, 'the mirror has a home page').toBeTruthy();

    const refused = async (response: APIResponse, status: number, how: string) => {
      expect(response.status(), `${how}: ${await response.text()}`).toBe(status);
      const body = await response.json();
      expect(body.success, how).toBe(false);
      expect(body.message, `${how} names the schema`).toContain('verletzt das Schema der Abschnitte');
      expect(body.message, `${how} names the place`).toContain('/0/type');
    };

    await refused(await api.post('/api/admin/pages', { headers: auth, data: { slug: `e2e-refused-${RUN}`, title: 'E2E', content: unknownType } }), 400, 'create');
    await refused(
      await api.put(`/api/admin/pages/${home!.id}/draft`, {
        headers: auth,
        data: { expectedVersion: home!.version, slug: home!.draftSlug, title: 'E2E', home: true, content: unknownType },
      }),
      400,
      'save',
    );

    const document = JSON.parse(exportBefore);
    const homePage = document.pages.find((p: { id: number }) => p.id === home!.id);
    const homeDraft = document.revisions.find((r: { id: number }) => r.id === homePage.draftRevisionId);
    homeDraft.content[0].type = 'carousel';
    await refused(
      await api.post('/api/admin/pages/import?mode=REPLACE', { headers: { ...auth, 'Content-Type': 'application/json' }, data: JSON.stringify(document) }),
      422,
      'import',
    );

    expect(await (await api.get('/api/admin/pages', { headers: auth })).text(), 'no page was created, saved or replaced').toBe(listBefore);
    expect(await (await api.get('/api/admin/pages/export', { headers: auth })).text(), 'the export is what it was').toBe(exportBefore);
  });

  test('a legacy value the section schema does not accept is carried over, reported by run and verify, and blocks the cutover', async () => {
    const KEY = 'content.about.paragraphs';
    type Finding = { code: string; subject: string; message: string };
    const violations = (report: { findings: Finding[] }) => report.findings.filter((f) => f.code === 'SCHEMA_VIOLATION');
    const verify = async () => (await (await api.get('/api/admin/pages/migration/verify', { headers: auth })).json()).data;
    const BLOCKER = 'Abschnitte verletzen das Schema';

    try {
      // The About section expects a list of paragraphs; the migration copies what the Settings hold, it does not judge it.
      await putSetting(KEY, '{"a":"b"}');
      const run = await rebuildMirror();
      expect(violations(run.report).map((f) => f.subject), 'the run names the page').toEqual(['home']);
      expect(violations(run.report)[0].message, 'and the place').toMatch(/^\/\d+\/content\/paragraphs: /);

      const found = await verify();
      expect(violations(found.report), 'verify says what the run said').toEqual(violations(run.report));
      expect(found.cutoverBlockers.join(' '), 'and lists it as a blocker').toContain(BLOCKER);

      const attempt = await api.put('/api/admin/settings/system.pages.cutover', { headers: auth, data: { value: 'true' } });
      try {
        expect(attempt.status(), 'cutover = true with a page the schema refuses').toBe(409);
        expect(JSON.stringify((await attempt.json()).data), 'the answer names the schema').toContain(BLOCKER);
      } finally {
        // Only if the gate failed: leave the switch off, whatever the assertions above said.
        if (attempt.ok()) await putSetting('system.pages.cutover', 'false');
      }
    } finally {
      await putSetting(KEY, originals[KEY]);
      await rebuildMirror();
    }

    const fixed = await verify();
    expect(violations(fixed.report), 'with the Settings put back no violation is left').toEqual([]);
    expect(fixed.cutoverBlockers.join(' ')).not.toContain(BLOCKER);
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
