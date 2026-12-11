/**
 * Header-Variants E2E tests (Issue #28)
 *
 * Covers keyboard navigation, focus trap, Escape handling, variant-specific
 * rendering, scroll behavior, WCAG contrast, and visual regression — for all
 * 3 variants (Classic/Floating/Minimal) across all 5 theme presets (classic/
 * ocean/minimal/sunset/forest) in both color modes (light/dark), on both
 * desktop and mobile (the `desktop`/`mobile` Playwright projects in
 * playwright.config.ts already run every test here twice, once per project).
 *
 * Variant-specific tests inject `header.variant` via route interception on
 * /api/public/settings/ui before navigation, so React itself sets
 * data-header-variant from the injected value — no DOM patching, no race with
 * concurrent re-renders. The theme preset is injected the same way via
 * /api/public/branding (a separate fetch — see ThemeContext.js's loadBranding,
 * independent of SettingsContext's settings/settings-ui calls). Color mode is
 * forced via localStorage (the same visitor-preference key ThemeContext
 * reads), which takes priority over any seeded/admin branding default.
 *
 * `header.variant` is intercepted on /api/public/settings/ui (not the flat
 * /api/public/settings) because that's the endpoint Header.tsx actually reads
 * it from: it's a BRANDING-category setting, only present in settings/ui's
 * nested `data.branding`, never in /api/public/settings's SYSTEM-only flat
 * map. Header.tsx previously read it via the wrong accessor (getSetting,
 * which only ever sees SYSTEM) and so always silently fell back to the
 * hardcoded 'floating' default regardless of the admin's real setting - fixed
 * alongside this test (src/components/Header.tsx), since it's exactly what
 * this ticket's own "header.variant round-trips: Admin -> Save -> Reload"
 * acceptance criterion requires and the previous version of this suite's
 * weak round-trip test (checking only that the live value is *a* valid
 * variant) couldn't have caught.
 */
import { test, expect, Page, Locator } from '@playwright/test';

// Requires a running backend/frontend and an admin account whose credentials are supplied
// via env vars - never hardcoded here. Same convention as theme-regression.spec.ts; see
// .github/workflows/ci.yml for how CI provisions a dedicated, CI-only test admin.
const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const SETTINGS_PATHNAME = '/api/public/settings';
const UI_SETTINGS_PATHNAME = '/api/public/settings/ui';
const BRANDING_PATHNAME = '/api/public/branding';
const isSettingsResponse = (response: { url(): string }) =>
  new URL(response.url()).pathname === SETTINGS_PATHNAME;
const isUiSettingsRequestUrl = (url: URL) => url.pathname === UI_SETTINGS_PATHNAME;
const isUiSettingsResponse = (response: { url(): string }) =>
  new URL(response.url()).pathname === UI_SETTINGS_PATHNAME;
const isBrandingRequestUrl = (url: URL) => url.pathname === BRANDING_PATHNAME;
const isBrandingResponse = (response: { url(): string }) =>
  new URL(response.url()).pathname === BRANDING_PATHNAME;

type Variant = 'classic' | 'floating' | 'minimal';
type Mode = 'light' | 'dark';
type Theme = 'classic' | 'ocean' | 'minimal' | 'sunset' | 'forest';
const VARIANTS: Variant[] = ['classic', 'floating', 'minimal'];
const MODES: Mode[] = ['light', 'dark'];
const THEMES: Theme[] = ['classic', 'ocean', 'minimal', 'sunset', 'forest'];

// Shared by the contrast and visual-regression describe blocks below so the
// variant x theme x mode iteration shape (30 cases) is defined once, not twice.
const ALL_VARIANT_THEME_MODE_CASES = VARIANTS.flatMap((variant) =>
  THEMES.flatMap((theme) => MODES.map((mode) => ({ variant, theme, mode })))
);

// Per-theme/mode branding.backgroundColor(Dark) (frontend/src/config/themeTemplates.ts) -
// resolvePalette passes these through to --brand-bg-{mode} unchanged (themePalette.ts:324,
// 339, 366), which theme.css's [data-theme] rules expose as --bg-color. Used only to detect
// that an injected theme has actually propagated through ThemeContext's async branding fetch
// before reading any other style from the page - see waitForThemeSettled below for why this
// check (rather than data-theme alone) is necessary.
const EXPECTED_BG: Record<Theme, Record<Mode, string>> = {
  classic: { light: '#f8fafc', dark: '#111326' },
  ocean: { light: '#f0f7fa', dark: '#081c29' },
  minimal: { light: '#fafafa', dark: '#101012' },
  sunset: { light: '#faf6ef', dark: '#211710' },
  forest: { light: '#f2f7f1', dark: '#101e17' },
};

const MIN_CONTRAST_TEXT = 4.5; // WCAG AA, normal text

// ── Contrast math — deliberately independent of frontend/src/utils/themePalette.ts,
// same reasoning and style as e2e/theme-regression.spec.ts: this must catch a bug in
// that module too, not just confirm it agrees with itself. ──────────────────────────
function srgbToLinear(c: number): number {
  const cs = c / 255;
  return cs <= 0.03928 ? cs / 12.92 : Math.pow((cs + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = luminance(hexA) + 0.05;
  const l2 = luminance(hexB) + 0.05;
  return l1 > l2 ? l1 / l2 : l2 / l1;
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
}

/** Inverse of srgbToLinear: linear-light [0,1] -> gamma-encoded sRGB [0,1]. */
function linearToSrgb(c: number): number {
  const clamped = Math.min(1, Math.max(0, c));
  return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

/** OKLab -> sRGB, 0-255 per channel. Standard OKLab<->linear-sRGB matrices (Björn Ottosson). */
function oklabToRgb255(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  const rLin = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  return [linearToSrgb(rLin) * 255, linearToSrgb(gLin) * 255, linearToSrgb(bLin) * 255];
}

/** Parses a computed-style color into hex. getComputedStyle does NOT always serialize a
 *  color-mix() result (used throughout App.css for header backgrounds) as rgb(): Chromium
 *  may instead emit `color(srgb r g b / a)` (0-1 channel range) or `oklab(L a b / a)`
 *  (perceptual, signed a/b channels). A naive regex that blindly reads the first 3 numbers
 *  as 0-255 RGB misreads either of those as a near-black color when the real color is
 *  near-white — a false-positive-prone bug this parses explicitly around instead. */
function rgbStringToHex(colorString: string): string {
  const s = colorString.trim();

  const rgb = s.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const [r, g, b] = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return rgbToHex(r, g, b);
  }

  const srgb = s.match(/^color\(srgb\s+([^)]+)\)$/i);
  if (srgb) {
    const [r, g, b] = srgb[1].split(/[\s/]+/).filter(Boolean).map(Number);
    return rgbToHex(r * 255, g * 255, b * 255);
  }

  const oklab = s.match(/^oklab\(([^)]+)\)$/i);
  if (oklab) {
    const [L, a, b] = oklab[1].split(/[\s/]+/).filter(Boolean).map(Number);
    return rgbToHex(...oklabToRgb255(L, a, b));
  }

  throw new Error(`Cannot parse rendered color: "${colorString}"`);
}

function isApiSuccessShape(body: unknown): body is { data: Record<string, string> } {
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as Record<string, unknown>).success === true &&
    typeof (body as Record<string, unknown>).data === 'object' &&
    (body as Record<string, unknown>).data !== null
  );
}

// ── Navigation helpers ──────────────────────────────────────────────────────────────

/** Forces the visitor color-mode preference (same localStorage key ThemeContext reads),
 *  then waits for BOTH the real settings response and React's resulting render — so a
 *  test never reads colors off the pre-fetch fallback render by coincidence. */
async function gotoHome(page: Page, mode: Mode, url = '/') {
  await page.addInitScript((m) => window.localStorage.setItem('theme', m), mode);
  await Promise.all([page.waitForResponse(isSettingsResponse, { timeout: 15_000 }), page.goto(url)]);
  await page.waitForSelector('header.header[data-header-variant]', { timeout: 15_000 });
  await page.waitForFunction((m) => document.documentElement.getAttribute('data-theme') === m, mode, {
    timeout: 15_000,
  });
}

/** Intercepts one JSON API route, re-fetching the real response and handing its parsed
 *  `data` to `injectData` for a final value to fulfill with. On any contract violation
 *  (non-2xx, non-JSON, or not an ApiResponse<Map> shape) the real response is passed through
 *  unmodified (so the app's own error path runs, same as production would see) and the
 *  violation is written to `errorSink[0]` as a clear assertion failure, not a silent
 *  pass-through or a bare timeout. */
async function interceptJsonData(
  page: Page,
  pathname: string,
  matcher: (url: URL) => boolean,
  injectData: (data: Record<string, unknown>) => Record<string, unknown>,
  errorSink: [string | null]
) {
  // Two routes (UI settings + branding) share one errorSink per gotoWithVariant call, so a
  // violation on one must not silently overwrite one already recorded on the other.
  const recordError = (message: string) => {
    errorSink[0] = errorSink[0] ? `${errorSink[0]} | ${message}` : message;
  };

  await page.route(matcher, async (route) => {
    const response = await route.fetch();
    if (!response.ok()) {
      recordError(`${pathname} returned HTTP ${response.status()}`);
      await route.fulfill({ response });
      return;
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      recordError(`${pathname} did not return valid JSON`);
      await route.fulfill({ response });
      return;
    }
    if (!isApiSuccessShape(body)) {
      recordError(`${pathname} returned an unexpected shape: ${JSON.stringify(body)}`);
      await route.fulfill({ response });
      return;
    }
    // injectData can throw (e.g. an unexpected data.branding shape) - caught here so that
    // turns into the same clear errorSink failure as the checks above, not an uncaught
    // rejection that leaves the route unfulfilled and the awaiting waitForResponse() timing
    // out 15s later with no indication why.
    let injected: Record<string, unknown>;
    try {
      injected = injectData(body.data);
    } catch (err) {
      recordError(`${pathname} injectData failed: ${err instanceof Error ? err.message : String(err)}`);
      await route.fulfill({ response });
      return;
    }
    await route.fulfill({ json: { ...body, data: injected } });
  });
}

// Every branding.* key themePalette.ts's resolvePalette reads directly (frontend/src/utils/
// themePalette.ts) - OMITTED entirely from the injected payload below, never merely set to
// '' (see gotoWithVariant). The real /api/public/branding response already has these as
// concrete saved values from earlier manual admin testing (e.g. background/surfaceColor(Dark)
// frozen at the Sunset preset's own hex values, "theme.active": "classic" notwithstanding),
// and ThemeContext.js resolves `{...resolveActivePresetValues(brandingData), ...brandingData}`
// - a plain object spread, where a key PRESENT in brandingData always wins over the preset,
// even when its value is '' (overrideOrNull's "'' counts as absent" only applies once inside
// resolvePalette's own *Dark fallback chain, not to this spread - the plain light-mode reads
// at resolvePalette's top just normalizeHex('', FALLBACK.xxx), a hardcoded constant, never the
// preset's own value). Only actually deleting the key lets the preset's spread-first value
// survive. Without this, every injected theme/mode combination resolved to the SAME stale
// saved palette regardless of `theme`, invisible to the contrast assertions below (which only
// check ratios, not hue) but caught by the visual-regression screenshots coming out
// byte-identical across all 5 "different" themes.
const PALETTE_KEYS_TO_RESET = [
  'backgroundColor', 'backgroundColorDark', 'surfaceColor', 'surfaceColorDark',
  'textColor', 'textColorDark', 'primaryColor', 'primaryColorDark',
  'secondaryColor', 'secondaryColorDark', 'accentColor', 'accentColorDark',
  'linkColor', 'linkColorDark', 'ctaBackgroundColor', 'ctaBackgroundColorDark',
  'ctaTextColor', 'ctaTextColorDark', 'focusRingColor', 'focusRingColorDark',
].map((key) => `branding.${key}`);

/**
 * Navigates with a specific header variant and theme preset injected into the real API
 * responses, and a specific color mode forced via localStorage. `header.variant` is a
 * BRANDING-category setting, so it's injected into /api/public/settings/ui's nested
 * `data.branding` (the endpoint Header.tsx actually reads it from — see the file header
 * comment); the theme preset is injected into /api/public/branding's `data` (the separate
 * fetch ThemeContext.js uses), replacing its theme/preset keys and resetting every palette
 * key (see PALETTE_KEYS_TO_RESET) so the preset actually governs the resolved colors — other
 * branding fields (logo, fonts, spacing, ...) pass through unchanged from the real response.
 */
async function gotoWithVariant(page: Page, variant: Variant, mode: Mode, theme: Theme = 'classic', url = '/') {
  await page.addInitScript((m) => window.localStorage.setItem('theme', m), mode);

  const routeError: [string | null] = [null];

  await interceptJsonData(page, UI_SETTINGS_PATHNAME, isUiSettingsRequestUrl, (data) => {
    if (typeof data.branding !== 'object' || data.branding === null) {
      throw new Error(`data.branding missing or not an object: ${JSON.stringify(data.branding)}`);
    }
    return {
      ...data,
      branding: { ...(data.branding as Record<string, string>), 'header.variant': variant },
    };
  }, routeError);

  await interceptJsonData(page, BRANDING_PATHNAME, isBrandingRequestUrl, (data) => {
    const withoutSavedPalette = Object.fromEntries(
      Object.entries(data).filter(([key]) => !PALETTE_KEYS_TO_RESET.includes(key))
    );
    return {
      ...withoutSavedPalette,
      'branding.theme.active': theme,
      'branding.theme.presets': '',
    };
  }, routeError);

  await Promise.all([
    page.waitForResponse(isUiSettingsResponse, { timeout: 15_000 }),
    page.waitForResponse(isBrandingResponse, { timeout: 15_000 }),
    page.goto(url),
  ]);
  expect(routeError[0], 'settings/branding API contract check before variant/theme injection').toBeNull();

  await page.waitForSelector(`header.header[data-header-variant="${variant}"]`, { timeout: 15_000 });
  await page.waitForFunction((m) => document.documentElement.getAttribute('data-theme') === m, mode, {
    timeout: 15_000,
  });
  // data-theme alone only proves the MODE (light/dark) effect ran (ThemeContext.js applies
  // the stored visitor mode synchronously on mount, before the branding fetch resolves) - it
  // says nothing about whether THIS theme's colors (from the branding fetch this function just
  // intercepted) have propagated yet. Without this, every "theme" iteration below could
  // silently screenshot/measure theme.css's hardcoded pre-fetch default instead of the
  // injected preset once the async applyTheme() call lands after the mode check already
  // passed - which is exactly what happened before this wait existed (5 themes' worth of
  // "readable" assertions all genuinely passed, since they only check contrast ratios, not
  // hue; the bug only became visible once the visual-regression screenshots came out
  // byte-identical across all 5 themes for a given variant/mode).
  await page.waitForFunction(
    (expected) => getComputedStyle(document.documentElement).getPropertyValue('--bg-color').trim().toLowerCase() === expected,
    EXPECTED_BG[theme][mode],
    { timeout: 15_000 }
  );
}

// ── DOM-read helpers — assert existence before reading, so a missing element fails the
// test loudly instead of producing a null that vacuously satisfies a negative assertion. ──

/** Waits until an element's computed `color`/`backgroundColor` stops changing between two
 *  consecutive animation frames. App.css puts a `transition: color 0.3s ease` /
 *  `transition: background-color 0.3s ease` on the header and its nav/menu-button children,
 *  so any state change that flips which CSS rule wins (the pre-fetch 'floating' fallback
 *  settling to the real injected variant, or `.sticky` toggling on scroll) is animated, not
 *  instant. Reading a computed color right after the triggering DOM change — as this suite
 *  used to — can catch an arbitrary mid-transition frame instead of the final value: a real,
 *  reproducible flake (confirmed live: a measured `rgb(202, 204, 208)` was exactly the ~22%
 *  interpolation point between white and navy), not a timeout to paper over. */
async function waitForStyleToSettle(locator: Locator, property: 'color' | 'backgroundColor'): Promise<void> {
  // Polling getComputedStyle across rAF frames (the previous approach) can resolve on a
  // transient frame where two consecutive samples of an in-flight 0.3s ease transition
  // happen to stringify the same - more likely under the heavier/slower conditions a full
  // suite run creates - capturing an intermediate color instead of the final one (root
  // cause of header-variants' dark-mode theme screenshots occasionally colliding: two
  // different themes' mid-transition frames can coincide even though their final colors
  // differ). transitionend is the browser's own authoritative "this transition finished"
  // signal, so it can't resolve early; the timeout is only a fallback for when no
  // transition is in flight at all (property already at rest, prefers-reduced-motion).
  const cssProperty = property === 'backgroundColor' ? 'background-color' : 'color';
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
        // transitionend bubbles: a descendant with its own same-named transition (e.g.
        // .lang-toggle's and .dark-mode-toggle's `transition: background-color …`, which also
        // fire a bubbled "background-color" event) must not satisfy this element's own settle-wait.
        if (e.target === el && e.propertyName === cssProp) finish();
      };
      el.addEventListener('transitionend', onEnd);
      setTimeout(finish, 500);
    });
  }, cssProperty);
}

async function readComputedColor(locator: Locator): Promise<string> {
  await expect(locator, `expected a visible match for ${locator}`).toBeVisible({ timeout: 10_000 });
  await waitForStyleToSettle(locator, 'color');
  return locator.evaluate((el) => getComputedStyle(el).color);
}

/** The primary navigation affordance actually visible right now: the inline nav link on
 *  desktop Classic/Floating, or the hamburger icon everywhere else (desktop Minimal always
 *  hides the inline nav; every variant collapses to the hamburger up to the 992px
 *  breakpoint). Reads what a real visitor would actually see, instead of assuming one
 *  fixed selector that happens to not exist for some variant/viewport combination. */
async function readPrimaryNavColor(page: Page): Promise<string> {
  const navLink = page.locator('.nav ul li a').first();
  if (await navLink.isVisible()) {
    return readComputedColor(navLink);
  }
  return readComputedColor(page.locator('.mobile-menu-btn').first());
}

function assertContrast(fgRgb: string, bgRgb: string, label: string, minRatio = MIN_CONTRAST_TEXT) {
  const ratio = contrastRatio(rgbStringToHex(fgRgb), rgbStringToHex(bgRgb));
  expect(ratio, `${label}: ${fgRgb} on ${bgRgb} → ${ratio.toFixed(2)}:1, need ${minRatio}:1`).toBeGreaterThanOrEqual(
    minRatio
  );
}

// ── 1. Keyboard navigation & focus trap ───────────────────────────────────────
test.describe('Mobile menu keyboard', () => {
  test('Escape closes menu and returns focus to trigger', async ({ page }) => {
    await gotoHome(page, 'light');

    const menuBtn = page.locator('.mobile-menu-btn').first();
    // Skip on viewports where hamburger is not visible (> 992px desktop, non-Minimal)
    if (!(await menuBtn.isVisible())) {
      test.skip();
      return;
    }

    await menuBtn.click();
    await expect(page.locator('#mobile-nav')).toHaveAttribute('class', /active/);

    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-nav')).not.toHaveAttribute('class', /active/);
    await expect(menuBtn).toBeFocused();
  });

  test('aria-expanded toggles on open/close', async ({ page }) => {
    await gotoHome(page, 'light');

    const menuBtn = page.locator('.mobile-menu-btn').first();
    if (!(await menuBtn.isVisible())) {
      test.skip();
      return;
    }

    await expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    await menuBtn.click();
    await expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
    await menuBtn.click();
    await expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
  });

  test('focus trap: Tab/Shift+Tab wrap within the open mobile nav', async ({ page }) => {
    await gotoHome(page, 'light');

    const menuBtn = page.locator('.mobile-menu-btn').first();
    if (!(await menuBtn.isVisible())) {
      test.skip();
      return;
    }

    await menuBtn.click();
    await expect(page.locator('#mobile-nav')).toHaveAttribute('class', /active/);

    const focusable = page.locator('#mobile-nav a[href], #mobile-nav button');
    const count = await focusable.count();
    expect(count, 'mobile nav must have at least one focusable item to trap focus').toBeGreaterThan(0);

    const first = focusable.first();
    const last = focusable.last();

    // Opening the menu moves focus to the first item.
    await expect(first).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await expect(last).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
  });
});

// ── 2. Header variant × theme × color mode: pre-scroll rendering + contrast ──
// All 5 theme presets, not just whatever happens to be active in the test DB (#28's own
// "all 5 Themes" acceptance criterion — the previous version of this suite only cycled
// variant × mode against one implicit theme).
test.describe('Header variant × theme × color mode', () => {
  for (const { variant, theme, mode } of ALL_VARIANT_THEME_MODE_CASES) {
    test(`${variant} / ${theme} / ${mode}: readable before and after scroll`, async ({ page }) => {
      await gotoWithVariant(page, variant, mode, theme);
      const header = page.locator('header.header');

      // ── Pre-scroll ──
      await expect(header).not.toHaveClass(/sticky/);
      await waitForStyleToSettle(header, 'backgroundColor');
      const preBg = await header.evaluate((el) => getComputedStyle(el).backgroundColor);

      if (variant === 'classic') {
        // Classic is solid from the start, themed via var(--bg-color)/var(--text-color).
        expect(preBg, `Classic/${theme} header background before scroll`).not.toBe('rgba(0, 0, 0, 0)');
        const fg = await readPrimaryNavColor(page);
        assertContrast(fg, preBg, `Classic/${theme}/${mode} pre-scroll nav vs header bg`);
      } else {
        // Floating/Minimal are transparent over the Hero, whose dark scrim (App.css
        // `.hero`: linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0.6))) is hardcoded
        // independent of theme — so white text here is a deliberate, theme-INDEPENDENT
        // choice, not a blanket assumption: it must stay white in every theme and mode.
        expect(preBg, `${variant}/${theme} header background before scroll`).toBe('rgba(0, 0, 0, 0)');
        const fg = await readPrimaryNavColor(page);
        expect(fg, `${variant}/${theme}/${mode} pre-scroll nav color must stay white over the hero`).toBe(
          'rgb(255, 255, 255)'
        );
      }

      // ── Post-scroll: every variant solidifies to the same themed background ──
      await page.evaluate(() => window.scrollTo(0, 300));
      await expect(header).toHaveClass(/sticky/);
      await waitForStyleToSettle(header, 'backgroundColor');

      const postBg = await header.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(postBg, `${variant}/${theme}/${mode} must not stay transparent once scrolled`).not.toBe(
        'rgba(0, 0, 0, 0)'
      );
      const fgAfterScroll = await readPrimaryNavColor(page);
      assertContrast(fgAfterScroll, postBg, `${variant}/${theme}/${mode} post-scroll nav vs header bg`);
    });
  }

  test('Minimal: desktop nav is hidden; hamburger is visible', async ({ page, viewport }) => {
    if ((viewport?.width ?? 1280) < 769) {
      test.skip();
      return;
    }
    await gotoWithVariant(page, 'minimal', 'light');

    const nav = page.locator('.nav:not(.active)').first();
    await expect(nav).not.toBeVisible();

    const menuBtn = page.locator('.mobile-menu-btn').first();
    await expect(menuBtn).toBeVisible();
  });
});

// ── 3. No horizontal overflow at 320px for all variants ───────────────────────
// Layout-only — independent of color mode, so not parametrized by it.
test.describe('No overflow at 320px', () => {
  for (const variant of VARIANTS) {
    test(`no overflow — ${variant}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await gotoWithVariant(page, variant, 'light');

      // Force a layout recalculation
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

// ── 4. Visual regression: per variant × theme × mode, post-scroll (solid) state ──
// Baselines generated with `yarn playwright test --update-snapshots` (project convention,
// see typography-regression.spec.ts). Scoped to the post-scroll/sticky state only: every
// variant converges to a solid, themed background there, making it the one state that's
// both meaningful and comparable across all three variants; the pre-scroll transparent
// state (Floating/Minimal over the Hero) is already covered by the contrast assertions
// above (background === transparent, text stays white) and adding a second screenshot
// dimension for it would double an already-large combinatorial matrix (3 variants × 5
// themes × 2 modes = 30) for comparatively little extra signal. Element-scoped (the header
// itself, not the full page) so an unrelated change elsewhere on the page can't produce a
// spurious diff here.
test.describe('Visual regression', () => {
  // Block Google Fonts so screenshots are deterministic across CI runs (web fonts change
  // text metrics -> reflow -> pixel diff; see typography-regression.spec.ts). Registered once
  // per test here rather than inline per case - same effect, no need to repeat the line 30x.
  test.beforeEach(async ({ page }) => {
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  });

  for (const { variant, theme, mode } of ALL_VARIANT_THEME_MODE_CASES) {
    test(`${variant} / ${theme} / ${mode}: header appearance`, async ({ page }) => {
      await gotoWithVariant(page, variant, mode, theme);

      const header = page.locator('header.header');

      await page.evaluate(() => {
        document.querySelectorAll<HTMLElement>('[data-aos]').forEach((el) => {
          el.style.transition = 'none';
          el.style.animation = 'none';
          el.classList.add('aos-animate');
        });
        void document.body.offsetHeight;
      });

      await page.evaluate(() => window.scrollTo(0, 300));
      await expect(header).toHaveClass(/sticky/);
      await waitForStyleToSettle(header, 'backgroundColor');
      // Settle the same color/background-color transition waitForStyleToSettle already
      // targets, plus anything else App.css ties to .sticky (e.g. box-shadow).
      await page.waitForTimeout(300);

      // No maxDiffPixelRatio override here - the global 0.02 in playwright.config.ts already
      // applies and this screenshot isn't inherently more variable than any other.
      await expect(header).toHaveScreenshot(`header-${variant}-${theme}-${mode}.png`);
    });
  }
});

// ── 5. Accessibility ───────────────────────────────────────────────────────────
test.describe('Accessibility', () => {
  test('nav landmark has a non-empty accessible name', async ({ page }) => {
    await gotoHome(page, 'light');
    // Scoped to the header: the page now also has a footer nav landmark (its own,
    // distinctly-labeled "Footer-Navigation" - see footer-variants.spec.ts), so a
    // page-wide nav[aria-label] count is no longer 1.
    const nav = page.locator('header.header nav[aria-label]');
    await expect(nav).toHaveCount(1);
    const label = await nav.getAttribute('aria-label');
    expect(label?.trim()).not.toBe('');
  });

  test('mobile menu button has a non-empty, state-aware aria-label', async ({ page }) => {
    await gotoHome(page, 'light');
    const menuBtn = page.locator('.mobile-menu-btn').first();
    if (!(await menuBtn.isVisible())) {
      test.skip();
      return;
    }

    const closedLabel = await menuBtn.getAttribute('aria-label');
    expect(closedLabel?.trim()).not.toBe('');

    await menuBtn.click();
    const openLabel = await menuBtn.getAttribute('aria-label');
    expect(openLabel?.trim()).not.toBe('');
    expect(openLabel, 'aria-label must change between open/closed states').not.toBe(closedLabel);
  });

  test('menu button aria-controls references the actual mobile nav element', async ({ page }) => {
    await gotoHome(page, 'light');
    const menuBtn = page.locator('.mobile-menu-btn').first();
    if (!(await menuBtn.isVisible())) {
      test.skip();
      return;
    }
    const controlsId = await menuBtn.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();
    await expect(page.locator(`#${controlsId}`)).toHaveCount(1);
  });
});

// ── 6. header.variant round-trips: Admin → Save → Reload (Issue #28's own acceptance
// criterion). There is no admin-UI control for header.variant anywhere in the frontend
// (confirmed via grep - it's only ever written through the raw admin settings API), so this
// drives that API directly, authenticated the same way the admin UI itself would be (the real
// JWT a UI login produces, read out of localStorage - never a hardcoded/shared secret). Filed
// the missing admin-UI control as a separate follow-up issue (#70) rather than building it
// here, matching the project's established pattern for bigger out-of-scope findings.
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

test.describe('header.variant admin round-trip', () => {
  // This test mutates a real, shared DB setting and restores it afterwards; running the
  // desktop/mobile copies concurrently would let one project's restore clobber the other's
  // in-flight change. The actual cross-project safety comes from playwright.config.ts's
  // global `workers: 1`/`fullyParallel: false` (only one test anywhere ever runs at a time) -
  // `serial` here only orders this describe block's own tests within that one worker. If
  // workers/fullyParallel are ever relaxed to speed up CI, this block's desktop/mobile copies
  // could then race on the same DB row and this `serial` would NOT prevent that by itself.
  test.describe.configure({ mode: 'serial' });
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test('Admin-saved header.variant is reflected after a page reload', async ({ page }) => {
    await login(page);

    const current = await adminApiRequest(page, 'GET', '/api/admin/settings/category/BRANDING');
    expect(current.ok(), 'GET /api/admin/settings/category/BRANDING').toBeTruthy();
    const settings: { key: string; value: string }[] = (await current.json()).data;
    const before = settings.find((s) => s.key === 'header.variant')?.value;
    expect(before, 'header.variant must be seeded (SettingsSeeder.java)').toBeTruthy();

    const next = VARIANTS.find((v) => v !== before);
    expect(next, `no variant in ${JSON.stringify(VARIANTS)} differs from seeded "${before}"`).toBeTruthy();

    try {
      const put = await adminApiRequest(page, 'PUT', '/api/admin/settings/header.variant', { value: next });
      expect(put.ok(), `PUT header.variant=${next}`).toBeTruthy();

      await page.goto('/');
      await page.waitForSelector(`header.header[data-header-variant="${next}"]`, { timeout: 15_000 });
    } finally {
      // Restore regardless of outcome — this mutates real, shared DB state. Asserted (not
      // just awaited) so a failed restore fails the test loudly instead of silently leaving
      // the shared setting stuck on `next` for every test/user after this one.
      const restore = await adminApiRequest(page, 'PUT', '/api/admin/settings/header.variant', { value: before });
      expect(restore.ok(), `restore header.variant=${before}`).toBeTruthy();
    }
  });

  // Issue #70: there was no admin-UI control for header.variant at all (API-only). The test
  // above proves the API round-trip; this one proves the actual UI control added to
  // BrandingSettings.tsx drives that same setting, so the acceptance criterion ("no raw API
  // call needed") is backed by more than reading the component's source.
  test('Admin can change header.variant from the Branding settings UI', async ({ page }) => {
    await login(page);

    const current = await adminApiRequest(page, 'GET', '/api/admin/settings/category/BRANDING');
    expect(current.ok(), 'GET /api/admin/settings/category/BRANDING').toBeTruthy();
    const settings: { key: string; value: string }[] = (await current.json()).data;
    const before = settings.find((s) => s.key === 'header.variant')?.value;
    expect(before, 'header.variant must be seeded (SettingsSeeder.java)').toBeTruthy();

    const next = VARIANTS.find((v) => v !== before);
    expect(next, `no variant in ${JSON.stringify(VARIANTS)} differs from seeded "${before}"`).toBeTruthy();

    try {
      await page.goto('/admin/branding');
      await page.getByTestId(`header-variant-${next}`).click();
      // handleSave's own success message confirms the PUT resolved before checking the DB.
      await expect(page.getByText('Gespeichert')).toBeVisible({ timeout: 10_000 });

      const after = await adminApiRequest(page, 'GET', '/api/admin/settings/category/BRANDING');
      const afterValue = (await after.json()).data.find((s: { key: string }) => s.key === 'header.variant')?.value;
      expect(afterValue, 'header.variant after clicking the UI control').toBe(next);

      await page.goto('/');
      await page.waitForSelector(`header.header[data-header-variant="${next}"]`, { timeout: 15_000 });
    } finally {
      const restore = await adminApiRequest(page, 'PUT', '/api/admin/settings/header.variant', { value: before });
      expect(restore.ok(), `restore header.variant=${before}`).toBeTruthy();
    }
  });
});
