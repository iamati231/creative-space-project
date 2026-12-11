import type { Page } from '@playwright/test';
import { resolvePalette } from '../../src/utils/themePalette';
import { TOP_THEME_TEMPLATES } from '../../src/config/themeTemplates';

/**
 * The five built-in themes in both colour modes, for the specs that run one check per theme and mode. The theme is pinned the way
 * footer-variants.spec.ts pins it (every colour key of the preset, so that nothing a database has saved leaks in), and the mode the way
 * header-variants.spec.ts forces it (the visitor's own preference in localStorage, which wins over any default).
 */
export type Theme = 'classic' | 'ocean' | 'minimal' | 'sunset' | 'forest';
export type Mode = 'light' | 'dark';
export const THEMES: Theme[] = ['classic', 'ocean', 'minimal', 'sunset', 'forest'];
export const MODES: Mode[] = ['light', 'dark'];

// None of the presets overrides these: they are derived from the theme's own colours, and a value another run saved must not leak in.
const EMPTY_OVERRIDE_KEYS = [
  'ctaBackgroundColor', 'ctaBackgroundColorDark', 'ctaTextColor', 'ctaTextColorDark',
  'linkColor', 'linkColorDark', 'focusRingColor', 'focusRingColorDark',
];

function overridesFor(theme: Theme): Record<string, string> {
  const preset = TOP_THEME_TEMPLATES.find((t) => t.id === theme);
  if (!preset) throw new Error(`Unknown theme preset: ${theme}`);
  return {
    'branding.theme.active': theme,
    ...preset.values,
    ...Object.fromEntries(EMPTY_OVERRIDE_KEYS.map((key) => [`branding.${key}`, ''])),
  };
}

/**
 * Pins the theme and the mode of every page the context opens next. Call it before the first navigation. It returns the problems the
 * routes found with the real responses (an answer that is not the API's own shape is passed on untouched, so that the app's own error
 * path runs, and is reported here): a test that asserts this list is empty cannot pass on a theme that was never applied.
 */
export async function pinTheme(page: Page, theme: Theme, mode: Mode | 'auto', more: Record<string, string> = {}): Promise<string[]> {
  // `more`: other settings of the branding that the page needs (the header variant), in the answers next to the theme.
  const overrides = { ...overridesFor(theme), ...more };
  const problems: string[] = [];
  await page.addInitScript((m) => window.localStorage.setItem('theme', m), mode);

  const serve = async (pathname: string, merge: (data: Record<string, any>) => Record<string, any>) => {
    await page.route(
      (url) => url.pathname === pathname,
      async (route) => {
        const response = await route.fetch();
        let body: any = null;
        try {
          body = await response.json();
        } catch {
          // reported below
        }
        if (!response.ok() || body?.success !== true || typeof body.data !== 'object' || body.data === null) {
          problems.push(`${pathname}: HTTP ${response.status()}, not the API's own shape`);
          await route.fulfill({ response });
          return;
        }
        await route.fulfill({ json: { ...body, data: merge(body.data) } });
      },
    );
  };
  await serve('/api/public/branding', (data) => ({ ...data, ...overrides }));
  await serve('/api/public/settings/ui', (data) => ({ ...data, branding: { ...data.branding, ...overrides } }));
  return problems;
}

/** Waits until the theme has reached the page: the mode alone says nothing about it, the branding arrives after the first render. `mode` is the one drawn (for "auto": the one of the system). */
export async function waitForTheme(page: Page, theme: Theme, mode: Mode): Promise<void> {
  const expectedDark = resolvePalette(overridesFor(theme)).dark.background.toLowerCase();
  await page.waitForFunction(
    (expected) => getComputedStyle(document.documentElement).getPropertyValue('--brand-bg-dark').trim().toLowerCase() === expected,
    expectedDark,
    { timeout: 15_000 },
  );
  await page.waitForFunction((m) => document.documentElement.getAttribute('data-theme') === m, mode, { timeout: 15_000 });
}
