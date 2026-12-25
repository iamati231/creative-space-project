/**
 * Title and subtitle of a portfolio card are readable over its picture, in every variant, in light and dark mode.
 *
 * The picture is the worst one for white text, a white one (as in hero-variants-matrix). The contrast is computed from what the browser
 * draws: the text is hidden, its box is photographed, and its colour (own alpha and opacity included) is compared with the lightest pixel
 * behind it. So a base style that overrides the colour and a scrim too thin for a bright picture both show up.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { endMotion } from './support/heroPage';
import { makeDeterministic, openSettled } from './support/stablePage';
import { MODES, pinTheme, waitForTheme, type Mode } from './support/themeMatrix';

test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

const AA = 4.5;
const SLUG = 'portfolio-contrast-e2e';
const PICTURE = '/e2e-portfolio-white.svg';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#ffffff"/></svg>';

const SLIDES = [
  { title: 'Website-Relaunch', subtitle: 'Responsive Design mit Shop-Integration', tag: 'E-Commerce', bg: PICTURE },
  // No tag: the title is the highest thing on the scrim. Both texts wrap on narrow cards.
  { title: 'Kundenportal mit Lernplattform', subtitle: 'Logo, Corporate Design und neue Website', bg: PICTURE },
  { title: 'Webportal', subtitle: 'LMS mit Forum', tag: 'Portal', bg: PICTURE },
];

async function open(page: Page, baseURL: string, variant: string, mode: Mode): Promise<void> {
  await makeDeterministic(page, baseURL);
  await pinTheme(page, 'classic', mode);
  await page.route((url) => url.pathname === PICTURE, (route) => route.fulfill({ contentType: 'image/svg+xml', body: SVG }));
  const content = [{ id: 'portfolio', type: 'portfolio', variant, visible: true, anchor: 'portfolio', content: { sectionTitle: 'Portfolio', slides: SLIDES } }];
  await page.route(
    (url) => url.pathname === `/api/pages/${SLUG}`,
    (route) =>
      route.fulfill({
        json: {
          success: true,
          message: 'OK',
          data: { slug: SLUG, title: 'Portfolio E2E', home: false, type: 'STANDARD', navVisible: false, navOrder: 0, seo: null, translations: null, publishedAt: '2026-06-15T12:00:00', content },
        },
      }),
  );
  await openSettled(page, `/?mirror=${SLUG}`, ['portfolio']);
  await waitForTheme(page, 'classic', mode);
  await endMotion(page);
}

/** Any CSS colour (color-mix() computes to color(srgb ...)) as sRGB bytes: `reader` is a blank page whose canvas converts it. */
const rgba = (reader: Page, css: string) =>
  reader.evaluate((value) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  }, css);

const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The lightest pixel of what is drawn in `clip`. */
async function lightest(page: Page, reader: Page, clip: { x: number; y: number; width: number; height: number }): Promise<number[]> {
  const png = await page.screenshot({ clip, scale: 'css' });
  return reader.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let best = 0;
    const weight = (i: number) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    for (let i = 4; i < data.length; i += 4) if (weight(i) > weight(best)) best = i;
    return [data[best], data[best + 1], data[best + 2]];
  }, png.toString('base64'));
}

/** The contrast of a text against the lightest thing behind it. */
async function contrastOf(page: Page, reader: Page, text: Locator): Promise<number> {
  const style = await text.evaluate((node) => ({ color: getComputedStyle(node).color, opacity: getComputedStyle(node).opacity }));
  const box = (await text.boundingBox())!;
  await text.evaluate((node: HTMLElement) => (node.style.visibility = 'hidden'));
  const behind = await lightest(page, reader, box);
  await text.evaluate((node: HTMLElement) => (node.style.visibility = ''));
  const [r, g, b, a] = await rgba(reader, style.color);
  const alpha = (a / 255) * Number(style.opacity);
  const drawn = [r, g, b].map((value, i) => value * alpha + behind[i] * (1 - alpha));
  const [high, low] = [luminance(drawn), luminance(behind)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

for (const variant of ['default', 'grid', 'masonry', 'featured']) {
  for (const mode of MODES) {
    test(`${variant} · ${mode}: title and subtitle reach ${AA}:1 on a white picture`, async ({ page, context, baseURL }) => {
      await open(page, baseURL!, variant, mode);
      const reader = await context.newPage();
      const slider = variant === 'default';
      const cards = page.locator(slider ? '.slide' : '.portfolio-card');
      await expect(cards).toHaveCount(SLIDES.length);
      if (!slider) expect(await page.locator('.portfolio-card__img').evaluateAll((images) => images.every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);

      const failures: string[] = [];
      for (let i = 0; i < SLIDES.length; i++) {
        if (slider) await page.locator('.slider-dot').nth(i).dispatchEvent('click');
        const card = cards.nth(i);
        await card.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await card.hover();
        const top = (await card.boundingBox())!;
        // Control: the slider's picture is a CSS background, so check that it is drawn where no scrim is.
        if (slider && i === 0) expect(await lightest(page, reader, { x: top.x + top.width / 2, y: top.y + 2, width: 1, height: 1 })).toEqual([255, 255, 255]);
        for (const part of slider ? ['.slide-title', '.slide-subtitle'] : ['.portfolio-card__title', '.portfolio-card__sub']) {
          const text = card.locator(part);
          await expect(text).toBeVisible();
          expect((await text.boundingBox())!.y, `card ${i} ${part} is cut off at the top`).toBeGreaterThanOrEqual(top.y);
          const ratio = await contrastOf(page, reader, text);
          if (ratio < AA) failures.push(`card ${i} ${part}: ${ratio.toFixed(2)}:1`);
        }
      }

      // The tag keeps the theme's own call-to-action text colour.
      const cta = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--cta-text').trim());
      const tag = await page.locator('.slide-tag').first().evaluate((node) => getComputedStyle(node).color);
      expect(await rgba(reader, tag)).toEqual(await rgba(reader, cta));
      expect(failures, `${variant} ${mode}`).toEqual([]);
    });
  }
}
