/**
 * Footer-Variants E2E tests (Issue #29)
 *
 * Covers the three footer variants (Minimal/Multi-column/Large-CTA): no horizontal
 * overflow at 320px, footer.variant persisting (both a mocked reload and a real admin
 * save/reload round-trip), the full theme x color-mode matrix for footer's background
 * and CTA colors, and one visual-regression snapshot per variant.
 *
 * Unlike header-variants.spec.ts, footer's own background/link/heading colors are not
 * re-themed per [data-theme] (site light/dark toggle) - confirmed via grep. They DO still
 * come from whichever theme preset is active, though (--brand-bg-dark is a resolved CSS
 * custom property, not a hardcoded value - see the "Footer variant x theme x color mode"
 * describe block below). The screenshot/overflow/persistence tests pin theme.active to
 * classic and clear every color override so their rendered colors are deterministic
 * regardless of what a given environment's database actually has saved (a real failure
 * found in CI: a baseline generated against a local dev DB with leftover manual branding
 * edits didn't match a fresh install's colors).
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
import { resolvePalette } from '../src/utils/themePalette';
import { TOP_THEME_TEMPLATES } from '../src/config/themeTemplates';

// Requires a running backend/frontend and an admin account whose credentials are supplied via
// env vars - never hardcoded here. Same convention as header-variants.spec.ts; see
// .github/workflows/ci.yml for how CI provisions a dedicated, CI-only test admin.
const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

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
const isBrandingResponse = (response: { url(): string }) =>
  new URL(response.url()).pathname === BRANDING_PATHNAME;

type Variant = 'minimal' | 'multi-column' | 'large-cta';
const VARIANTS: Variant[] = ['minimal', 'multi-column', 'large-cta'];

type Theme = 'classic' | 'ocean' | 'minimal' | 'sunset' | 'forest';
const THEMES: Theme[] = ['classic', 'ocean', 'minimal', 'sunset', 'forest'];

// None of the 5 built-in presets (frontend/src/config/themeTemplates.ts) define a cta*/link*/
// focusRing* override - confirmed via grep - so these are always seeded as '' ("no override,
// derive from the theme's own colors" - see themePalette.ts's overrideOrNull). Blanking them
// here guards against a *different*, already-customized value leaking in from whatever a given
// database actually has saved (the same real failure the file header comment describes),
// independent of which theme is being pinned below.
const EMPTY_OVERRIDE_KEYS = [
  'ctaBackgroundColor', 'ctaBackgroundColorDark', 'ctaTextColor', 'ctaTextColorDark',
  'linkColor', 'linkColorDark', 'focusRingColor', 'focusRingColorDark',
];

/** Pins every theme-color key to one of the 5 real, built-in presets instead of a hand-copied
 *  color dict, so the resolved palette can never drift from what TOP_THEME_TEMPLATES actually
 *  defines - and so any of the 5 presets, not just classic, can be pinned for a deterministic
 *  screenshot or assertion. */
function overridesFor(theme: Theme): Record<string, string> {
  const preset = TOP_THEME_TEMPLATES.find((t) => t.id === theme);
  if (!preset) throw new Error(`Unknown theme preset: ${theme}`);
  return {
    'branding.theme.active': theme,
    ...preset.values,
    ...Object.fromEntries(EMPTY_OVERRIDE_KEYS.map((key) => [`branding.${key}`, ''])),
  };
}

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
 * Navigates with a specific footer variant and theme preset injected into the real
 * /api/public/settings/ui and /api/public/branding responses - validates each response's HTTP
 * status and ApiResponse shape before touching it, same contract check as
 * header-variants.spec.ts's gotoWithVariant, adapted to settings/ui's nested data.branding.
 */
async function gotoWithVariant(page: Page, variant: Variant, theme: Theme = 'classic', url = '/') {
  const overrides = overridesFor(theme);
  // The branding fetch that sets --brand-bg-dark (ThemeContext's loadBranding) is separate from
  // and can resolve after the settings/ui fetch that drives data-footer-variant - this is the
  // exact race header-variants.spec.ts found and fixed (5 themes' worth of assertions all
  // genuinely passed while screenshots came out byte-identical, because the page was read
  // before the async theme actually propagated). Waiting for the real, computed --brand-bg-dark
  // to match this theme's own resolved value - instead of a fixed timeout or "the DOM now has a
  // variant attribute" - closes that same race here.
  const expectedDarkBg = resolvePalette(overrides).dark.background;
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
          branding: { ...data.branding, ...overrides, 'footer.variant': variant },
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
      json: { ...body, data: { ...(body.data as Record<string, string>), ...overrides } },
    });
  });

  await Promise.all([
    page.waitForResponse(isSettingsUiResponse, { timeout: 15_000 }),
    page.waitForResponse(isBrandingResponse, { timeout: 15_000 }),
    page.goto(url),
  ]);
  expect(routeError, 'settings/branding API contract check before variant/theme injection').toBeNull();

  await page.waitForSelector(`footer[data-footer-variant="${variant}"]`, { timeout: 15_000 });
  await page.waitForFunction(
    (expected) => getComputedStyle(document.documentElement).getPropertyValue('--brand-bg-dark').trim().toLowerCase() === expected,
    expectedDarkBg.toLowerCase(),
    { timeout: 15_000 }
  );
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

/** Waits until an element's computed backgroundColor stops changing, via the browser's own
 *  transitionend event rather than polling computed style across animation frames. Mirrors
 *  header-variants.spec.ts's identically-named helper and its own documented reasoning:
 *  App.css puts `transition: background-color 0.3s ease` on .social-link (var(--cta-background)
 *  is theme-reactive, applied asynchronously once ThemeContext's branding fetch resolves), and
 *  polling two consecutive frames for equality (the previous approach here) can resolve on a
 *  transient frame where two samples of an in-flight transition happen to stringify the same -
 *  a confirmed, reproducible flake there, not a hypothetical one. transitionend is the browser's
 *  own authoritative "this transition finished" signal, so it can't resolve early; the timeout
 *  is only a fallback for when no transition is in flight at all. */
async function waitForStyleToSettle(locator: Locator, property: 'backgroundColor'): Promise<void> {
  const cssProperty = 'background-color';
  await locator.evaluate((el, cssProp) => {
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        el.removeEventListener('transitionend', onEnd);
        resolve();
      };
      const onEnd = (e: TransitionEvent) => {
        // transitionend bubbles: a descendant with its own same-named transition must not
        // satisfy this element's own settle-wait.
        if (e.target === el && e.propertyName === cssProp) finish();
      };
      el.addEventListener('transitionend', onEnd);
      setTimeout(finish, 500);
    });
  }, cssProperty);
}

// ── 3. Footer variant × theme × color mode ────────────────────────────────────
// CTA colors (.social-link, var(--cta-background)/var(--cta-text)) are both theme- AND mode-
// reactive (theme.css: --cta-background resolves to --cta-background-light/-dark depending on
// [data-theme]) - today's suite only ever exercised the classic/light combination. applyPaletteVars
// (themePalette.ts) sets BOTH the -light and -dark suffixed custom properties unconditionally
// on every load, regardless of which mode is currently active, so both can be read from a single
// page load per theme - no need for a separate navigation per mode (unlike header-variants.spec.ts,
// where the rendered header itself visibly differs per mode). Checking the resolved custom
// *property string* (not the rendered element's computed backgroundColor) also sidesteps
// resolveCtaFill's gradient case (a linear-gradient() has no single backgroundColor to read) -
// this is the same propagation check gotoWithVariant's own readiness gate performs for
// --brand-bg-dark, just reused for the values that actually vary by mode too.
test.describe('Footer variant × theme × color mode', () => {
  for (const theme of THEMES) {
    test(`${theme}: footer bg and CTA colors match the resolved preset in both modes`, async ({ page }) => {
      await gotoWithVariant(page, 'minimal', theme);

      const expected = resolvePalette(overridesFor(theme));
      const root = page.locator(':root');
      for (const mode of ['light', 'dark'] as const) {
        const ctaBg = await root.evaluate(
          (el, prop) => getComputedStyle(el).getPropertyValue(prop).trim(),
          `--cta-background-${mode}`
        );
        const ctaText = await root.evaluate(
          (el, prop) => getComputedStyle(el).getPropertyValue(prop).trim(),
          `--cta-text-${mode}`
        );
        expect(ctaBg, `${theme}/${mode} --cta-background-${mode}`).toBe(expected[mode].ctaBackground);
        expect(ctaText, `${theme}/${mode} --cta-text-${mode}`).toBe(expected[mode].ctaText);
      }
    });
  }
});

// ── 4. footer.variant admin round-trip (real settings persistence) ────────────
// The existing "persistence" tests below only prove a mocked API response survives a reload -
// i.e. that Playwright's own route interception stays registered, not that the backend actually
// persists anything. This drives the real admin API (same pattern as header-variants.spec.ts's
// header.variant round-trip): save a real value, reload with no mocking at all, confirm it
// comes back, then restore the original value.
async function login(page: Page) {
  await page.goto('/admin/login');
  await page.getByTestId('admin-username-input').fill(ADMIN_USERNAME);
  await page.getByTestId('admin-password-input').fill(ADMIN_PASSWORD);
  await page.getByTestId('admin-login-submit').click();
  await page.waitForURL('**/admin/dashboard');
}

async function adminApiRequest(page: Page, method: 'GET' | 'PUT', path: string, data?: unknown) {
  const token = await page.evaluate(() => window.localStorage.getItem('admin_token'));
  return page.request.fetch(path, { method, headers: { Authorization: `Bearer ${token}` }, data });
}

test.describe('footer.variant admin round-trip', () => {
  // This test mutates a real, shared DB setting and restores it afterwards; running the
  // desktop/mobile copies concurrently would let one project's restore clobber the other's
  // in-flight change. Serial keeps that safe regardless of the configured worker count.
  test.describe.configure({ mode: 'serial' });
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test('Admin-saved footer.variant is reflected after a page reload', async ({ page }) => {
    await login(page);

    const current = await adminApiRequest(page, 'GET', '/api/admin/settings/category/BRANDING');
    expect(current.ok(), 'GET /api/admin/settings/category/BRANDING').toBeTruthy();
    const settings: { key: string; value: string }[] = (await current.json()).data;
    const before = settings.find((s) => s.key === 'footer.variant')?.value;
    expect(before, 'footer.variant must be seeded (SettingsSeeder.java)').toBeTruthy();

    const next = VARIANTS.find((v) => v !== before);
    expect(next, `no variant in ${JSON.stringify(VARIANTS)} differs from seeded "${before}"`).toBeTruthy();

    try {
      const put = await adminApiRequest(page, 'PUT', '/api/admin/settings/footer.variant', { value: next });
      expect(put.ok(), `PUT footer.variant=${next}`).toBeTruthy();

      await page.goto('/');
      await page.waitForSelector(`footer[data-footer-variant="${next}"]`, { timeout: 15_000 });
    } finally {
      // Restore regardless of outcome — this mutates real, shared DB state. Asserted (not just
      // awaited) so a failed restore fails the test loudly instead of silently leaving the
      // shared setting stuck on `next` for every test/user after this one.
      const restore = await adminApiRequest(page, 'PUT', '/api/admin/settings/footer.variant', { value: before });
      expect(restore.ok(), `restore footer.variant=${before}`).toBeTruthy();
    }
  });
});

// ── 5. Visual regression — one snapshot per variant ───────────────────────────
test.describe('Visual regression', () => {
  // Block Google Fonts so screenshots are deterministic across environments (web fonts change
  // text metrics -> reflow -> pixel diff - this is the actual root cause PR #72's
  // header-variants.spec.ts traced its own cross-run pixel diffs to; this suite used to instead
  // raise maxDiffPixelRatio to 0.08 to tolerate the noise rather than remove it).
  test.beforeEach(async ({ page }) => {
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  });

  for (const variant of VARIANTS) {
    test(`footer snapshot — ${variant}`, async ({ page }) => {
      await gotoWithVariant(page, variant);
      const footer = page.locator(`footer[data-footer-variant="${variant}"]`);
      await footer.scrollIntoViewIfNeeded();
      await waitForStyleToSettle(footer.locator('.social-link').first(), 'backgroundColor');
      // No per-test maxDiffPixelRatio override - the 0.02 global default (playwright.config.ts)
      // is enough once font loading (the actual source of cross-run noise) is blocked above.
      await expect(footer).toHaveScreenshot(`footer-${variant}.png`);
    });
  }
});
