/**
 * The hero variants (#35) in every theme and every mode: no colour and no layout error.
 *
 * One page per theme and mode holds all four variants one below the other, so that the 40 combinations of the issue (4 variants x 5
 * themes x 2 modes) take ten page loads. For every variant the colours that are drawn are read from the page and the contrast of the
 * text is computed here, independently of the app's own palette code (the same reasoning as header-variants.spec.ts: this has to catch
 * a mistake in that code, too, not agree with it). The picture of a variant that draws the content's picture is the worst one for
 * white text, a white one, so that what is measured is the worst case a visitor's picture can be. The default hero has a photo of its
 * own, which a spec replaces by a grey one (stablePage.ts): that grey is its backdrop here.
 *
 * Colour does not depend on the viewport, so this runs on the desktop project only (playwright.config.ts); hero-variants.spec.ts
 * runs on both.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { MODES, THEMES } from './support/themeMatrix';
import { VARIANTS, WHITE_PICTURE, WITH_PICTURE, openHeroes, type Variant } from './support/heroPage';
import { STAND_IN_COLOUR } from './support/stablePage';

test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

const AA = 4.5; // WCAG AA, normal text: the heading and the buttons are held to it, too, although large text would need 3
const NON_TEXT = 3; // WCAG 1.4.11: the ring of a focused control against what is next to it

// ── Colour math, independent of src/utils/themePalette.ts ─────────────────────────────────────────────────────────────────────────

type Rgba = [number, number, number, number]; // channels 0-255, alpha 0-1
const WHITE: Rgba = [255, 255, 255, 1];

const channel = (value: number) => {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const luminance = ([r, g, b]: Rgba) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgba, b: Rgba) => {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
};
/** `top` painted over `bottom`. */
function over(top: Rgba, bottom: Rgba): Rgba {
  const alpha = top[3] + bottom[3] * (1 - top[3]);
  const mix = (i: number) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / alpha;
  return [mix(0), mix(1), mix(2), alpha];
}

/** Any CSS colour as sRGB: the browser itself converts it, so color-mix(), oklab() and color(srgb ...) need no parser here. */
async function toRgba(page: Page, css: string): Promise<Rgba> {
  return page.evaluate((value) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    context.fillStyle = '#010203';
    context.fillStyle = value;
    if (context.fillStyle === '#010203' && value.replace(/\s/g, '').toLowerCase() !== '#010203') throw new Error(`not a colour: ${value}`);
    context.clearRect(0, 0, 1, 1);
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255] as Rgba;
  }, css);
}

/** The colours in a computed `background-image` that is a gradient (`linear-gradient(135deg, rgb(..), rgb(..))`), or none. */
const coloursIn = (css: string): string[] => css.match(/rgba?\([^)]*\)/g) ?? [];

// ── What is drawn ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Drawn {
  /** What the heading is on: every colour it can be on (a gradient has two ends). */
  band: Rgba[];
  /** What the text of the section is on: the same, or the bento tile over it. */
  text: Rgba[];
}

/**
 * The colours behind the text of one variant. The default has the gradient that darkens its photo, the editorial the scrim over the
 * whitest picture, split and bento the band; the text of the bento is on a tile over the band.
 */
async function backdropOf(page: Page, variant: Variant, id: string): Promise<Drawn> {
  const section = page.locator(`section#${id}`);
  const style = await section.evaluate((element) => ({
    backgroundColor: getComputedStyle(element).backgroundColor,
    backgroundImage: getComputedStyle(element).backgroundImage,
    scrim: getComputedStyle(element, '::before').backgroundColor,
    tile: getComputedStyle(element.querySelector('.hero-bento__tile') ?? element).backgroundColor,
  }));

  if (variant === 'default') {
    // linear-gradient(rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0.6)), url("...")
    const stops = coloursIn(style.backgroundImage.split(', url(')[0]);
    expect(stops.length, `the gradient over the photo of the default hero: ${style.backgroundImage}`).toBeGreaterThan(0);
    const photo = await toRgba(page, STAND_IN_COLOUR);
    const layers = await Promise.all(stops.map(async (stop) => over(await toRgba(page, stop), photo)));
    return { band: layers, text: layers };
  }
  if (variant === 'editorial') {
    const scrim = [over(await toRgba(page, style.scrim), WHITE)];
    return { band: scrim, text: scrim };
  }
  const band = [over(await toRgba(page, style.backgroundColor), WHITE)];
  if (variant === 'split') return { band, text: band };
  return { band, text: [over(await toRgba(page, style.tile), band[0])] };
}

/** What Chromium paints round a button that Tab has reached, read from the element: the ring is 2px outside the button, on the backdrop. */
async function focusRingOf(page: Page, element: Locator) {
  await page.keyboard.press('Tab'); // the focus that follows counts as the keyboard's, wherever this one lands
  await element.focus();
  return element.evaluate((node) => {
    const style = getComputedStyle(node);
    return { visible: node.matches(':focus-visible'), style: style.outlineStyle, width: parseFloat(style.outlineWidth), color: style.outlineColor };
  });
}

/** A text colour as it reaches the eye: its own alpha and the element's opacity, over the backdrop. */
async function textOver(page: Page, element: ReturnType<Page['locator']>, backdrop: Rgba): Promise<Rgba> {
  const { color, opacity } = await element.evaluate((node) => ({ color: getComputedStyle(node).color, opacity: getComputedStyle(node).opacity }));
  const [r, g, b, a] = await toRgba(page, color);
  return over([r, g, b, a * Number(opacity)], backdrop);
}

// ── The matrix ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

for (const theme of THEMES) {
  for (const mode of MODES) {
    test(`${theme} · ${mode}: every hero variant is readable, in the screen and has its picture`, async ({ page, baseURL }) => {
      await openHeroes(
        page,
        baseURL!,
        VARIANTS.map((variant) => ({ variant, id: `hero-${variant}`, picture: WITH_PICTURE.includes(variant) ? WHITE_PICTURE : undefined })),
        { theme, mode },
      );

      const errors: string[] = [];
      for (const variant of VARIANTS) {
        const id = `hero-${variant}`;
        const section = page.locator(`section#${id}`);
        const drawn = await backdropOf(page, variant, id);
        const worst = async (name: string, element: ReturnType<Page['locator']>, backdrops: Rgba[]) => {
          for (const backdrop of backdrops) {
            const ratio = contrast(await textOver(page, element, backdrop), backdrop);
            if (ratio < AA) errors.push(`${variant} ${name}: ${ratio.toFixed(2)}:1 on rgb(${backdrop.slice(0, 3).map(Math.round)}) (needs ${AA}:1)`);
          }
        };

        await worst('heading', section.locator('h1'), drawn.band);
        await worst('subtitle', section.locator('.hero-subtitle'), drawn.text);
        await worst('secondary button', section.locator('.btn-secondary'), drawn.text);

        // The primary button is the theme's call to action: its text on both ends of its own gradient (or its colour).
        const primary = section.locator('.btn-primary');
        const { color, image, fill } = await primary.evaluate((node) => ({
          color: getComputedStyle(node).color,
          image: getComputedStyle(node).backgroundImage,
          fill: getComputedStyle(node).backgroundColor,
        }));
        const text = await toRgba(page, color);
        for (const end of coloursIn(image).length > 0 ? coloursIn(image) : [fill]) {
          const background = over(await toRgba(page, end), drawn.text[0]);
          const ratio = contrast(over(text, background), background);
          if (ratio < AA) errors.push(`${variant} primary button: ${ratio.toFixed(2)}:1 on ${end} (needs ${AA}:1)`);
        }

        // The ring of the keyboard focus on the primary button is drawn, and it can be seen on the backdrop of its variant.
        const ring = await focusRingOf(page, primary);
        if (!ring.visible) errors.push(`${variant}: the primary button is not :focus-visible after Tab and focus()`);
        else if (ring.style === 'none' || ring.width < 2) errors.push(`${variant}: the focus ring is ${ring.style} ${ring.width}px`);
        else {
          const ringColour = await toRgba(page, ring.color);
          for (const backdrop of drawn.text) {
            const ratio = contrast(ringColour, backdrop);
            if (ratio < NON_TEXT) errors.push(`${variant} focus ring ${ring.color}: ${ratio.toFixed(2)}:1 on rgb(${backdrop.slice(0, 3).map(Math.round)}) (needs ${NON_TEXT}:1)`);
          }
        }

        // The layout: the texts are inside the screen's width, the picture has been drawn.
        const outside = await section.evaluate((element) => {
          const width = document.documentElement.clientWidth;
          return Array.from(element.querySelectorAll('h1, .hero-subtitle, .btn'))
            .map((node) => ({ text: (node.textContent || '').trim(), box: node.getBoundingClientRect() }))
            .filter(({ box }) => box.width === 0 || box.left < -1 || box.right > width + 1)
            .map(({ text }) => text);
        });
        if (outside.length > 0) errors.push(`${variant}: not inside the screen: ${outside.join(', ')}`);
        if (WITH_PICTURE.includes(variant)) {
          const loaded = await section.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0);
          if (!loaded) errors.push(`${variant}: the picture was not drawn`);
        }
      }

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) errors.push(`the page is ${overflow}px wider than the screen`);

      expect(errors, `${theme} ${mode}`).toEqual([]);
    });
  }
}
