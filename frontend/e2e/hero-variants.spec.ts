/**
 * The hero variants (#35): default (centered), split, editorial and bento, on both projects (the colours in every theme and mode are
 * hero-variants-matrix.spec.ts's). What is pinned here is what a visitor and a keyboard meet: the picture is the first thing to load
 * and has its alt text; nothing overflows at 320 px, not even a long German word; the reading order is the order on the page (the
 * Bento's tab order is its visual order); each layout is the one it says it is, on a wide and on a narrow screen; and the committed
 * baselines of every variant in both modes, in the theme the product ships with (Classic Indigo).
 *
 * The heroes are drawn by the mirror route from an answer of the pages API that the test makes up (support/heroPage.ts).
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { MODES } from './support/themeMatrix';
import { PICTURE, TEXTS, VARIANTS, WITH_PICTURE, openHeroes, type HeroSpec, type Variant } from './support/heroPage';

test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

const hero = (page: Page) => page.locator('section#hero');
const open = (page: Page, baseURL: string | undefined, variant: Variant, extra: Partial<HeroSpec> = {}) =>
  openHeroes(page, baseURL!, [{ variant, id: 'hero', picture: PICTURE, ...extra }]);

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error(`${locator} is not drawn`);
  return { ...found, right: found.x + found.width, bottom: found.y + found.height };
}

/** The page is as wide as the screen: nothing sticks out to the right. */
async function expectNoOverflow(page: Page, what: string) {
  const { page: pageWidth, section } = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    section: (() => {
      const element = document.querySelector('section#hero') as HTMLElement;
      return element.scrollWidth - element.clientWidth;
    })(),
  }));
  expect(pageWidth, `${what}: the page is wider than the screen`).toBeLessThanOrEqual(1);
  expect(section, `${what}: the hero is wider than itself`).toBeLessThanOrEqual(1);
}

// ── The picture ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe('the picture', () => {
  for (const variant of WITH_PICTURE) {
    test(`${variant}: is eager with a high fetch priority, never lazy, has its alt text and has been drawn`, async ({ page, baseURL }) => {
      await open(page, baseURL, variant);

      const images = hero(page).locator('img');
      await expect(images).toHaveCount(1);
      await expect(images).toHaveAttribute('loading', 'eager');
      await expect(images).toHaveAttribute('fetchpriority', 'high');
      await expect(images).toHaveAttribute('alt', TEXTS.alt);
      await expect(hero(page).locator('img[loading="lazy"]')).toHaveCount(0);
      expect(await images.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    });

    test(`${variant}: without a picture the text is all there is, and all of it`, async ({ page, baseURL }) => {
      await open(page, baseURL, variant, { picture: undefined });

      await expect(hero(page).locator('img')).toHaveCount(0);
      await expect(hero(page).locator('h1')).toHaveText(TEXTS.title);
      await expect(hero(page).locator('.hero-subtitle')).toHaveText(TEXTS.subtitle);
      await expect(hero(page).locator('.btn-primary')).toBeVisible();
      await expect(hero(page).locator('.btn-secondary')).toBeVisible();
      await expectNoOverflow(page, `${variant} without a picture`);
    });
  }
});

// ── axe-core ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe('axe-core on the hero (WCAG 2.x A/AA)', () => {
  // The colour contrast is not asked of axe: over a picture it cannot know the background (hero-variants-matrix.spec.ts measures it on the
  // pixels). Everything else it knows is asked: the names of the links and buttons, the alt text, the ARIA. The arrow that scrolls to the
  // next section had no name (link-name, serious) on dev and until this scan looked at it: the scans of keyboard-a11y.spec.ts never
  // included the hero.
  for (const variant of VARIANTS) {
    test(`${variant}: no violations`, async ({ page, baseURL }) => {
      await open(page, baseURL, variant);
      // The page was photographed against a paused clock (support/stablePage.ts); axe runs on timers, and without a running clock it never ends.
      await page.clock.resume();
      const { violations } = await new AxeBuilder({ page })
        .include('section#hero')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .disableRules(['color-contrast'])
        .analyze();
      expect(violations.map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    });
  }
});

// ── The names that a screen reader reads out ──────────────────────────────────

test.describe('the names that a screen reader reads out', () => {
  // The interface has two languages, German and English, and the language of the browser chooses between them (the detector of i18n.js).
  // The arrow that scrolls to the next section is only an icon, so its label is its name: in the language of the page, not always in German.
  for (const [locale, name] of [
    ['de-DE', 'Zum nächsten Abschnitt'],
    ['en-US', 'Go to next section'],
  ] as const) {
    test.describe(`the browser is set to ${locale}`, () => {
      test.use({ locale });
      for (const variant of ['default', 'editorial'] as Variant[]) {
        test(`${variant}: the arrow that scrolls to the next section is named "${name}"`, async ({ page, baseURL }) => {
          await open(page, baseURL, variant);
          const arrow = hero(page).getByRole('link', { name, exact: true });
          await expect(arrow).toHaveAccessibleName(name);
          await expect(arrow).toHaveAttribute('href', '#about');
        });
      }
    });
  }

  // The icons in front of the labels are decoration. With the icon font a glyph is generated content, and generated content is part of the
  // name that the browser computes for a link: the icon would be read out in front of the label. (Here the stylesheet of the icon font is
  // answered by a stand-in that generates a disc, support/heroPage.ts.)
  for (const variant of VARIANTS) {
    test(`${variant}: the icons in the buttons are decoration, and each button is named by its label alone`, async ({ page, baseURL }) => {
      await open(page, baseURL, variant);
      const icons = hero(page).locator('.hero-buttons i');
      await expect(icons).toHaveCount(2);
      for (const icon of await icons.all()) await expect(icon).toHaveAttribute('aria-hidden', 'true');
      await expect(hero(page).getByRole('link', { name: TEXTS.primary, exact: true })).toHaveAccessibleName(TEXTS.primary);
      await expect(hero(page).getByRole('link', { name: TEXTS.secondary, exact: true })).toHaveAccessibleName(TEXTS.secondary);
    });
  }
});

// ── 320 px ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe('no horizontal overflow at 320 px', () => {
  // A long German compound is what a heading in the language of the site breaks first on a narrow screen.
  const LONG = {
    title: 'Qualitätssicherungsmaßnahmendokumentation',
    subtitle: 'Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichen und Rechtsschutzversicherungsgesellschaften.',
  };

  for (const variant of VARIANTS) {
    test(`${variant}`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await open(page, baseURL, variant);
      await expectNoOverflow(page, variant);
    });
  }

  for (const variant of WITH_PICTURE) {
    test(`${variant} with a long word in the heading and in the subtitle`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await open(page, baseURL, variant, { texts: LONG });
      await expectNoOverflow(page, `${variant} with long words`);
    });
  }
});

// ── Reading order ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The focusable elements of the hero in the order Tab visits them, with where they are on the page. A focused button is scrolled into view
 * (smoothly, as the whole page scrolls), so this is where they are on the page and not on the screen: a scroll that is still running after
 * one press must not move an element that is compared with the one that was measured after the press before it.
 */
async function tabOrderInHero(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const visited: { text: string; top: number; left: number }[] = [];
  for (let presses = 0; presses < 80; presses++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return null;
      const box = element.getBoundingClientRect();
      return { inside: !!element.closest('section#hero'), text: (element.textContent || '').trim(), top: box.top + window.scrollY, left: box.left + window.scrollX };
    });
    if (focused?.inside) visited.push(focused);
    else if (visited.length > 0) break; // it has left the hero
  }
  return visited;
}

test.describe('the reading order is the order on the page', () => {
  for (const [name, size] of [['the screen of the project', null], ['320 px', { width: 320, height: 568 }]] as const) {
    test(`bento, at ${name}: Tab visits the buttons in the order they are drawn, and the text comes before the picture`, async ({ page, baseURL }) => {
      if (size) await page.setViewportSize(size);
      await open(page, baseURL, 'bento');

      const visited = await tabOrderInHero(page);
      expect(visited.map((entry) => entry.text)).toEqual([TEXTS.primary, TEXTS.secondary]);
      // Top to bottom, and left to right within a row: what a reader of the page would take as the order.
      const visual = [...visited].sort((a, b) => (Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left));
      expect(visited.map((entry) => entry.text)).toEqual(visual.map((entry) => entry.text));

      // One measurement of all three, as the page is after the last press: Tab has scrolled the second button into view, smoothly, and the
      // scroll is still running when a box is asked for, so that three requests would measure three different pages (in the CI: the heading
      // 222px from the top and the picture 163px, the next attempt 96px).
      const { heading, subtitle, picture } = await page.evaluate(() => {
        const rect = (selector: string) => {
          const { x, y, right, bottom } = document.querySelector(`section#hero ${selector}`)!.getBoundingClientRect();
          return { x, y, right, bottom };
        };
        return { heading: rect('h1'), subtitle: rect('.hero-subtitle'), picture: rect('img') };
      });
      expect(heading.bottom, 'the heading is over everything else').toBeLessThanOrEqual(subtitle.y + 1);
      expect(heading.bottom).toBeLessThanOrEqual(picture.y + 1);
      // The picture is after the text in the DOM, so it must be after it on the page: beside it (to the right) or below it.
      expect(picture.x >= subtitle.right - 1 || picture.y >= subtitle.bottom - 1).toBe(true);
    });
  }

  for (const variant of ['default', 'split', 'editorial'] as Variant[]) {
    test(`${variant}: Tab visits the buttons in the order they are drawn`, async ({ page, baseURL }) => {
      await open(page, baseURL, variant);

      const visited = await tabOrderInHero(page);
      // The arrow that scrolls to the next section is the last element of the two heroes that fill the screen.
      expect(visited.map((entry) => entry.text).filter(Boolean)).toEqual([TEXTS.primary, TEXTS.secondary]);
      const visual = [...visited].sort((a, b) => (Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left));
      expect(visited.map((entry) => entry.text)).toEqual(visual.map((entry) => entry.text));
    });
  }
});

// ── The layouts ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe('the layouts', () => {
  test('bento: an asymmetric grid of two tiles on a wide screen, one tile over the other on a narrow one', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, baseURL, 'bento');
    const [text, media] = await Promise.all([box(hero(page).locator('.hero-bento__tile').first()), box(hero(page).locator('.hero-bento__tile').last())]);
    expect(media.x, 'the picture is beside the text').toBeGreaterThanOrEqual(text.right - 1);
    expect(Math.abs(media.y - text.y), 'in one row').toBeLessThanOrEqual(2);
    const wideImage = await box(hero(page).locator('.hero-bento__image'));
    expect(media.width - wideImage.width, 'the picture fills its tile').toBeLessThanOrEqual(3);
    expect(text.width / media.width, 'asymmetric: 11 parts to 9, the text has the wider tile').toBeCloseTo(11 / 9, 1);
    expect(Math.abs(media.height - text.height), 'the two tiles are as high as each other').toBeLessThanOrEqual(2);
    const heading = await box(hero(page).locator('h1'));
    expect(heading.width, 'the heading has the full width of the grid').toBeGreaterThanOrEqual(text.width + media.width);

    await page.setViewportSize({ width: 400, height: 800 });
    await page.evaluate(() => void document.body.offsetHeight);
    const [narrowText, narrowMedia] = await Promise.all([box(hero(page).locator('.hero-bento__tile').first()), box(hero(page).locator('.hero-bento__tile').last())]);
    expect(narrowMedia.y, 'the picture is below the text').toBeGreaterThanOrEqual(narrowText.bottom - 1);
    expect(Math.abs(narrowMedia.x - narrowText.x), 'in one column').toBeLessThanOrEqual(2);
    expect(Math.abs(narrowMedia.width - narrowText.width)).toBeLessThanOrEqual(2);
    const narrowImage = await box(hero(page).locator('.hero-bento__image'));
    expect(narrowMedia.width - narrowImage.width, 'the picture fills its tile on a narrow screen, too').toBeLessThanOrEqual(3);
  });

  test('bento: the text sits in the middle of its tile, with no void under the buttons', async ({ page, baseURL }) => {
    // The tile is as high as the picture's, which has a height of its own. The text had been at the top of a tile three times as high as it
    // is: a void of 300px under the buttons (#35). Centred, what is left is above and below it in equal parts, and not much.
    const MOST_BELOW_THE_BUTTONS = 96;
    for (const width of [1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, baseURL, 'bento');
      const tile = hero(page).locator('.hero-bento__tile').first();
      const [frame, first, last] = await Promise.all([box(tile), box(tile.locator(':scope > *').first()), box(tile.locator(':scope > *').last())]);
      const above = first.y - frame.y;
      const below = frame.bottom - last.bottom;
      expect(Math.abs(above - below), `${width}px: ${above.toFixed(0)}px above the text and ${below.toFixed(0)}px below the buttons: not in the middle`).toBeLessThanOrEqual(2);
      expect(below, `${width}px: ${below.toFixed(0)}px of nothing under the buttons`).toBeLessThanOrEqual(MOST_BELOW_THE_BUTTONS);
    }
  });

  for (const side of ['right', 'left'] as const) {
    test(`split: half and half, the picture on the ${side}, where it is ${side === 'left' ? 'first' : 'after the text'} for a reader, too`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await open(page, baseURL, 'split', { imagePosition: side });
      const [text, picture] = await Promise.all([box(hero(page).locator('.hero-split__text')), box(hero(page).locator('img'))]);
      expect(Math.abs(text.width - picture.width), 'half and half').toBeLessThanOrEqual(2);
      if (side === 'right') expect(picture.x, 'on the right').toBeGreaterThanOrEqual(text.right - 1);
      else expect(text.x, 'on the left').toBeGreaterThanOrEqual(picture.right - 1);
      // Nothing is reordered by CSS: the picture is first in the DOM exactly when it is on the left.
      const imageFirst = await hero(page).evaluate(
        (element) => !!(element.querySelector('img')!.compareDocumentPosition(element.querySelector('h1')!) & Node.DOCUMENT_POSITION_FOLLOWING),
      );
      expect(imageFirst).toBe(side === 'left');
    });
  }

  test('editorial: the picture fills the hero and the text lies over it; the arrow is in the two heroes that fill the screen only', async ({ page, baseURL }) => {
    await open(page, baseURL, 'editorial');
    const [section, picture] = await Promise.all([box(hero(page)), box(hero(page).locator('img'))]);
    expect(Math.abs(picture.x - section.x) + Math.abs(picture.y - section.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(picture.width - section.width) + Math.abs(picture.height - section.height)).toBeLessThanOrEqual(2);
    const heading = await box(hero(page).locator('h1'));
    expect(heading.x).toBeGreaterThanOrEqual(section.x);
    expect(heading.right).toBeLessThanOrEqual(section.right + 1);
    expect(heading.bottom).toBeLessThanOrEqual(section.bottom);
    await expect(hero(page).locator('a.scroll-down')).toHaveCount(1);
    // The text is above the picture in the stacking order: what is at the middle of the heading is the heading.
    const topmost = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [heading.x + heading.width / 4, heading.y + heading.height / 2]);
    expect(topmost).toBe('H1');
  });

  for (const variant of ['split', 'bento'] as Variant[]) {
    test(`${variant}: no arrow that scrolls on: it is as high as its content`, async ({ page, baseURL }) => {
      await open(page, baseURL, variant);
      await expect(hero(page).locator('a.scroll-down')).toHaveCount(0);
    });
  }

  // The height of the header differs between the screens: the content has to clear it on the narrowest one, too.
  for (const variant of VARIANTS) {
    for (const [name, size] of [['the screen of the project', null], ['320 px', { width: 320, height: 568 }]] as const) {
      test(`${variant}, at ${name}: the content starts below the header`, async ({ page, baseURL }) => {
        if (size) await page.setViewportSize(size);
        await open(page, baseURL, variant);
        const header = await box(page.locator('header.header'));
        const heading = await box(hero(page).locator('h1'));
        expect(heading.y).toBeGreaterThanOrEqual(header.bottom - 1);
      });
    }
  }
});

// ── The committed baselines ───────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe('how it looks', () => {
  for (const variant of VARIANTS) {
    for (const mode of MODES) {
      test(`${variant} · ${mode}`, async ({ page, baseURL }) => {
        await openHeroes(page, baseURL!, [{ variant, id: 'hero', picture: WITH_PICTURE.includes(variant) ? PICTURE : undefined }], { theme: 'classic', mode });
        // The header is the header's own spec: its logo and its menu come from the settings of the site, not from this page.
        // An inline style attribute (not a stylesheet), so CSP's style-src-attr allows it - style-src itself does not.
        await page.locator('header.header').evaluate((el) => el.style.setProperty('visibility', 'hidden', 'important'));
        await expect(hero(page)).toHaveScreenshot(`hero-${variant}-${mode}.png`, { animations: 'disabled', scale: 'css', maxDiffPixelRatio: 0.001 });
      });
    }
  }
});
