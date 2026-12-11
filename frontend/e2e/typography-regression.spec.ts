import { test, expect, type Page } from '@playwright/test';
import { typeTokens, spaceTokens } from '../src/tokens/designTokens';
import { redrawPage } from './support/stablePage';

const BREAKPOINTS = [320, 390, 768, 1024, 1440] as const;
const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

/** Viewport heights matching common device aspect ratios. */
const VIS_HEIGHTS: Record<number, number> = {
  320: 568, 390: 844, 768: 1024, 1024: 768, 1440: 900,
};

/**
 * Wait for the page to be ready: DOM loaded, CSS tokens applied by ThemeContext,
 * and fonts loaded (or a 2 s fallback if the CDN is unreachable).
 *
 * --type-h1 is set by ThemeContext after React mounts. Waiting for it to be non-empty
 * is the earliest reliable signal that the app is fully initialised (tokens, branding,
 * theme applied). It is NOT set by static CSS — test failures caused by evaluating
 * computed styles before this resolves are a timing race, not a real regression.
 */
async function waitForReady(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  // --type-h1 is set by ThemeContext after the backend branding API responds.
  // 30 s is generous enough for cold CI startup; the full test timeout is 90 s.
  // Do NOT swallow this error — a screenshot taken before tokens are applied
  // is a different visual state and will cause baseline diffs on the next run.
  await page.waitForFunction(
    () => getComputedStyle(document.documentElement).getPropertyValue('--type-h1').trim() !== '',
    undefined,
    { timeout: 30000 },
  );
  // A failed/rate-limited content fetch renders this banner instead of throwing. Screenshots
  // and overflow checks must not silently run against that degraded page — fail loudly here so
  // the result is attributed to a content-load problem, not a false design/layout regression.
  if ((await page.locator('[data-testid="content-load-error-banner"]').count()) > 0) {
    throw new Error('Content failed to load (content-load-error-banner is visible) — check backend/API logs, this is not a design regression.');
  }
  // document.fonts.ready may hang when a font CDN is unreachable in CI.
  // Race against 2 s so tests are not blocked by slow/failed font fetches.
  await page.evaluate(() =>
    Promise.race([document.fonts.ready, new Promise<void>(r => setTimeout(r, 2000))])
  );
}

// ── 1. No horizontal overflow at any breakpoint ────────────────────────────────
test.describe('No horizontal overflow at any breakpoint', () => {
  for (const width of BREAKPOINTS) {
    test(`no overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(BASE_URL);
      await waitForReady(page);

      // Force all AOS animations to their completed state so elements sit at their
      // final layout position, not the pre-animation offset. Disabling transitions
      // ensures getBoundingClientRect() reflects the final layout immediately.
      await page.evaluate(() => {
        document.querySelectorAll<HTMLElement>('[data-aos]').forEach(el => {
          el.style.transition = 'none';
          el.style.animation = 'none';
          el.classList.add('aos-animate');
        });
        // Force a synchronous layout recalculation before the overflow check.
        void document.body.offsetHeight;
      });

      // documentElement.scrollWidth check: catches overflow even when
      // overflow-x:hidden clips individual element rects visually.
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        scrollWidth,
        `scrollWidth (${scrollWidth}) > clientWidth (${clientWidth}) at ${width}px`,
      ).toBeLessThanOrEqual(clientWidth + 1);

      // Per-element check: catches right-edge AND left-edge overflow.
      const overflowing = await page.evaluate((vw: number) => {
        const result: { tag: string; cls: string; right: number; left: number }[] = [];
        document.querySelectorAll<Element>('*').forEach(el => {
          const rect = el.getBoundingClientRect();
          if (rect.right > vw + 1 || rect.left < -1) {
            result.push({
              tag: el.tagName,
              // SVG elements expose className as SVGAnimatedString (not a string);
              // getAttribute('class') works on all element types.
              cls: (el.getAttribute('class') ?? '').slice(0, 80),
              right: Math.round(rect.right),
              left: Math.round(rect.left),
            });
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

// ── 2. CSS/TS token consistency: type tokens + space tokens ────────────────────
test('CSS token values match designTokens.ts', async ({ page }) => {
  await page.goto(BASE_URL);
  await waitForReady(page);

  // Check all type tokens and all space tokens against their TypeScript definitions.
  // Note: --type-small and --type-label are defined and consistent here but are not
  // yet applied to any CSS selectors (pre-existing gap, not introduced by this PR).
  const allTokens: Record<string, string> = { ...typeTokens, ...spaceTokens };
  const tokenKeys = Object.keys(allTokens);
  const cssValues = await page.evaluate((keys: string[]) => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(keys.map(k => [k, style.getPropertyValue(k).trim()]));
  }, tokenKeys);

  for (const key of tokenKeys) {
    // Strip all whitespace: browsers differ on spaces after commas in clamp() values
    // (e.g. Chrome/Windows keeps "clamp(2rem, 1.5rem + 2vw, 3rem)" but
    // Chromium/Linux returns "clamp(2rem,1.5rem + 2vw,3rem)").
    const normalize = (s: string) => s.replace(/\s/g, '');
    expect(
      normalize(cssValues[key]),
      `Token ${key} CSS/TS mismatch`,
    ).toBe(normalize(allTokens[key]));
  }
});

// ── 3. Computed font sizes at key breakpoints ──────────────────────────────────
test.describe('Computed font sizes', () => {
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
    await waitForReady(page);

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
    await waitForReady(page); // must wait for ThemeContext to set --type-body
    // At 1440px the clamp resolves to its max: 1.125rem = 18px
    const bodySize = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
    expect(bodySize).toBeCloseTo(18, 0);
  });

  test('branding fontSizeBase scales type tokens proportionally', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE_URL);
    await waitForReady(page);

    // Simulate a custom branding.fontSizeBase = 20px.
    // Cascade: --font-size-base → html { font-size } → 1rem → clamp min/max of type tokens.
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--font-size-base', '20px');
    });

    // At 1440px with 1rem = 20px:
    // clamp(20px, 0.964*20 + 0.179*14.4, 1.125*20) = clamp(20, 21.86, 22.5) = 21.86px
    // So body font-size must be strictly greater than the custom base.
    const bodySize = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
    expect(bodySize).toBeGreaterThan(20);
  });
});

// ── 4. Visual regression snapshots (light + dark, all 5 breakpoints) ──────────
// Baselines are generated with `yarn playwright test --update-snapshots`.
// Re-run with that flag whenever the visual design intentionally changes.
// First run on a new platform (Linux CI) requires the update-snapshots workflow.
test.describe('Visual regression', () => {
  for (const width of BREAKPOINTS) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${theme} mode hero at ${width} px`, async ({ page }) => {
        // Block Google Fonts so screenshots are deterministic across CI runs.
        // Web fonts change text metrics → reflow at narrow widths → 16-25 % pixel diff.
        await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
        // Set theme via localStorage before navigation so ThemeContext picks it
        // up during its own initialisation — no post-load DOM attribute override.
        await page.addInitScript((t: string) => localStorage.setItem('theme', t), theme);
        await page.setViewportSize({ width, height: VIS_HEIGHTS[width] });
        await page.goto(BASE_URL);
        await waitForReady(page);
        // Force all AOS animations to their completed state so elements sit at
        // their final layout position, not a mid-animation offset.
        await page.evaluate(() => {
          document.querySelectorAll<HTMLElement>('[data-aos]').forEach(el => {
            el.style.transition = 'none';
            el.style.animation = 'none';
            el.classList.add('aos-animate');
          });
          void document.body.offsetHeight;
        });
        // What the browser drew while the page was loading stays until something invalidates it, and the hero is what is on screen then: its
        // text came out a fraction of a pixel off in about 1 load of 30, whichever the moment the photo behind it arrived (7 of 200 loads at 320 px
        // failed against the baseline). Draw it afresh, as the other pixel comparisons do.
        await redrawPage(page);
        // Allow CSS transitions triggered by theme application to settle.
        await page.waitForTimeout(300);
        await expect(page).toHaveScreenshot(`hero-${theme}-${width}.png`, {
          fullPage: false,
          maxDiffPixelRatio: 0.02,
        });
      });
    }
  }
});
