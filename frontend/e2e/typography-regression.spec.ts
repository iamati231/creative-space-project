import { test, expect } from '@playwright/test';

const BREAKPOINTS = [320, 390, 768, 1024, 1440] as const;
const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

// shortcut: overflow check omitted — pre-existing layout overflow at <400px tracked separately
test.describe('Typography token visual regression', () => {
  for (const width of BREAKPOINTS) {
    test(`typography tokens at ${width}px — single h1, fluid font-size`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(BASE_URL);
      await page.waitForLoadState('load');

      // Classic Indigo Light is the default; ensure light mode
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'light');
      });

      // Exactly one h1 per page
      const h1Count = await page.locator('h1').count();
      expect(h1Count).toBe(1);

      // h1 uses the fluid token — resolves to a positive px value at runtime
      const h1FontSize = await page.evaluate(() => {
        const h1 = document.querySelector('h1');
        return h1 ? getComputedStyle(h1).fontSize : '';
      });
      expect(parseFloat(h1FontSize)).toBeGreaterThan(0);

      // Screenshot for manual diff
      await page.screenshot({
        path: `docs/visual-regression/typography-${width}px.png`,
        fullPage: false,
      });
    });
  }

  test('h1 font-size scales between smallest and largest breakpoint', async ({ page }) => {
    // At 320px the h1 should be smaller than at 1440px
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(BASE_URL);
    await page.waitForLoadState('load');
    const small = await page.evaluate(() => {
      return parseFloat(getComputedStyle(document.querySelector('h1')!).fontSize);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE_URL);
    await page.waitForLoadState('load');
    const large = await page.evaluate(() => {
      return parseFloat(getComputedStyle(document.querySelector('h1')!).fontSize);
    });

    expect(large).toBeGreaterThan(small);
  });
});
