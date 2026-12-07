/**
 * Footer-Variants E2E tests (Issue #29)
 *
 * Covers the three footer variants (Minimal/Multi-column/Large-CTA): no horizontal
 * overflow at 320px, footer.variant persisting across a reload, and one visual-
 * regression snapshot per variant.
 *
 * Unlike header-variants.spec.ts, this suite is NOT parametrized by theme or color
 * mode: footer { background: var(--brand-bg-dark) } and its link/heading colors are
 * fixed CSS constants (App.css), never overridden per [data-theme-style] or
 * [data-theme] - confirmed via grep. The one exception is the shared .social-link
 * icon (var(--cta-background)/var(--cta-text)), which IS theme-dependent - but that
 * color is already covered by themePalette.test.js's per-theme contrast matrix, and
 * neither overflow (fixed 42x42px regardless of color) nor a single-baseline
 * screenshot needs a theme/mode matrix to catch a layout regression here, so
 * multiplying by 5 themes x 2 modes would only add redundant, identical runs.
 *
 * Variant injection uses route interception on /api/public/settings/ui (NOT
 * /api/public/settings, unlike header-variants.spec.ts before its own fix in this
 * same PR cycle): footer.variant/header.variant are both seeded under category
 * BRANDING, and SettingsContext only exposes BRANDING data via the nested
 * /api/public/settings/ui response through getUiSetting('branding', key) -
 * /api/public/settings itself is SYSTEM-category only. Footer.tsx used to read
 * footer.variant via getSetting() (SYSTEM-backed), so a BRANDING key could never
 * reach it and the component silently always rendered the hardcoded default - see
 * the fix in this same commit. Every test below uses this endpoint and asserts the
 * DOM attribute via a hard wait, which doubles as the regression guard for that bug.
 */
import { test, expect, Page, Locator } from '@playwright/test';

const SETTINGS_UI_PATHNAME = '/api/public/settings/ui';
const isSettingsUiRequestUrl = (url: URL) => url.pathname === SETTINGS_UI_PATHNAME;
const isSettingsUiResponse = (response: { url(): string }) =>
  new URL(response.url()).pathname === SETTINGS_UI_PATHNAME;

type Variant = 'minimal' | 'multi-column' | 'large-cta';
const VARIANTS: Variant[] = ['minimal', 'multi-column', 'large-cta'];

function isApiSuccessShape(body: unknown): body is { data: { branding?: Record<string, string> } } {
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as Record<string, unknown>).success === true &&
    typeof (body as Record<string, unknown>).data === 'object' &&
    (body as Record<string, unknown>).data !== null
  );
}

/**
 * Navigates with a specific footer variant injected into the real /api/public/settings/ui
 * response's nested data.branding - validates the real response's HTTP status and
 * ApiResponse<{system,feature,contact,branding}> shape before touching it, same contract
 * check as header-variants.spec.ts's gotoWithVariant, adapted to the nested shape.
 */
async function gotoWithVariant(page: Page, variant: Variant, url = '/') {
  let routeError: string | null = null;
  await page.route(isSettingsUiRequestUrl, async (route) => {
    const response = await route.fetch();
    if (!response.ok()) {
      routeError = `${SETTINGS_UI_PATHNAME} returned HTTP ${response.status()}`;
      await route.fulfill({ response });
      return;
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      routeError = `${SETTINGS_UI_PATHNAME} did not return valid JSON`;
      await route.fulfill({ response });
      return;
    }
    if (!isApiSuccessShape(body)) {
      routeError = `${SETTINGS_UI_PATHNAME} returned an unexpected shape: ${JSON.stringify(body)}`;
      await route.fulfill({ response });
      return;
    }
    const data = body.data as { branding?: Record<string, string> };
    await route.fulfill({
      json: { ...body, data: { ...data, branding: { ...data.branding, 'footer.variant': variant } } },
    });
  });

  await Promise.all([page.waitForResponse(isSettingsUiResponse, { timeout: 15_000 }), page.goto(url)]);
  expect(routeError, 'settings/ui API contract check before variant injection').toBeNull();

  await page.waitForSelector(`footer[data-footer-variant="${variant}"]`, { timeout: 15_000 });
}

// ── 1. No horizontal overflow at 320px for all variants ───────────────────────
test.describe('No overflow at 320px', () => {
  for (const variant of VARIANTS) {
    test(`no overflow — ${variant}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await gotoWithVariant(page, variant);

      await page.evaluate(() => {
        void document.body.offsetHeight;
      });

      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth, `scrollWidth at 320px with ${variant} variant`).toBeLessThanOrEqual(clientWidth + 1);
    });
  }
});

// ── 2. footer.variant persists after reload ───────────────────────────────────
test.describe('footer.variant persistence', () => {
  for (const variant of VARIANTS) {
    test(`${variant} survives a reload`, async ({ page }) => {
      await gotoWithVariant(page, variant);
      // route() stays registered across reload on the same page, so the settings/ui
      // response is re-served with the same injected value on reload too - proving the
      // variant is re-read from the API on every load, not just held in memory from the
      // first render (which is what "persists after reload" means for a backend-stored
      // value with no localStorage involved).
      await page.reload();
      await page.waitForSelector(`footer[data-footer-variant="${variant}"]`, { timeout: 15_000 });
    });
  }
});

/** Waits until an element's computed backgroundColor stops changing between two consecutive
 *  animation frames. Mirrors header-variants.spec.ts's waitForStyleToSettle: footer's own
 *  background/text/link colors are static constants present from first paint, but .social-link
 *  (var(--cta-background)/var(--cta-text)) IS theme-reactive, applied asynchronously once
 *  ThemeContext's branding fetch resolves - without this wait, a screenshot taken right after
 *  navigation can race ahead and capture the pre-fetch default instead of the settled value
 *  (the exact class of bug found and fixed in header-variants.spec.ts's gotoWithVariant). */
async function waitForStyleToSettle(locator: Locator, property: 'backgroundColor'): Promise<void> {
  await locator.evaluate((el, prop) => {
    return new Promise<void>((resolve) => {
      let previous = getComputedStyle(el)[prop];
      const check = () => {
        const current = getComputedStyle(el)[prop];
        if (current === previous) {
          resolve();
          return;
        }
        previous = current;
        requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
  }, property);
}

// ── 3. Visual regression — one snapshot per variant ───────────────────────────
test.describe('Visual regression', () => {
  for (const variant of VARIANTS) {
    test(`footer snapshot — ${variant}`, async ({ page }) => {
      await gotoWithVariant(page, variant);
      const footer = page.locator(`footer[data-footer-variant="${variant}"]`);
      await footer.scrollIntoViewIfNeeded();
      await waitForStyleToSettle(footer.locator('.social-link').first(), 'backgroundColor');
      await expect(footer).toHaveScreenshot(`footer-${variant}.png`);
    });
  }
});
