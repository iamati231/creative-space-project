/**
 * Shared helpers for the browser-based accessibility specs of Issue #30
 * (touch-targets.spec.ts, keyboard-a11y.spec.ts).
 */
import { expect, Locator, Page } from '@playwright/test';
import { resolvePalette } from '../../src/utils/themePalette';
import { TOP_THEME_TEMPLATES } from '../../src/config/themeTemplates';

/** Issue #30: "Touch-Targets >= 44x44px". */
export const MIN_TARGET_PX = 44;
/** WCAG 1.4.11 (non-text contrast) is what a focus indicator has to meet. */
export const MIN_FOCUS_CONTRAST = 3;

// cta*/link*/focusRing* are optional overrides ('' = derive from the theme); blanking them keeps a
// previously saved override from leaking in - same reasoning as footer-variants.spec.ts.
const OVERRIDE_KEYS = [
  'ctaBackgroundColor', 'ctaBackgroundColorDark', 'ctaTextColor', 'ctaTextColorDark',
  'linkColor', 'linkColorDark', 'focusRingColor', 'focusRingColorDark',
];

/**
 * Opens `path` in a deterministic state: fonts blocked (stable text metrics), visitor colour mode
 * forced to light, and the built-in `classic` preset plus the default header/footer variants pinned
 * in the real API responses. The shared database may hold whatever an earlier spec saved; these
 * specs measure and scan the page, so they must not depend on it.
 */
export async function gotoPinned(page: Page, path = '/'): Promise<void> {
  const preset = TOP_THEME_TEMPLATES.find((t) => t.id === 'classic');
  if (!preset) throw new Error('built-in classic preset is missing');
  const overrides: Record<string, string> = {
    'branding.theme.active': 'classic',
    ...preset.values,
    ...Object.fromEntries(OVERRIDE_KEYS.map((key) => [`branding.${key}`, ''])),
  };
  const routeErrors: string[] = [];

  async function pinned(route: import('@playwright/test').Route, patch: (data: any) => any) {
    const response = await route.fetch();
    if (!response.ok()) {
      routeErrors.push(`${new URL(route.request().url()).pathname} returned HTTP ${response.status()}`);
      await route.fulfill({ response });
      return;
    }
    const body = await response.json();
    await route.fulfill({ json: { ...body, data: patch(body.data) } });
  }

  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.route((url) => url.pathname === '/api/public/settings/ui', (route) =>
    pinned(route, (data) => ({
      ...data,
      branding: { ...data.branding, ...overrides, 'header.variant': 'floating', 'footer.variant': 'minimal' },
    })));
  await page.route((url) => url.pathname === '/api/public/branding', (route) =>
    pinned(route, (data) => ({ ...data, ...overrides })));

  await page.goto(path);
  await expect(page.locator('.contact-form')).toBeVisible();
  await expect.poll(() => page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--bg-color').trim().toLowerCase()))
    .toBe(resolvePalette(overrides).light.background.toLowerCase());
  expect(routeErrors, 'API responses the page depends on').toEqual([]);
}

/** Resolves once every finite CSS transition/animation on the element is done (infinite ones never are). */
export async function settled(locator: Locator): Promise<void> {
  await locator.evaluate((el) =>
    Promise.all(
      el.getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => null)),
    ).then(() => undefined));
}

export type UnfocusedStyle = { borderColor: string; boxShadow: string };

/** The resting border/shadow, read before the element receives focus. */
export async function unfocusedStyle(locator: Locator): Promise<UnfocusedStyle> {
  await settled(locator);
  return locator.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { borderColor: cs.borderTopColor, boxShadow: cs.boxShadow };
  });
}

/**
 * The element has keyboard focus and a visible indicator: an outline >= 2px, a changed border colour
 * or a >= 2px box-shadow ring - whichever contrasts best with what surrounds the element has to reach
 * 3:1. "Surrounds" is the stack of ancestor background colours; background images cannot be read from
 * the DOM, so this is meant for elements on solid surfaces.
 */
export async function expectVisibleFocusIndicator(locator: Locator, unfocused: UnfocusedStyle, label: string): Promise<void> {
  await expect(locator, `${label} should have keyboard focus`).toBeFocused();
  await settled(locator);
  const { focusVisible, best } = await locator.evaluate((el, before) => {
    type RGB = [number, number, number];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    // `css` painted over an opaque backdrop = the colour the user actually sees (the canvas also
    // understands the oklab()/color() values computed style returns for colour-mix()).
    const over = (css: string, backdrop: RGB): RGB => {
      ctx.fillStyle = `rgb(${backdrop.join(',')})`;
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    };
    const channel = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    const lum = ([r, g, b]: RGB) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    const ratio = (a: RGB, b: RGB) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };

    const layers: string[] = [];
    for (let n = el.parentElement; n; n = n.parentElement) layers.push(getComputedStyle(n).backgroundColor);
    let backdrop: RGB = [255, 255, 255];
    for (const layer of layers.reverse()) backdrop = over(layer, backdrop);

    const cs = getComputedStyle(el);
    const found: { kind: string; contrast: number }[] = [];
    if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) {
      found.push({ kind: `outline ${cs.outlineWidth} ${cs.outlineColor}`, contrast: ratio(over(cs.outlineColor, backdrop), backdrop) });
    }
    if (cs.borderTopColor !== before.borderColor && parseFloat(cs.borderTopWidth) > 0) {
      found.push({ kind: `border ${cs.borderTopColor}`, contrast: ratio(over(cs.borderTopColor, backdrop), backdrop) });
    }
    const shadow = /^(.*?)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px$/.exec(cs.boxShadow);
    if (shadow && cs.boxShadow !== before.boxShadow && parseFloat(shadow[5]) >= 2) {
      found.push({ kind: `box-shadow ${shadow[1]}`, contrast: ratio(over(shadow[1], backdrop), backdrop) });
    }
    found.sort((a, b) => b.contrast - a.contrast);
    return { focusVisible: el.matches(':focus-visible'), best: found[0] ?? { kind: 'none', contrast: 0 } };
  }, unfocused);

  expect(focusVisible, `${label}: :focus-visible should match after keyboard focus`).toBe(true);
  expect(best.contrast,
    `${label}: best focus indicator is "${best.kind}" at ${best.contrast.toFixed(2)}:1, needs >= ${MIN_FOCUS_CONTRAST}:1`)
    .toBeGreaterThanOrEqual(MIN_FOCUS_CONTRAST);
}

/** Presses a real Tab (or `key`) and expects `target` to receive focus with a visible indicator. */
export async function tabTo(page: Page, target: Locator, label: string, key: 'Tab' | 'Shift+Tab' = 'Tab'): Promise<void> {
  const before = await unfocusedStyle(target);
  await page.keyboard.press(key);
  await expectVisibleFocusIndicator(target, before, label);
}
