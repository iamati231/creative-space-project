import { test, expect } from '@playwright/test';
import { makeDeterministic, openSettled, photographHome, pixelDelta } from './support/stablePage';

/**
 * Epic #24, issue #34 (34c): the home page the PageRenderer draws is, to the pixel, the home page the site drew before it
 * (acceptance criterion: a pixel delta of at most 1 %, from the Settings adapter and from the mirror API).
 *
 *  - What varies by itself (CDN fonts, photos from another host, the slider's timer, AOS, the rasteriser on a very tall page) is held still
 *    by `makeDeterministic`, `openSettled` and the device scale below. The first test is the control that this works: two photographs of one page differ in at most 0.01 % of the
 *    pixels (the little that remains is rasterisation noise at the edge of a semi-transparent button), 100 times less than the criterion.
 *  - In the same run the page the mirror feeds (`/?mirror=home`) is compared with the page the Settings feed (`/`): any platform.
 *  - The baseline is a full-page photograph of the site as it was BEFORE the renderer (the unchanged 34b build), taken the way CI
 *    renders (Linux, the fonts of the runner). Both ways of feeding the renderer are compared with that one picture. The baselines
 *    exist for Linux only, like the ones of the other visual specs: CI is the authority for them.
 */

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';
const CRITERION = 0.01; // the acceptance criterion: a pixel delta of at most 1 %
const NOISE = 0.0001; // what two photographs of one page may differ by: 1 % of the criterion

// German: the mirror entry draws the source language (see pages-migration.spec.ts). One device pixel per CSS pixel: the home page on a phone is
// 8229 CSS px tall, and at the phone's device scale (2.625) that is more than the 16384 px Chromium can rasterise in one piece, where two
// photographs of the same page differed in up to 1.2 % of their pixels (ten rounds; at one device pixel per CSS pixel: none in ten rounds).
test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

test.describe('home page pixels (#34c)', () => {
  test('the controls hold: two photographs of the same page are the same picture', async ({ context, baseURL }) => {
    const first = await photographHome(context, baseURL!, '/');
    const second = await photographHome(context, baseURL!, '/');

    const delta = await pixelDelta(context, first, second);
    expect(delta, `two photographs of one page differ in ${(delta * 100).toFixed(4)} % of the pixels: the comparisons would flake`).toBeLessThanOrEqual(NOISE);
  });

  test.describe('against the site before the renderer', () => {
    test.skip(process.platform !== 'linux', 'The baselines are rendered the way CI renders (Linux); the fonts differ on other systems');

    test('the page the Settings feed is the same picture (delta of at most 1 %)', async ({ page, baseURL }) => {
      await makeDeterministic(page, baseURL!);
      await openSettled(page, '/');

      await expect(page).toHaveScreenshot('home.png', { fullPage: true, animations: 'disabled', maxDiffPixelRatio: CRITERION });
    });
  });

  test.describe('the mirror', () => {
    test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

    test.beforeAll(async ({ playwright }, testInfo) => {
      // The mirror is built at startup; this run only makes sure it is there and current (it changes nothing when it is).
      const api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
      const login = await api.post('/api/auth/login', { data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD } });
      expect(login.ok(), `admin login: ${login.status()}`).toBeTruthy();
      const headers = { Authorization: `Bearer ${(await login.json()).data.token}` };
      const run = await api.post('/api/admin/pages/migration/run', { headers });
      expect(run.ok(), `migration run: ${run.status()} ${await run.text()}`).toBeTruthy();
      await api.dispose();
    });

    test('draws the same picture as the page the Settings feed (delta of at most 1 %)', async ({ context, baseURL }) => {
      const fromSettings = await photographHome(context, baseURL!, '/');
      const fromMirror = await photographHome(context, baseURL!, '/?mirror=home');

      const delta = await pixelDelta(context, fromSettings, fromMirror);
      expect(delta, `the mirror's page differs from the Settings' page in ${(delta * 100).toFixed(4)} % of the pixels`).toBeLessThanOrEqual(CRITERION);
    });

    test('the comparison can fail: another text in the page the API serves shows in the pixels', async ({ context, baseURL }) => {
      const fromSettings = await photographHome(context, baseURL!, '/');
      let replaced = 0;
      await context.route('**/api/pages/home', async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(/Wir gestalten digitale Erlebnisse/g, () => {
          replaced++;
          return 'Wir bauen digitale Erlebnisse';
        });
        await route.fulfill({ response, body });
      });
      const fromChangedMirror = await photographHome(context, baseURL!, '/?mirror=home');

      expect(replaced, 'the control changed no text: is the hero title still the seeded one?').toBeGreaterThan(0);
      const delta = await pixelDelta(context, fromSettings, fromChangedMirror);
      expect(delta, 'one changed title is not seen: the pixel comparison is blind').toBeGreaterThan(NOISE);
    });

    test.describe('against the site before the renderer', () => {
      test.skip(process.platform !== 'linux', 'The baselines are rendered the way CI renders (Linux); the fonts differ on other systems');

      test('the page the pages API feeds is the same picture (delta of at most 1 %)', async ({ page, baseURL }) => {
        await makeDeterministic(page, baseURL!);
        await openSettled(page, '/?mirror=home');

        await expect(page).toHaveScreenshot('home.png', { fullPage: true, animations: 'disabled', maxDiffPixelRatio: CRITERION });
      });
    });
  });
});
