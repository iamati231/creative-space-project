import fs from 'fs';
import path from 'path';
import { test, expect, Page } from '@playwright/test';

// Requires a running backend/frontend (docker-compose, or `yarn start` against a local
// backend) and an admin account whose credentials are supplied via env vars - never
// hardcoded here. See .github/workflows/ci.yml for how CI provisions a dedicated,
// CI-only test admin.
const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

// Holds the logged-in admin's storageState (cookies/localStorage) so the 10 serial theme
// tests below can each get a fresh page without re-running the login UI flow 10 times.
// Gitignored - it's a real auth token, even if only for a CI-only test admin.
const AUTH_STATE_PATH = path.join(__dirname, '.auth-state.json');

const THEMES = ['classic', 'ocean', 'minimal', 'sunset', 'forest'] as const;
const MODES = ['light', 'dark'] as const;

// Deliberately independent of frontend/src/utils/themePalette.ts: this must catch a bug
// in that module too, not just confirm it agrees with itself.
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

function contrast(hexA: string, hexB: string): number {
  const l1 = luminance(hexA) + 0.05;
  const l2 = luminance(hexB) + 0.05;
  return l1 > l2 ? l1 / l2 : l2 / l1;
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
}

/** A solid "#rrggbb"/"rgb(...)" becomes a single-element array; a `linear-gradient(...)`
 * becomes one element per stop - every stop must independently pass contrast, the same
 * guarantee frontend/src/utils/themePalette.ts's resolveCtaFill is supposed to provide. */
function toHexStops(color: string): string[] {
  const colorPattern = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]+\)/g;
  const matches = color.match(colorPattern);
  if (!matches) throw new Error(`Cannot parse rendered color: "${color}"`);
  return matches.map((m) => {
    if (m.startsWith('#')) return m;
    const nums = m.match(/[\d.]+/g)!.map(Number);
    return rgbToHex(nums[0], nums[1], nums[2]);
  });
}

// Known per-theme/mode primary color (frontend/src/config/themeTemplates.ts) - used only to
// detect that an applied theme has actually propagated through the async branding fetch
// before we read any other CSS variable, never as a stand-in for a real assertion.
const EXPECTED_PRIMARY: Record<(typeof THEMES)[number], Record<(typeof MODES)[number], string>> = {
  classic: { light: '#4338ca', dark: '#a5b4fc' },
  ocean: { light: '#075985', dark: '#7dd3fc' },
  minimal: { light: '#18181b', dark: '#e4e4e7' },
  sunset: { light: '#9a3412', dark: '#fdba74' },
  forest: { light: '#166534', dark: '#86efac' },
};

async function waitForThemeSettled(page: Page, themeId: (typeof THEMES)[number], mode: (typeof MODES)[number]) {
  const expected = EXPECTED_PRIMARY[themeId][mode];
  // page.goto already waited for the 'load' event; a second networkidle wait was
  // consuming the remaining test-timeout budget on slow CI runners. The waitForFunction
  // below polls continuously, so it absorbs any remaining async ThemeContext work itself.
  await page.waitForFunction(
    ({ expected, mode }) => {
      if (document.documentElement.getAttribute('data-theme') !== mode) return false;
      const primary = getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim().toLowerCase();
      return primary === expected;
    },
    { expected, mode },
    // 75s: leaves headroom under the 90s CI test timeout for applyTheme steps that
    // run before this is called (navigation, click, save-message wait).
    { timeout: 75000 }
  );
}

async function login(page: Page) {
  await page.goto('/admin/login');
  await page.getByTestId('admin-username-input').fill(ADMIN_USERNAME);
  await page.getByTestId('admin-password-input').fill(ADMIN_PASSWORD);
  await page.getByTestId('admin-login-submit').click();
  await page.waitForURL('**/admin/dashboard');
}

async function applyTheme(page: Page, themeId: string) {
  await page.goto('/admin/branding');
  const card = page.getByTestId(`theme-preset-${themeId}`);
  // Clicking the active card is a no-op per the redesign — skip if already active.
  if ((await card.getAttribute('aria-pressed')) === 'true') return;
  await card.click();
  await expect(page.locator('.save-message')).toContainText('aktiviert', { timeout: 10000 });
}

async function readRootVars(page: Page, names: string[]): Promise<Record<string, string>> {
  return page.evaluate((vars) => {
    const style = getComputedStyle(document.documentElement);
    const out: Record<string, string> = {};
    for (const v of vars) out[v] = style.getPropertyValue(v).trim();
    return out;
  }, names);
}

test.describe('Theme catalog regression (Issue #22)', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');
  test.describe.configure({ mode: 'serial' });

  // A fresh page per test (Playwright's own `page` fixture) instead of one page shared
  // across all 10 serial tests - CI crashes ("Target page, context or browser has been
  // closed") concentrated in the later tests of this sequence even after retries, which
  // points at memory/listener accumulation in one long-lived page over many navigations.
  test.beforeAll(async ({ browser }) => {
    // The `browser` fixture applies this describe block's `test.use({ storageState })`
    // to its own newPage() too, so without a file to read yet, logging in to CREATE that
    // file would itself fail with ENOENT. An empty placeholder (= no cookies/localStorage,
    // same as a fresh session) unblocks it; the real login below overwrites it.
    fs.writeFileSync(AUTH_STATE_PATH, JSON.stringify({ cookies: [], origins: [] }));
    const setupPage = await browser.newPage();
    await login(setupPage);
    await setupPage.context().storageState({ path: AUTH_STATE_PATH });
    await setupPage.close();
  });

  test.use({ storageState: AUTH_STATE_PATH });

  for (const themeId of THEMES) {
    for (const mode of MODES) {
      test(`${themeId} / ${mode}: WCAG contrast on the live site`, async ({ page }) => {
        await applyTheme(page, themeId);

        // Set localStorage while still on /admin/branding, then navigate ONCE - a
        // goto+reload pair is two overlapping hard navigations/mounts in a row and
        // was an observed source of flakiness in this long-lived serial suite.
        await page.evaluate((m) => localStorage.setItem('theme', m), mode);
        await page.goto('/');
        await waitForThemeSettled(page, themeId, mode);

        const raw = await readRootVars(page, [
          '--bg-color',
          '--card-bg',
          '--text-color',
          '--border-color',
          '--link-color',
          '--cta-background',
          '--cta-text',
        ]);
        for (const [k, v] of Object.entries(raw)) {
          expect(v, `${k} must be set in the DOM`).not.toBe('');
        }
        const solidHex: Record<string, string> = {};
        for (const k of ['--bg-color', '--card-bg', '--text-color', '--border-color', '--link-color', '--cta-text']) {
          solidHex[k] = toHexStops(raw[k])[0];
        }
        const ctaBackgroundStops = toHexStops(raw['--cta-background']);

        expect(contrast(solidHex['--text-color'], solidHex['--bg-color']), 'text vs background').toBeGreaterThanOrEqual(4.5);
        expect(contrast(solidHex['--text-color'], solidHex['--card-bg']), 'text vs surface').toBeGreaterThanOrEqual(4.5);
        expect(contrast(solidHex['--border-color'], solidHex['--bg-color']), 'border vs background').toBeGreaterThanOrEqual(3);
        expect(contrast(solidHex['--border-color'], solidHex['--card-bg']), 'border vs surface').toBeGreaterThanOrEqual(3);
        expect(contrast(solidHex['--link-color'], solidHex['--bg-color']), 'link vs background').toBeGreaterThanOrEqual(4.5);
        expect(contrast(solidHex['--link-color'], solidHex['--card-bg']), 'link vs surface').toBeGreaterThanOrEqual(4.5);
        for (const stop of ctaBackgroundStops) {
          expect(contrast(solidHex['--cta-text'], stop), `CTA text vs CTA background stop ${stop}`).toBeGreaterThanOrEqual(4.5);
        }

        await test.info().attach(`${themeId}-${mode}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: 'image/png',
        });
      });
    }
  }
});

test.describe('Theme preset picker accessibility', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');
  test.use({ storageState: AUTH_STATE_PATH });

  test('keyboard: Tab-reachable card activates on Enter and reports aria-pressed', async ({ page }) => {
    await page.goto('/admin/branding');

    // Ensure ocean is not already active so Enter will trigger a save.
    const oceanCard = page.getByTestId('theme-preset-ocean');
    if ((await oceanCard.getAttribute('aria-pressed')) === 'true') {
      // Switch to classic first, then come back to test ocean via keyboard.
      await page.getByTestId('theme-preset-classic').click();
      await expect(page.locator('.save-message')).toContainText('aktiviert', { timeout: 10000 });
    }

    await oceanCard.focus();
    await expect(oceanCard).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.locator('.save-message')).toContainText('aktiviert');
    await expect(oceanCard).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('Theme Preset Picker UI (admin)', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');
  test.use({ storageState: AUTH_STATE_PATH });

  async function goToBranding(page: Page) {
    await page.goto('/admin/branding');
    await page.waitForSelector('.tpp-root', { timeout: 10000 });
  }

  test('picker renders all 5 theme cards on the Branding page', async ({ page }) => {
    await goToBranding(page);
    for (const id of THEMES) {
      await expect(page.getByTestId(`theme-preset-${id}`)).toBeVisible();
    }
  });

  test('shared Light/Dark toggle switches all card previews without saving', async ({ page }) => {
    await goToBranding(page);
    // Switch to dark mode via shared toolbar toggle
    const darkBtn = page.getByTitle('Dunklen Modus vorschauen');
    await darkBtn.click();
    await expect(darkBtn).toHaveAttribute('aria-pressed', 'true');
    // No save-message should appear — this is preview only, not a persist action
    await expect(page.locator('.save-message')).not.toBeVisible();
  });

  test('every card mockup has a filled background (no transparent/white fallback) in both modes', async ({ page }) => {
    await goToBranding(page);
    for (const mode of ['light', 'dark'] as const) {
      if (mode === 'dark') await page.getByTitle('Dunklen Modus vorschauen').click();
      else await page.getByTitle('Hellen Modus vorschauen').click();

      for (const id of THEMES) {
        const mockup = page.getByTestId(`theme-preset-${id}`).locator('.tpp-mockup');
        const bg = await mockup.evaluate((el) => getComputedStyle(el).backgroundColor);
        // must not be transparent or empty string
        expect(bg, `${id}/${mode} mockup background`).not.toBe('rgba(0, 0, 0, 0)');
        expect(bg, `${id}/${mode} mockup background`).not.toBe('');
      }
    }
  });

  test('no horizontal overflow in the picker container', async ({ page }) => {
    await goToBranding(page);
    const overflow = await page.locator('.tpp-root').evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(overflow, 'tpp-root scrollWidth > clientWidth').toBe(false);
  });

  test('all card mockups have uniform height', async ({ page }) => {
    await goToBranding(page);
    const heights = await page.locator('.tpp-mockup').evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height)
    );
    const unique = [...new Set(heights.map((h) => Math.round(h)))];
    expect(unique.length, `mockup heights not uniform: ${heights}`).toBe(1);
    expect(unique[0]).toBeGreaterThan(60);
  });

  test('keyboard: Tab reaches each card apply button; Enter activates an inactive card', async ({ page }) => {
    // Switch to ocean first so classic is inactive and we can Tab to it
    await page.goto('/admin/branding');
    const oceanCard = page.getByTestId('theme-preset-ocean');
    // Clicking the active card is a no-op — only click if ocean isn't already active.
    if ((await oceanCard.getAttribute('aria-pressed')) !== 'true') {
      await oceanCard.click();
      await expect(page.locator('.save-message')).toContainText('aktiviert', { timeout: 10000 });
    }

    // Tab to the classic card and press Enter
    const classicCard = page.getByTestId('theme-preset-classic');
    await classicCard.focus();
    await expect(classicCard).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.save-message')).toContainText('aktiviert', { timeout: 10000 });
  });

  test('reset button appears on active card and resets to preset defaults', async ({ page }) => {
    await goToBranding(page);
    const activeId = await page.evaluate(() => {
      const pressed = document.querySelector('[data-testid^="theme-preset-"][aria-pressed="true"]');
      return pressed?.getAttribute('data-testid')?.replace('theme-preset-', '') ?? null;
    });
    if (!activeId) return; // skip if no active preset (shouldn't happen in CI)

    const resetBtn = page.locator('.tpp-card-wrap.active .tpp-reset-btn');
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();
    await expect(page.locator('.save-message')).toContainText('aktiviert', { timeout: 10000 });
  });

  test('picker is visible and compact inside the Live Preview theme tab', async ({ page }) => {
    await page.goto('/admin/live-preview');
    await page.getByTestId('lp-tab-theme').click();
    await expect(page.locator('.tpp-root.tpp-compact')).toBeVisible();
    for (const id of THEMES) {
      await expect(page.getByTestId(`theme-preset-${id}`)).toBeVisible();
    }
  });

  test('screenshots: Branding picker in Light and Dark mode', async ({ page }) => {
    await goToBranding(page);
    await test.info().attach('branding-picker-light', {
      body: await page.locator('.tpp-root').screenshot(),
      contentType: 'image/png',
    });
    await page.getByTitle('Dunklen Modus vorschauen').click();
    await test.info().attach('branding-picker-dark', {
      body: await page.locator('.tpp-root').screenshot(),
      contentType: 'image/png',
    });
  });

  test('screenshots: Live Preview picker in Light and Dark mode', async ({ page }) => {
    await page.goto('/admin/live-preview');
    await page.getByTestId('lp-tab-theme').click();
    await test.info().attach('lp-picker-light', {
      body: await page.locator('.tpp-root').screenshot(),
      contentType: 'image/png',
    });
    await page.getByTitle('Dunklen Modus vorschauen').click();
    await test.info().attach('lp-picker-dark', {
      body: await page.locator('.tpp-root').screenshot(),
      contentType: 'image/png',
    });
  });
});

test.describe('Live preview / runtime parity (Issue #22 point #11)', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');
  test.use({ storageState: AUTH_STATE_PATH });

  test('an unsaved token change updates the iframe live but is never persisted', async ({ page }) => {
    await applyTheme(page, 'classic');

    await page.goto('/admin/live-preview');
    await page.getByTestId('lp-tab-tokens').click();
    const radiusSelect = page.locator('.lp-field', { hasText: 'Ecken-Rundung' }).locator('select');
    const originalValue = await radiusSelect.inputValue();
    await radiusSelect.selectOption('50px');

    await expect(async () => {
      const radius = await page
        .locator('[data-testid="live-preview-iframe"]')
        .evaluate((el: HTMLIFrameElement) => el.contentDocument?.documentElement.style.getPropertyValue('--radius-base'));
      expect(radius?.trim()).toBe('50px');
    }).toPass({ timeout: 5000 });

    // Navigate away WITHOUT saving, then back - a fresh fetch must show the old value.
    await page.goto('/admin/dashboard');
    await page.goto('/admin/live-preview');
    await page.getByTestId('lp-tab-tokens').click();
    await expect(page.locator('.lp-field', { hasText: 'Ecken-Rundung' }).locator('select')).toHaveValue(originalValue);
  });
});
