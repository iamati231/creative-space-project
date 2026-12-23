import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * Image loading behaviour (#31, #64), checked against the requests and layout of a real
 * browser rather than against component props.
 *
 * Every Unsplash request is intercepted: the suite stays offline-safe, we learn exactly which
 * image URLs the browser asked for, and by answering with an SVG the test controls each
 * image's natural aspect ratio. `hold` keeps the answers back until the test releases them,
 * which is what allows measuring a box *before* its image has arrived.
 */

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const IMAGE_HOST = /^https:\/\/images\.unsplash\.com\//;
const FONT_HOSTS = /fonts\.(googleapis|gstatic)\.com/;
// Absence of a request can only be asserted after a grace period; presence is always polled.
const GRACE_MS = 500;

async function stubImages(page: Page, { width, height, hold = false }: { width: number; height: number; hold?: boolean }) {
  const requested: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  page.once('close', release); // never leave a route handler waiting on a closed page
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#789"/></svg>`;
  await page.route(IMAGE_HOST, async route => {
    requested.push(route.request().url());
    if (hold) await gate;
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
  });
  // Same as the other specs: web fonts swapping in later would add unrelated layout shift.
  await page.route(FONT_HOSTS, route => route.abort());
  return { requested, release };
}

/** Home with its content rendered. Resolves without waiting for `load`, which held images would block. */
async function openHome(page: Page) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.locator('#blog .blog-card img').first().waitFor({ state: 'attached' });
}

async function openFirstPost(page: Page) {
  await openHome(page);
  const href = await page.locator('#blog .blog-link').first().getAttribute('href');
  await page.goto(href!, { waitUntil: 'domcontentloaded' });
  await page.locator('.blog-hero-image').waitFor({ state: 'attached' });
}

/** Tokens applied (ThemeContext), no content error banner, and two frames rendered. */
async function settle(page: Page) {
  await page.waitForFunction(
    () => getComputedStyle(document.documentElement).getPropertyValue('--type-h1').trim() !== '',
    undefined,
    { timeout: 30000 },
  );
  await expect(page.locator('[data-testid="content-load-error-banner"]')).toHaveCount(0);
  await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

type ShiftWindow = Window & { __cls: number; __clsObserver: PerformanceObserver };
type ShiftEntry = { value: number; hadRecentInput: boolean };

async function watchLayoutShift(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as ShiftWindow;
    w.__cls = 0;
    w.__clsObserver = new PerformanceObserver(list => {
      for (const e of list.getEntries() as unknown as ShiftEntry[]) if (!e.hadRecentInput) w.__cls += e.value;
    });
    w.__clsObserver.observe({ type: 'layout-shift' });
  });
}

async function layoutShiftSoFar(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const w = window as unknown as ShiftWindow;
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    for (const e of w.__clsObserver.takeRecords() as unknown as ShiftEntry[]) if (!e.hadRecentInput) w.__cls += e.value;
    return w.__cls;
  });
}

const layoutBox = (el: Locator) => el.evaluate(node => ({ width: (node as HTMLElement).offsetWidth, height: (node as HTMLElement).offsetHeight }));
const isLoaded = (el: Locator) => el.evaluate(node => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth > 0);

// ── 1. Loading attributes ─────────────────────────────────────────────────────
test.describe('Image loading attributes', () => {
  test('home: content images are lazy, have alt text and no fabricated srcset', async ({ page }) => {
    await stubImages(page, { width: 400, height: 300 });
    await openHome(page);
    await page.locator('#about img.about-image-main').waitFor({ state: 'attached' });

    const images = await page.locator('img').evaluateAll(els => els.map(el => ({
      area: el.closest('#about, #blog')?.id ?? 'chrome',
      alt: el.getAttribute('alt'),
      loading: el.getAttribute('loading'),
      fetchPriority: el.getAttribute('fetchpriority'),
      variants: el.hasAttribute('srcset') || el.hasAttribute('sizes'),
    })));
    const content = images.filter(i => i.area !== 'chrome');
    expect(content.length, 'About image + blog cards').toBeGreaterThanOrEqual(2);

    images.forEach((img, i) => {
      expect(img.alt?.trim(), `img[${i}] (${img.area}) alt`).toBeTruthy();
      // The backend serves originals only: a srcset would point at URLs that do not exist.
      expect(img.variants, `img[${i}] (${img.area}) srcset/sizes`).toBe(false);
    });
    content.forEach((img, i) => {
      expect(img.loading, `content img[${i}] (${img.area}) loading`).toBe('lazy');
      // The hero background photo is preloaded via the nginx Link header; see hero-photo-preload.spec.ts.
      expect(img.fetchPriority, `content img[${i}] (${img.area}) fetchpriority`).toBeNull();
    });
  });

  test('blog detail: hero is eager with high fetch priority, related thumbnails are lazy and sized', async ({ page }) => {
    await stubImages(page, { width: 400, height: 300 });
    await openFirstPost(page);

    const hero = page.locator('.blog-hero-image');
    await expect(hero).toHaveAttribute('loading', 'eager');
    await expect(hero).toHaveAttribute('fetchpriority', 'high');
    await expect(hero).toHaveAttribute('alt', /\S/);

    const thumbs = page.locator('.blog-related-card img');
    expect(await thumbs.count(), 'related posts rendered').toBeGreaterThan(0);
    for (const thumb of await thumbs.all()) {
      await expect(thumb).toHaveAttribute('loading', 'lazy');
      await expect(thumb).not.toHaveAttribute('fetchpriority', /.*/);
      await expect(thumb).toHaveAttribute('alt', /\S/);
      await expect(thumb).toHaveAttribute('width', '92');
      await expect(thumb).toHaveAttribute('height', '70');
    }
  });
});

// ── 2. Layout stability ───────────────────────────────────────────────────────
// A 1:2 portrait differs from every reserved ratio, so a box that still depends on the loaded
// image's own size changes (and shifts the content below it) the moment the image arrives.
const RESERVE_CASES = [
  { name: 'About image', open: openHome, selector: '#about img.about-image-main' },
  { name: 'blog card image', open: openHome, selector: '#blog .blog-card img' },
  { name: 'blog detail hero', open: openFirstPost, selector: '.blog-hero-image' },
  { name: 'blog detail related thumbnail', open: openFirstPost, selector: '.blog-related-card img' },
];

test.describe('Space is reserved before images arrive', () => {
  for (const { name, open, selector } of RESERVE_CASES) {
    test(`${name}: box and page layout stay put when the image loads`, async ({ page }) => {
      const { release } = await stubImages(page, { width: 200, height: 400, hold: true });
      await open(page);
      await settle(page);
      const img = page.locator(selector).first();

      const before = await layoutBox(img);
      expect(before.height, 'box has height before its image arrives').toBeGreaterThan(0);

      await watchLayoutShift(page);
      await img.scrollIntoViewIfNeeded(); // lazy images only start loading near the viewport
      release();
      await expect.poll(() => isLoaded(img)).toBe(true);

      expect(await layoutBox(img)).toEqual(before);
      expect(await layoutShiftSoFar(page), 'layout shift caused by the image arriving').toBe(0);
    });
  }
});

// ── 3. Network behaviour ──────────────────────────────────────────────────────
test.describe('Images are requested only when needed', () => {
  test('blog images far below the fold wait until they approach the viewport', async ({ page }) => {
    const { requested } = await stubImages(page, { width: 400, height: 300 });
    // Push the blog ~6000px down: beyond Chromium's lazy-load distance on any connection type.
    // The blog only renders once the content API answers, i.e. after DOMContentLoaded. A <link>, not
    // a <style>: CSP's style-src allows 'self' but not unsafe-inline (#84).
    const PUSH_DOWN_PATH = '/__e2e-blog-pushdown.css';
    await page.route((url) => url.pathname === PUSH_DOWN_PATH, (route) => route.fulfill({ contentType: 'text/css', body: '#blog { margin-top: 6000px !important; }' }));
    await page.addInitScript((href) => {
      document.addEventListener('DOMContentLoaded', () => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
      });
    }, PUSH_DOWN_PATH);
    await openHome(page);

    const cards = page.locator('#blog .blog-card img');
    const urls = await cards.evaluateAll(els => els.map(el => (el as HTMLImageElement).src));
    await page.waitForTimeout(GRACE_MS);
    expect(requested.filter(u => urls.includes(u)), 'blog images requested at page load').toEqual([]);

    await cards.first().scrollIntoViewIfNeeded();
    await expect.poll(() => requested).toContain(urls[0]);
  });

  test('portfolio: only the visible slide image is requested; the next one loads on demand', async ({ page }) => {
    const { requested } = await stubImages(page, { width: 400, height: 300 });
    // Inactive slides carry no inline image, so their URLs come from the content API, not the DOM.
    const body = await (await page.request.get('/api/public/content?lang=de')).json();
    const raw = body.data['content.portfolio.slides'];
    const slides: { bg: string }[] = typeof raw === 'string' ? JSON.parse(raw) : raw;
    expect(slides.length, 'seeded portfolio slides').toBeGreaterThanOrEqual(3);
    const urls = slides.map(s => s.bg);
    const slideRequests = () => requested.filter(u => urls.includes(u));

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    // Hovering pauses autoplay, so the 4 s tick cannot advance the slider mid-test.
    await page.locator('#portfolio .slider-wrapper').hover();
    await expect.poll(slideRequests).toContain(urls[0]);
    await page.waitForTimeout(GRACE_MS);
    expect(slideRequests(), 'slide images requested at page load').toEqual([urls[0]]);

    await page.locator('#portfolio .slider-btn').last().click();
    await expect.poll(slideRequests).toEqual([urls[0], urls[1]]);
  });
});
