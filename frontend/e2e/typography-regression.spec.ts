import { test, expect, type Page } from '@playwright/test';
import { typeTokens } from '../src/tokens/designTokens';

const BREAKPOINTS = [320, 390, 768, 1024, 1440] as const;
const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

/** Wait for page load and CSS token availability.
 *  --type-h1 is set by the design-token CSS file (not by ThemeContext JavaScript),
 *  so it is available as soon as the CSS loads — a reliable, synchronous render signal.
 *  Avoids document.fonts.ready (hangs when fonts fail to load), h1.waitFor (AOS
 *  opacity:0 makes h1 invisible to Playwright), and waiting for data-theme (ThemeContext
 *  sets it only after a backend API round-trip which may be absent in test environments). */
async function waitForReady(page: Page) {
  await page.waitForLoadState('load');
  await page.waitForFunction(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--type-h1').trim() !== ''
  );
}

// ── 1. No horizontal overflow at any breakpoint ────────────────────────────────
test.describe('No horizontal overflow at any breakpoint', () => {
  // Mobile emulation uses a fixed UA viewport (≈980 px) independent of setViewportSize,
  // and text-autosizing inflates sizes. These assertions are correct in the desktop project.
  test.skip(({ isMobile }) => !!isMobile, 'Desktop-project-only: mobile UA viewport semantics are unrelated to overflow correctness.');

  for (const width of BREAKPOINTS) {
    test(`no overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(BASE_URL);
      await waitForReady(page);

      const overflowing = await page.evaluate((vw: number) => {
        // Walk the ancestor chain: an element displaced by an AOS pre-animation
        // transform (translateX/Y before it enters the viewport) will have an
        // ancestor with aos-init but NOT aos-animate. Skip those elements.
        function hasAosPendingInChain(el: Element): boolean {
          let cur: Element | null = el;
          while (cur) {
            if (cur.classList.contains('aos-init') && !cur.classList.contains('aos-animate')) {
              return true;
            }
            cur = cur.parentElement;
          }
          return false;
        }

        const result: { tag: string; cls: string; right: number }[] = [];
        document.querySelectorAll<Element>('*').forEach(el => {
          const rect = el.getBoundingClientRect();
          if (rect.right > vw + 1) {
            if (!hasAosPendingInChain(el)) {
              result.push({
                tag: el.tagName,
                // SVG elements have className as SVGAnimatedString; getAttribute works on all elements.
                cls: (el.getAttribute('class') ?? '').slice(0, 80),
                right: Math.round(rect.right),
              });
            }
          }
        });
        return result;
      }, width);

      expect(
        overflowing,
        `Overflow at ${width}px: ${JSON.stringify(overflowing)}`,
      ).toHaveLength(0);
    });
  }
});

// ── 2. CSS custom properties match TypeScript token definitions ────────────────
test('CSS token values match designTokens.ts', async ({ page }) => {
  await page.goto(BASE_URL);
  await page.waitForLoadState('load');

  const tokenKeys = Object.keys(typeTokens) as (keyof typeof typeTokens)[];
  const cssValues = await page.evaluate((keys: string[]) => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(keys.map(k => [k, style.getPropertyValue(k).trim()]));
  }, tokenKeys);

  for (const key of tokenKeys) {
    const normalize = (s: string) => s.trim().replace(/\s+/g, ' ');
    expect(
      normalize(cssValues[key]),
      `Token ${key} CSS/TS mismatch`,
    ).toBe(normalize(typeTokens[key]));
  }
});

// ── 3. Computed font sizes at key breakpoints ──────────────────────────────────
test.describe('Computed font sizes', () => {
  // Mobile text-autosizing inflates computed sizes (e.g. 32 px → 46 px), making
  // pixel assertions unstable. The desktop project already covers these invariants.
  test.skip(({ isMobile }) => !!isMobile, 'Desktop-project-only: mobile UA text-autosizing inflates computed font sizes.');
  test('h1 hits clamp minimum (2 rem = 32 px) at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(BASE_URL);
    await waitForReady(page);
    const size = await page.locator('h1').evaluate(
      (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize),
    );
    // clamp(2rem, …, 3.5rem) at 320 px: preferred ≈ 32 px ≤ min 32 px → resolves to 32 px
    expect(size).toBeCloseTo(32, 0);
  });

  test('h1 hits clamp maximum (3.5 rem = 56 px) at 1440 px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE_URL);
    await waitForReady(page);
    const size = await page.locator('h1').evaluate(
      (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize),
    );
    // clamp(2rem, …, 3.5rem) at 1440 px: preferred ≈ 56 px ≥ max 56 px → resolves to 56 px
    expect(size).toBeCloseTo(56, 0);
  });

  test('h1 font-size scales between 320 px and 1440 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(BASE_URL);
    await waitForReady(page);
    const small = await page.locator('h1').evaluate(
      (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize),
    );

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE_URL);
    await waitForReady(page);
    const large = await page.locator('h1').evaluate(
      (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize),
    );

    expect(large).toBeGreaterThan(small);
  });

  test('all 9 type tokens are set and are clamp() values at 768 px', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto(BASE_URL);
    await page.waitForLoadState('load');

    const tokenKeys = Object.keys(typeTokens);
    const values = await page.evaluate((keys: string[]) => {
      const style = getComputedStyle(document.documentElement);
      return Object.fromEntries(keys.map(k => [k, style.getPropertyValue(k).trim()]));
    }, tokenKeys);

    for (const key of tokenKeys) {
      expect(values[key], `${key} should be set`).not.toBe('');
      expect(values[key], `${key} should be a clamp() value`).toMatch(/^clamp\(/);
    }
  });

  test('exactly one h1 on the page', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('load');
    await expect(page.locator('h1')).toHaveCount(1);
  });

  test('body uses --type-body token', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE_URL);
    await page.waitForLoadState('load');
    // At 1440px the clamp resolves to its max: 1.125rem = 18px
    const bodySize = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
    expect(bodySize).toBeCloseTo(18, 0);
  });
});

// ── 4. Visual regression snapshots (light + dark, two viewport widths) ─────────
// Baselines are generated with `yarn playwright test --update-snapshots`.
// Re-run with that flag whenever the visual design intentionally changes.
// First run on a new platform (Linux CI) also requires --update-snapshots.
test.describe('Visual regression', () => {
  async function setupPage(page: Page, width: number, height: number, theme: 'light' | 'dark') {
    await page.setViewportSize({ width, height });
    await page.goto(BASE_URL);
    await waitForReady(page);
    await page.evaluate((t: 'light' | 'dark') => {
      document.documentElement.setAttribute('data-theme', t);
    }, theme);
    // Let theme transitions settle
    await page.waitForTimeout(200);
  }

  test('light mode hero at 1440 px', async ({ page }) => {
    await setupPage(page, 1440, 900, 'light');
    await expect(page).toHaveScreenshot('hero-light-1440.png', { fullPage: false });
  });

  test('dark mode hero at 1440 px', async ({ page }) => {
    await setupPage(page, 1440, 900, 'dark');
    await expect(page).toHaveScreenshot('hero-dark-1440.png', { fullPage: false });
  });

  test('light mode hero at 390 px', async ({ page }) => {
    await setupPage(page, 390, 844, 'light');
    await expect(page).toHaveScreenshot('hero-light-390.png', { fullPage: false });
  });

  test('dark mode hero at 390 px', async ({ page }) => {
    await setupPage(page, 390, 844, 'dark');
    await expect(page).toHaveScreenshot('hero-dark-390.png', { fullPage: false });
  });
});
