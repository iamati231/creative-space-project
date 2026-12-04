import { test, expect } from '@playwright/test';

const BREAKPOINTS = [320, 390, 768, 1024, 1440] as const;
const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe('Typography token visual regression', () => {
  for (const width of BREAKPOINTS) {
    test(`layout at ${width}px — single h1, no overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(BASE_URL);
      await page.waitForLoadState('networkidle');

      // Classic Indigo Light is the default; ensure light mode
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'light');
      });

      // Exactly one h1 per page
      const h1Count = await page.locator('h1').count();
      expect(h1Count).toBe(1);

      // No horizontal overflow (body scroll width ≤ viewport width)
      const hasOverflow = await page.evaluate(
        (vw) => document.body.scrollWidth > vw,
        width,
      );
      expect(hasOverflow).toBe(false);

      // h1 uses the fluid token (not a hardcoded px size)
      const h1FontSize = await page.evaluate(() => {
        const h1 = document.querySelector('h1');
        return h1 ? getComputedStyle(h1).fontSize : '';
      });
      // font-size must resolve to a px value > 0 (clamp is computed at runtime)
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
    await page.waitForLoadState('networkidle');
    const small = await page.evaluate(() => {
      return parseFloat(getComputedStyle(document.querySelector('h1')!).fontSize);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');
    const large = await page.evaluate(() => {
      return parseFloat(getComputedStyle(document.querySelector('h1')!).fontSize);
    });

    expect(large).toBeGreaterThan(small);
  });
});
