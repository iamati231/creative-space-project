import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test';

/**
 * Epic #24, issues #33, #34 and #83: the pages API through the real proxy (nginx, then the backend), for the revisions that are
 * only history. A revision no page points at is never served and never opened by an editor. It may predate the section schema
 * and the URL rules (the migration copies what the Settings hold, a page was written before a rule existed), so an import takes
 * it over as it is: a backup must not be refused later than it was written. What that exemption is not:
 *
 *  1. it is lossless - the export after the import is the document, the revisions that break the rules included, and the site
 *     serves exactly what it served;
 *  2. it is reported - the migration report names the history (SCHEMA_VIOLATION_IN_HISTORY, URL_VIOLATION_IN_HISTORY) and does
 *     not hold the cutover back, which only what a page points at does;
 *  3. it is no way in for what is current - the same revision as the draft or the published revision of its page is refused
 *     with 422 and changes nothing;
 *  4. it is no exemption from what the tables guarantee - an unknown page, a duplicate id, a slug that is none, content that is
 *     too big or cannot be stored are refused for a revision that is only history, too;
 *  5. it is no way to become current - a restore checks the revision again, refuses what the rules do not accept with 400 and
 *     changes nothing, and still restores a valid one;
 *  6. the admin endpoints stay behind the login.
 *
 * Admin UI or not: the checks are API calls. The only way to get such a revision into the stack is an import of a document that
 * holds it, which is how a backup older than the rules comes in. The page tables are put back from the export taken first.
 */

// Same credentials as the other admin specs: a CI-only admin provisioned by .github/workflows/ci.yml, never hardcoded.
const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const UNSAFE = 'javascript:alert(1)';

type Row = Record<string, any>;
type PagesDocument = { formatVersion: number; pages: Row[]; revisions: Row[] };
type Finding = { code: string; subject: string; message: string };

/** One way a revision can predate the rules: the fields it overwrites in a copy of the home page, and what a refusal names. */
const OLD = [
  {
    name: 'a section the schema does not know',
    fields: { content: [{ id: 'old-schema', type: 'carousel', variant: 'default', visible: true, anchor: 'old-schema', content: {} }] },
    refusal: ['verletzt das Schema der Abschnitte', '/0/type'],
  },
  {
    name: 'an unsafe link in a section',
    fields: {
      content: [{ id: 'old-link', type: 'custom', variant: 'text', visible: true, anchor: 'old-link', content: { buttons: { primary: { label: 'A', href: UNSAFE } } } }],
    },
    refusal: ["URL in 'content' bei /0/content/buttons/primary/href"],
  },
  { name: 'an unsafe canonical URL', fields: { seo: { canonicalUrl: UNSAFE } }, refusal: ["URL in 'seo' bei /canonicalUrl"] },
  {
    name: 'an unsafe link in the translation snapshot',
    fields: { translationsSnapshot: { en: { 'section.hero.buttons.primary.href': UNSAFE } } },
    refusal: ["URL in 'translationsSnapshot' bei /en/section.hero.buttons.primary.href"],
  },
];
/** A revision that follows every rule: it is history too, and it has to stay restorable. */
const VALID = {
  fields: { content: [{ id: 'old-valid', type: 'custom', variant: 'text', visible: true, anchor: 'old-valid', content: { text: 'Alter Stand' } }] },
};

let api: APIRequestContext;
let auth: Record<string, string>;
let baseline = '';
let withHistory: PagesDocument;
let revisionIds: number[] = [];
let homeId = 0;

const asJson = () => ({ ...auth, 'Content-Type': 'application/json' });
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

async function exportText(): Promise<string> {
  const response = await api.get('/api/admin/pages/export', { headers: auth });
  expect(response.ok(), `export: ${response.status()}`).toBeTruthy();
  return response.text();
}

function importDocument(document: PagesDocument | string): Promise<APIResponse> {
  return api.post('/api/admin/pages/import?mode=REPLACE', { headers: asJson(), data: typeof document === 'string' ? document : JSON.stringify(document) });
}

async function publicHome(): Promise<string> {
  const response = await api.get('/api/pages/home');
  expect(response.ok(), `GET /api/pages/home: ${response.status()}`).toBeTruthy();
  return response.text();
}

const homePage = (document: PagesDocument) => document.pages.find((page) => page.id === homeId)!;
const revisionOf = (document: PagesDocument, id: number) => document.revisions.find((revision) => revision.id === id)!;

/** Asserts a refusal: the status, success false, and a message that names every part. */
async function expectRefused(response: APIResponse, status: number, how: string, parts: string[]) {
  const text = await response.text();
  expect(response.status(), `${how}: ${text}`).toBe(status);
  const body = JSON.parse(text);
  expect(body.success, how).toBe(false);
  for (const part of parts) {
    expect(body.message, `${how} names '${part}'`).toContain(part);
  }
}

test.describe('Pages API: revisions that are only history (#33, #34, #83)', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test.beforeAll(async ({ playwright }, testInfo) => {
    api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
    const login = await api.post('/api/auth/login', { data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD } });
    expect(login.ok(), `admin login: ${login.status()}`).toBeTruthy();
    auth = { Authorization: `Bearer ${(await login.json()).data.token}` };

    baseline = await exportText();
    const document: PagesDocument = JSON.parse(baseline);
    const home = document.pages.find((page) => page.activeIsHome && page.publishedRevisionId);
    expect(home, 'the stack has a published home page').toBeTruthy();
    homeId = home!.id;

    // The home page's own revision, copied as many times as there are kinds: copies no page points at.
    withHistory = copy(document);
    let next = Math.max(...document.revisions.map((revision) => revision.id)) + 1;
    revisionIds = [];
    for (const old of [...OLD, VALID]) {
      withHistory.revisions.push({ ...copy(revisionOf(document, home!.publishedRevisionId)), id: next, ...copy(old.fields) });
      revisionIds.push(next++);
    }
  });

  test.afterAll(async () => {
    if (!api) return;
    try {
      if (baseline) {
        const restored = await importDocument(baseline);
        expect(restored.ok(), `putting the pages back: ${restored.status()} ${await restored.text()}`).toBeTruthy();
      }
    } finally {
      await api.dispose();
    }
  });

  test('an import takes history that breaks the rules as it is: the export is the document, and the site serves what it served', async () => {
    const served = await publicHome();

    const imported = await importDocument(withHistory);

    expect(imported.ok(), `import: ${imported.status()} ${await imported.text()}`).toBeTruthy();
    expect((await imported.json()).data).toEqual({ pages: withHistory.pages.length, revisions: withHistory.revisions.length, replaced: true });
    expect(JSON.parse(await exportText()), 'lossless: every revision as it was, the ones that break the rules included').toEqual(withHistory);
    expect(await publicHome(), 'history is never served').toBe(served);
  });

  test('the migration report names the history and does not hold the cutover back', async () => {
    const response = await api.get('/api/admin/pages/migration/verify', { headers: auth });
    expect(response.ok(), `verify: ${response.status()}`).toBeTruthy();
    const verify = (await response.json()).data;
    const found = (code: string) => (verify.report.findings as Finding[]).filter((finding) => finding.code === code).map((finding) => finding.message).join(' | ');

    expect(found('SCHEMA_VIOLATION_IN_HISTORY')).toContain(`Revision ${revisionIds[0]}: /0/`);
    for (const id of revisionIds.slice(1, 4)) {
      expect(found('URL_VIOLATION_IN_HISTORY'), `the unsafe URL of revision ${id}`).toContain(`Revision ${id}: `);
    }
    expect(found('URL_VIOLATION_IN_HISTORY')).not.toContain(`Revision ${revisionIds[4]}: `);
    // None of it is current: what a page points at is clean, and no blocker names the schema or a URL.
    expect(found('SCHEMA_VIOLATION'), 'no current revision breaks the schema').toBe('');
    expect(found('URL_VIOLATION'), 'no current revision holds an unsafe URL').toBe('');
    expect(verify.cutoverBlockers.join(' ')).not.toContain('Abschnitte verletzen das Schema');
    expect(verify.cutoverBlockers.join(' ')).not.toContain('Seiten enthalten URLs');
  });

  test('the same revision as the draft or the published revision of its page is refused with 422, and nothing changes', async () => {
    const before = await exportText();

    for (const [i, old] of OLD.entries()) {
      for (const pointer of ['draftRevisionId', 'publishedRevisionId']) {
        const document = copy(withHistory);
        homePage(document)[pointer] = revisionIds[i];   // a page points at it now: it is current

        await expectRefused(await importDocument(document), 422, `${old.name}, as ${pointer}`, ['revisions[', ...old.refusal]);
      }
    }

    expect(await exportText(), 'a refused import changes nothing').toBe(before);
  });

  test('history is checked for what the tables guarantee: an unknown page, a duplicate id, a slug that is none, too much, or what cannot be stored', async () => {
    const before = await exportText();
    const damages: Array<[string, (document: PagesDocument) => void, string]> = [
      ['a page that is not in the export', (d) => { revisionOf(d, revisionIds[0]).pageId = 999_999; }, 'gibt es im Export nicht'],
      ['a revision id used twice', (d) => { revisionOf(d, revisionIds[0]).id = revisionIds[4]; }, 'kommt doppelt vor'],
      ['a page pointing at a revision that is not in the export', (d) => { homePage(d).publishedRevisionId = 999_999; }, 'gibt es im Export nicht'],
      ['a slug that is none', (d) => { revisionOf(d, revisionIds[0]).slug = 'Not A Slug'; }, 'Slug'],
      ['content that is no list', (d) => { revisionOf(d, revisionIds[0]).content = {}; }, '.content: muss ein JSON-Array'],
      ['a field nobody knows', (d) => { revisionOf(d, revisionIds[0]).colour = 'red'; }, 'unbekanntes Feld'],
      ['content over the size limit', (d) => { revisionOf(d, revisionIds[0]).content = [{ id: 'x'.repeat(1_000_001) }]; }, 'zu gro'],
      ['a character the database cannot store', (d) => { revisionOf(d, revisionIds[0]).content = [{ id: `a${String.fromCharCode(0)}b` }]; }, 'nicht gespeichert'],
    ];

    for (const [name, damage, part] of damages) {
      const document = copy(withHistory);
      damage(document);

      await expectRefused(await importDocument(document), 422, name, [part]);
    }

    expect(await exportText(), 'a refused import changes nothing').toBe(before);
  });

  test('a restore checks the old revision again: what the rules do not accept is refused with 400 and the page stays as it was', async () => {
    const pageUrl = `/api/admin/pages/${homeId}`;
    const served = await publicHome();

    for (const [i, old] of OLD.entries()) {
      const before = await (await api.get(pageUrl, { headers: auth })).text();
      const { version } = JSON.parse(before).data;

      const refused = await api.post(`${pageUrl}/revisions/${revisionIds[i]}/restore`, { headers: asJson(), data: { expectedVersion: version } });

      await expectRefused(refused, 400, `restore of ${old.name}`, old.refusal);
      expect(await (await api.get(pageUrl, { headers: auth })).text(), 'version, revision pointers and state are as they were').toBe(before);
      expect(await publicHome()).toBe(served);
    }
  });

  test('a valid old revision stays restorable: it becomes the draft, and the site still serves the published revision', async () => {
    const pageUrl = `/api/admin/pages/${homeId}`;
    const served = await publicHome();
    const before = JSON.parse(await (await api.get(pageUrl, { headers: auth })).text()).data;

    const restored = await api.post(`${pageUrl}/revisions/${revisionIds[4]}/restore`, { headers: asJson(), data: { expectedVersion: before.version } });

    expect(restored.ok(), `restore: ${restored.status()} ${await restored.text()}`).toBeTruthy();
    const page = (await restored.json()).data;
    expect(page.draft.content).toEqual(VALID.fields.content);
    expect(page.state).toBe('PUBLISHED_WITH_DRAFT');
    expect(page.publishedRevisionId, 'the published revision is the one it was').toBe(before.publishedRevisionId);
    expect(page.version).toBeGreaterThan(before.version);
    expect(await publicHome(), 'the draft is not public').toBe(served);
  });

  test('the endpoints stay behind the login: no token and a bogus token are 401 through the proxy', async () => {
    const paths: Array<[string, string]> = [
      ['GET', '/api/admin/pages/export'],
      ['POST', '/api/admin/pages/import?mode=REPLACE'],
      ['POST', `/api/admin/pages/${homeId}/revisions/${revisionIds[0]}/restore`],
    ];

    for (const [method, path] of paths) {
      const request = { method, data: method === 'POST' ? '{}' : undefined };
      const anonymous = await api.fetch(path, { ...request, headers: { 'Content-Type': 'application/json' } });
      expect(anonymous.status(), `${method} ${path} without a token`).toBe(401);
      const bogus = await api.fetch(path, { ...request, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer not-a-real-jwt' } });
      expect(bogus.status(), `${method} ${path} with a bogus token`).toBe(401);
    }
  });
});
