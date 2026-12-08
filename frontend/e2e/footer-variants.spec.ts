/**
 * Footer-Variants E2E tests (Issue #29)
 *
 * Covers the three footer variants (Minimal/Multi-column/Large-CTA): no horizontal
 * overflow at 320px, footer.variant persisting across a reload, and one visual-
 * regression snapshot per variant.
 *
 * Unlike header-variants.spec.ts, this suite is NOT parametrized by theme or color
 * mode: footer { background: var(--brand-bg-dark) } and its link/heading colors are
 * not re-themed per [data-theme] (site light/dark toggle) - confirmed via grep.
 * They DO still come from whichever theme preset is active, though (--brand-bg-dark
 * is a resolved CSS custom property, not a hardcoded value) - the screenshot test
 * below pins theme.active and clears every color override so the rendered colors
 * are deterministic regardless of what a given environment's database actually has
 * saved (a real failure found in CI: a baseline generated against a local dev DB
 * with leftover manual branding edits didn't match a fresh install's colors).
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

// ThemeContext (CSS color vars like --brand-bg-dark/--cta-background) does NOT read
// /api/public/settings/ui - it fetches branding independently via its own dedicated
// endpoint (api.fetchBranding() -> GET /api/public/branding, a flat ApiResponse<Map<string,
// string>>). Pinning only the /ui response (as this test used to) leaves ThemeContext
// reading the real, unpinned DB values, so the rendered colors silently stayed whatever a
// given environment's DB has saved - this second route closes that gap.
const BRANDING_PATHNAME = '/api/public/branding';
const isBrandingRequestUrl = (url: URL) => url.pathname === BRANDING_PATHNAME;

type Variant = 'minimal' | 'multi-column' | 'large-cta';
const VARIANTS: Variant[] = ['minimal', 'multi-column', 'large-cta'];

// Pins the resolved palette to the seeded default preset ('classic'), so the Visual
// regression screenshots below render identically regardless of what a given database
// actually has saved. The 6 base (light) color keys are NOT blanked like the rest: unlike
// the newer *Dark/cta*/link*/focusRing* keys (seeded as '' = "no override, derive from
// preset" - see SettingsSeeder/themePalette's overrideOrNull), these 6 have always had
// real, non-empty seeded defaults (SettingsSeeder.init("branding.primaryColor", "#4338CA",
// ...) etc., matching classic's own values) - blanking them instead falls through to
// themePalette.ts's unrelated FALLBACK constant (#6366f1 etc.), not classic's real colors.
const CLASSIC_BASE_COLORS: Record<string, string> = {
  'branding.primaryColor': '#4338CA',
  'branding.secondaryColor': '#7C3AED',
  'branding.accentColor': '#DB2777',
  'branding.backgroundColor': '#F8FAFC',
  'branding.surfaceColor': '#FFFFFF',
  'branding.textColor': '#0F172A',
};
// Every other theme-color key is seeded as '' ("no override, derive from preset") -
// blanking them makes resolvePalette derive them the same way a fresh install would.
const EMPTY_OVERRIDE_KEYS = [
  'backgroundColorDark', 'surfaceColorDark', 'textColorDark',
  'primaryColorDark', 'secondaryColorDark', 'accentColorDark',
  'ctaBackgroundColor', 'ctaBackgroundColorDark', 'ctaTextColor', 'ctaTextColorDark',
  'linkColor', 'linkColorDark', 'focusRingColor', 'focusRingColorDark',
];
const PINNED_THEME_OVERRIDES: Record<string, string> = {
  'branding.theme.active': 'classic',
  ...CLASSIC_BASE_COLORS,
  ...Object.fromEntries(EMPTY_OVERRIDE_KEYS.map((key) => [`branding.${key}`, ''])),
};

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
      json: {
        ...body,
        data: {
          ...data,
          branding: { ...data.branding, ...PINNED_THEME_OVERRIDES, 'footer.variant': variant },
        },
      },
    });
  });

  await page.route(isBrandingRequestUrl, async (route) => {
    const response = await route.fetch();
    if (!response.ok()) {
      routeError = `${BRANDING_PATHNAME} returned HTTP ${response.status()}`;
      await route.fulfill({ response });
      return;
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      routeError = `${BRANDING_PATHNAME} did not return valid JSON`;
      await route.fulfill({ response });
      return;
    }
    if (!isApiSuccessShape(body)) {
      routeError = `${BRANDING_PATHNAME} returned an unexpected shape: ${JSON.stringify(body)}`;
      await route.fulfill({ response });
      return;
    }
    await route.fulfill({
      json: { ...body, data: { ...(body.data as Record<string, string>), ...PINNED_THEME_OVERRIDES } },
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
      // Linux baselines are generated locally (no bare ubuntu-latest + `playwright install
      // --with-deps` box available here) and don't byte-match GH Actions' own runner: diff
      // images confirm the mismatch is confined to text/icon glyph edges (anti-aliasing/text
      // metrics differ slightly between environments) - fill/background colors match exactly.
      // CI's observed ratios top out around 0.05; this keeps real regressions (which would
      // affect far more than text edges) failing while absorbing that cross-environment noise.
      await expect(footer).toHaveScreenshot(`footer-${variant}.png`, { maxDiffPixelRatio: 0.08 });
    });
  }
});
