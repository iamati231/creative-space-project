/**
 * Services section variants (#36): default, bento, list, split.
 *
 * What is pinned here:
 *  - no horizontal overflow at 320 px for any variant;
 *  - Bento: tab order follows DOM order (no CSS `order` swaps);
 *  - visual regression baselines for the 4 variants in light and dark mode (Classic Indigo).
 */
import { test, expect } from '@playwright/test';
import { MODES } from './support/themeMatrix';
import { VARIANTS, openServices, type ServicesVariant } from './support/servicesPage';

test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

// ── Overflow ─────────────────────────────────────────────────────────────────

test.describe('no horizontal overflow at 320 px', () => {
  for (const variant of VARIANTS) {
    test(variant, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await openServices(page, baseURL!, variant);

      const overflow = await page.evaluate(() => {
        const section = document.querySelector('section#services') as HTMLElement;
        return {
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          section: section ? section.scrollWidth - section.clientWidth : -1,
        };
      });
      expect(overflow.page, `page overflow — variant ${variant}`).toBeLessThanOrEqual(1);
      expect(overflow.section, `section overflow — variant ${variant}`).toBeLessThanOrEqual(1);
    });
  }
});

// ── Bento: tab order ──────────────────────────────────────────────────────────

test('bento: tab order follows DOM order (no CSS reorder)', async ({ page, baseURL }) => {
  await openServices(page, baseURL!, 'bento');

  const cards = page.locator('.services-bento__grid .service-card');
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);

  for (let i = 0; i < count; i++) {
    const order = await cards.nth(i).evaluate((el) => getComputedStyle(el).order);
    expect(order, `card ${i} must not use CSS order`).toBe('0');
  }
});

// ── Visual regression ─────────────────────────────────────────────────────────
// shortcut: baselines need to be generated on Linux first; run update-snapshots.yml
// on this branch (once the workflow is on main) or via the Docker recipe in
// docs/runbook, then remove test.fixme.

for (const variant of VARIANTS) {
  for (const mode of MODES) {
    test.fixme(`${variant} ${mode} — visual baseline`, async ({ page, baseURL }) => {
      await openServices(page, baseURL!, variant as ServicesVariant, { theme: 'classic', mode });
      const section = page.locator('section#services');
      await expect(section).toBeVisible();
      await expect(section).toHaveScreenshot(`services-${variant}-${mode}.png`, { maxDiffPixelRatio: 0.01 });
    });
  }
}
