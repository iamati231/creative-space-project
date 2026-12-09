import { test, expect } from '@playwright/test';
import {
  TRACKER_HOST,
  clickTheHostileLinks,
  findDangerousUrls,
  hostileScript,
  serveContent,
  trackRequestsToTheTracker,
  useLanguage,
  withHostileContent,
  withValidContent,
} from './support/urlSafety';

/**
 * Stored XSS through admin-editable URLs, on the live site. The site writes values from the settings and the
 * translations into href, src and CSS url(): a `javascript:` link saved there ran in the site's origin when a visitor
 * clicked it, and a quote and bracket in a background URL made the browser fetch a second, attacker-chosen address.
 *
 * These tests run against the production build on the real stack. Stored hostile values (what the database may hold from
 * before the backend checked them) are inert when the site renders them, in the settings and in a translation: the
 * element is there, the dangerous URL is not. Valid links and images are rendered as stored.
 *
 * They replace the public responses in the browser (page.route) with the real response plus hostile values: nothing is
 * written to the database, so the other specs, which compare screenshots of the seeded content, are not affected. The
 * admin side (live preview, admin API) is url-safety-admin.spec.ts.
 */

test.describe('URL safety: stored values on the live site', () => {
  test('hostile links and images in the content settings are inert', async ({ page }) => {
    const trackerHits = trackRequestsToTheTracker(page);
    await useLanguage(page, 'de');
    await serveContent(page, withHostileContent);

    await page.goto('/');
    await expect(page.getByText('Kontakt aufnehmen').first()).toBeVisible();
    await expect(page.getByText('E2E Karten').first()).toBeAttached();

    // The elements are rendered (the test is not passing because the page broke) ...
    await expect(page.getByText('Portfolio entdecken').first()).toBeVisible();
    await expect(page.getByText('E2E Los').first()).toBeAttached();
    // ... and none of them carries an address that runs or leaves.
    expect(await page.evaluate(findDangerousUrls, TRACKER_HOST)).toEqual([]);

    await clickTheHostileLinks(page, ['Kontakt aufnehmen', 'Portfolio entdecken']);
    await page.getByText('E2E Los', { exact: true }).first().click({ force: true });
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
    expect(trackerHits).toEqual([]);
  });

  test('hostile links in a translation are inert', async ({ page }) => {
    const trackerHits = trackRequestsToTheTracker(page);
    await useLanguage(page, 'en');
    await page.route(/\/api\/public\/translations\/en$/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({
        response,
        json: {
          ...body,
          data: {
            ...body.data,
            'content.hero.buttons.primary.href': hostileScript('i18n-hero'),
            'content.header.navLinks.1.href': hostileScript('i18n-nav'),
            'content.about.image.src': hostileScript('i18n-about'),
          },
        },
      });
    });
    const translationsLoaded = page.waitForResponse(/\/api\/public\/translations\/en$/);

    await page.goto('/');
    await translationsLoaded;
    await expect(page.locator('.hero-buttons a').first()).toBeVisible();

    expect(await page.evaluate(findDangerousUrls, TRACKER_HOST)).toEqual([]);
    await page.locator('.hero-buttons a').first().click();
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
    expect(trackerHits).toEqual([]);
  });

  test('valid links and images are rendered as they are stored', async ({ page }) => {
    await useLanguage(page, 'de');
    await serveContent(page, withValidContent);

    await page.goto('/');
    await expect(page.locator('.hero-buttons a').first()).toBeVisible();

    const hrefs = await page.locator('a[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    expect(hrefs).toContain('https://example.org/start?a=1&b=2#top');
    expect(hrefs).toContain('/impressum');
    expect(hrefs).toContain('mailto:hallo@example.org?subject=Hallo');
    expect(hrefs).toContain('tel:+4930123456');
    expect(hrefs).toContain('#contact');

    const sources = await page.locator('img[src]').evaluateAll((images) => images.map((i) => i.getAttribute('src')));
    expect(sources.some((src) => src === '/api/public/assets/e2e-team.png')).toBeTruthy();
    const styles = await page.locator('[style*="url("]').evaluateAll((els) => els.map((e) => e.getAttribute('style')));
    expect(styles.some((style) => style?.includes('https://example.org/slide.png'))).toBeTruthy();
  });
});
