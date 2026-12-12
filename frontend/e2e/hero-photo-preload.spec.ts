/**
 * The photo of the default hero is the CSS background of `.hero`: a browser finds it only after the bundle has run and the API has
 * answered. nginx sends it ahead, in the `Link` header of the home document (frontend/nginx.conf; who sets the header and what it says
 * is src/components/heroPhotoPreload.test.js's). What a real browser does with it, in front of the nginx of the stack, is pinned here,
 * with no route and no stub on purpose: a route switches the HTTP cache off, and the cache is what makes a preload and the later
 * request for the same address one request.
 *  - the home document carries the header: a preload of an image, with a high priority, of the very photo the hero draws;
 *  - the browser asks for that photo once, with a high priority, before the hero is on the page: the header found it, not the stylesheet;
 *  - a page that is not the home page gets no header and asks for no photo.
 */
import { test, expect, type Page } from '@playwright/test';

const PHOTO = 'photo-1460925895917';

/** The DevTools protocol sees what the browser does with the photo. It has to listen before the first request, so before the page opens. */
async function watchPhoto(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const sent: { id: string; at: number; priority: string; initiator: string }[] = [];
  const events: string[] = [];
  cdp.on('Network.requestWillBeSent', ({ requestId, wallTime, request, initiator, redirectResponse }) => {
    if (!request.url.includes(PHOTO) || redirectResponse) return;
    sent.push({ id: requestId, at: wallTime * 1000, priority: request.initialPriority, initiator: `${initiator.type} ${initiator.url ?? ''}`.trim() });
  });
  cdp.on('Network.resourceChangedPriority', ({ requestId, newPriority }) => events.push(`${requestId} is now ${newPriority}`));
  cdp.on('Network.loadingFailed', ({ requestId, errorText }) => events.push(`${requestId} failed: ${errorText}`));
  await cdp.send('Network.enable');
  // The moment from which the stylesheet could ask for the photo: section#hero is on the page.
  await page.addInitScript(() => {
    new MutationObserver((_, watcher) => {
      if (!document.querySelector('section#hero')) return;
      (window as any).__heroAt = Date.now();
      watcher.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  return { sent, events };
}

/** The Link header of the document at `path` (Playwright lower-cases the names), undefined when it has none. */
async function linkOf(page: Page, path: string): Promise<string | undefined> {
  return (await page.goto(path))!.headers()['link'];
}

test('the home document carries a Link header: a preload, of an image, with a high priority, of the photo the hero draws', async ({ page }) => {
  const link = await linkOf(page, '/');
  const [, address, params = ''] = /^<([^>]+)>\s*;\s*(.*)$/.exec((link ?? '').trim()) ?? [];
  expect(address, `the Link header of "/" is: ${link ?? 'missing'}`).toBeTruthy();
  expect(params.replace(/"/g, '').split(/\s*;\s*/)).toEqual(expect.arrayContaining(['rel=preload', 'as=image', 'fetchpriority=high']));
  const drawn = await page.locator('section#hero').evaluate((hero) => /url\("([^"]+)"\)/.exec(getComputedStyle(hero).backgroundImage)?.[1]);
  expect(address, 'the photo the default hero draws (has the home page of the stack the default hero?)').toBe(drawn);
});

test('the browser asks for the photo once, with a high priority, before the hero is on the page', async ({ page }) => {
  const photo = await watchPhoto(page);
  await page.goto('/');
  await page.locator('section#hero').waitFor();
  await page.waitForLoadState('networkidle');
  const unreachable = photo.events.filter((event) => /NAME_NOT_RESOLVED|INTERNET_DISCONNECTED/.test(event));
  test.skip(unreachable.length > 0, `the photo is on another host and this machine cannot reach it: ${unreachable}`);

  const seen = JSON.stringify(photo);
  expect(photo.sent, `the browser asks for the photo once: ${seen}`).toHaveLength(1);
  expect(['High', 'VeryHigh'], `the priority of that request: ${seen}`).toContain(photo.sent[0].priority);
  const heroAt = await page.evaluate(() => (window as any).__heroAt);
  expect(photo.sent[0].at, `the request goes out before the hero is on the page: ${seen}`).toBeLessThan(heroAt);
});

test('another page gets no Link header and asks for no photo', async ({ page }) => {
  const photo = await watchPhoto(page);
  expect(await linkOf(page, '/admin/login'), 'the Link header of /admin/login').toBeUndefined();
  await expect(page.getByTestId('admin-username-input')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(photo.sent, 'requests for the photo on a page that has no hero').toEqual([]);
});
