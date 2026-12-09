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
 * in the real API responses (`headerVariant` picks another header variant). The shared database may hold
 * whatever an earlier spec saved; these specs measure and scan the page, so they must not depend on it.
 */
export async function gotoPinned(
  page: Page,
  path = '/',
  { headerVariant = 'floating' }: { headerVariant?: 'classic' | 'floating' | 'minimal' } = {},
): Promise<void> {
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
      branding: { ...data.branding, ...overrides, 'header.variant': headerVariant, 'footer.variant': 'minimal' },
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

export type PhotoShade = 'white' | 'black';

/**
 * Replaces the hero's remote background photo with a flat colour, so a test sees the same pixels offline and on
 * CI. The hero paints rgba(0,0,0,.6) over its photo, which bounds what the transparent header can sit on: a white
 * photo is the brightest backdrop possible (#666), a black one the darkest (#000). Register before navigating.
 */
export async function stubHeroPhoto(page: Page, shade: PhotoShade): Promise<void> {
  const fill = shade === 'white' ? '#fff' : '#000';
  await page.route(/images\.unsplash\.com/, (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8"><rect width="8" height="8" fill="${fill}"/></svg>`,
  }));
}

/**
 * The focus indicator of `target` is visible on top of a photo (WCAG 1.4.11: >= 3:1 against what is next to it).
 * A background image has no colour in the DOM, so this compares two real screenshots of the control's
 * surroundings - unfocused and focused. On each of the four sides of the control, the changed pixel with the most
 * contrast is the indicator and the unfocused pixel under it is its backdrop. The page must already be in keyboard
 * modality (a Tab press), otherwise focus() does not match :focus-visible.
 */
export async function expectFocusIndicatorOverPhoto(page: Page, target: Locator, label: string): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await settled(target);
  const box = await target.boundingBox();
  if (!box) throw new Error(`${label}: the control has no box`);

  const PAD = 6; // the indicator is a 2px outline at a 2px offset, so it lies within 4px of the control
  const x0 = Math.max(0, Math.floor(box.x) - PAD);
  const y0 = Math.max(0, Math.floor(box.y) - PAD);
  const clip = { x: x0, y: y0, width: Math.ceil(box.x + box.width) + PAD - x0, height: Math.ceil(box.y + box.height) + PAD - y0 };
  const shoot = () => page.screenshot({ clip, animations: 'disabled' });

  const before = await shoot();
  await target.focus();
  await settled(target);
  const after = await shoot();

  const sides = await page.evaluate(async ({ before: a64, after: b64, rect, scale }) => {
    const read = async (b64png: string) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64png), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    };
    const [a, b] = [await read(a64), await read(b64)];
    const channel = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    const lum = (d: Uint8ClampedArray, i: number) => 0.2126 * channel(d[i]) + 0.7152 * channel(d[i + 1]) + 0.0722 * channel(d[i + 2]);
    // The control's own box inside the screenshot (device pixels); the strips around it are where the indicator lies.
    const [left, top, right, bottom] = [rect.left * scale, rect.top * scale, rect.right * scale, rect.bottom * scale];
    const strips: Record<string, number[]> = {
      top: [left, 0, right, top], bottom: [left, bottom, right, a.height],
      left: [0, top, left, bottom], right: [right, top, a.width, bottom],
    };
    return Object.entries(strips).map(([side, [sx0, sy0, sx1, sy1]]) => {
      let best = 1;
      let changed = 0;
      for (let y = Math.max(0, Math.floor(sy0)); y < Math.min(a.height, Math.ceil(sy1)); y++) {
        for (let x = Math.max(0, Math.floor(sx0)); x < Math.min(a.width, Math.ceil(sx1)); x++) {
          const i = (y * a.width + x) * 4;
          const delta = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
          if (delta < 16) continue;
          changed += 1;
          const [hi, lo] = [lum(a.data, i), lum(b.data, i)].sort((p, q) => q - p);
          best = Math.max(best, (hi + 0.05) / (lo + 0.05));
        }
      }
      return { side, changed, best };
    });
  }, {
    before: before.toString('base64'),
    after: after.toString('base64'),
    rect: { left: box.x - x0, top: box.y - y0, right: box.x + box.width - x0, bottom: box.y + box.height - y0 },
    scale: await page.evaluate(() => window.devicePixelRatio),
  });

  for (const { side, changed, best } of sides) {
    expect(best,
      `${label}: the focus indicator on the ${side} side reaches ${best.toFixed(2)}:1 against the photo (${changed} changed pixels), needs >= ${MIN_FOCUS_CONTRAST}:1`)
      .toBeGreaterThanOrEqual(MIN_FOCUS_CONTRAST);
  }
}

/**
 * `tabTo` for a control on the transparent header (page not scrolled): focus still arrives by a real Tab press, but the
 * indicator is measured on pixels against the hero photo (stub it with stubHeroPhoto), because `tabTo` derives the
 * backdrop from ancestor background colours and the photo is not one of them - the white ring would read as white on white.
 */
export async function tabToOverPhoto(page: Page, target: Locator, label: string): Promise<void> {
  await page.keyboard.press('Tab');
  await expect(target, `${label} should have keyboard focus`).toBeFocused();
  await expectFocusIndicatorOverPhoto(page, target, label);
}

/**
 * The text colour of `locator` reaches `min`:1 (WCAG 1.4.3, 4.5 for normal text) against the stack of ancestor
 * background colours. For text on solid surfaces - a background image is not in the DOM (see
 * expectFocusIndicatorOverPhoto). axe-core cannot stand in for this on a menu that overlaps the hero: it reports
 * such text as "needs review" instead of failing it.
 */
export async function expectReadableText(locator: Locator, label: string, min = 4.5): Promise<void> {
  const { ratio, color, backdrop } = await locator.evaluate((el) => {
    type RGB = [number, number, number];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    const over = (css: string, below: RGB): RGB => {
      ctx.fillStyle = `rgb(${below.join(',')})`;
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    };
    const channel = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    const lum = ([r, g, b]: RGB) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

    const layers: string[] = [];
    for (let n = el.parentElement; n; n = n.parentElement) layers.push(getComputedStyle(n).backgroundColor);
    let below: RGB = [255, 255, 255];
    for (const layer of layers.reverse()) below = over(layer, below);
    const fg = over(getComputedStyle(el).color, below);
    const [hi, lo] = [lum(fg), lum(below)].sort((x, y) => y - x);
    return { ratio: (hi + 0.05) / (lo + 0.05), color: `rgb(${fg.join(',')})`, backdrop: `rgb(${below.join(',')})` };
  });
  expect(ratio, `${label}: ${color} on ${backdrop} is ${ratio.toFixed(2)}:1, needs >= ${min}:1`).toBeGreaterThanOrEqual(min);
}
