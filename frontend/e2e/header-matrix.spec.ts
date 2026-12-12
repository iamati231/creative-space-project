import { expect, test, type Page } from '@playwright/test';
import { THEMES } from './support/themeMatrix';
import { APPEARANCES, HEADER_VARIANTS, LABEL_SETS, openHeader, resize, scrollTo, type Appearance, type HeaderVariant, type LabelSet } from './support/headerPage';
import { COMPACT_UP_TO, headerViolations, measureHeader, TARGET, type Box, type HeaderGeometry } from './support/headerGeometry';

/**
 * Epic #24, issue #35: what the redesigned header does everywhere it can be. header-utility.spec.ts asks the boxes of the header at the sizes of
 * phones and tablets for the header of the site's own seed; this is the same question for every header variant (classic, floating, minimal), every
 * theme, every colour mode (light, dark and auto, with the system on each side), the labels of each language, the breakpoint and the pixel on each
 * side of it, a phone held sideways, the bar the header becomes when the page is scrolled, and the menu that is opened from it. The keyboard and the
 * focus ring of the same controls are held by keyboard-a11y.spec.ts, the size of their targets by touch-targets.spec.ts (both of the mobile
 * project; every measurement here asks for the 44px as well).
 *
 * The labels: the interface has two languages, German and English, and the toggle of the header switches between them (tested below). Turkish
 * is not one of them: nothing a visitor can choose shows a Turkish interface. A site can still carry a navigation that is written in Turkish
 * (a page of its own is translated into it), and its labels are longer than the German ones: so Turkish, and a set of the longest German
 * labels, are label sets of the navigation here, not languages of the toggle.
 */
test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

const SIZES: Array<[number, number]> = [
  [320, 568], [375, 667], [390, 844], [430, 932], // phones
  [667, 375], [844, 390], [932, 430], // phones held sideways
  [768, 1024], [820, 1180], [1024, 768], [1180, 820], // tablets, both ways
  [COMPACT_UP_TO - 1, 800], [COMPACT_UP_TO, 800], [COMPACT_UP_TO + 1, 800], // the breakpoint, and one pixel on each side of it
  [1280, 800], [1920, 1080],
];
// The sizes at which the menu is what the navigation is: up to the breakpoint, and on every screen in the minimal header.
const MENU_SIZES: Array<[number, number]> = [[320, 568], [375, 667], [390, 844], [430, 932], [667, 375], [844, 390], [932, 430], [768, 1024], [COMPACT_UP_TO, 800]];
const MINIMAL_WIDE: Array<[number, number]> = [[1280, 800], [1920, 1080]];

const where = (variant: HeaderVariant, what: string, state: string) => `${variant}/${what}/${state}`;

test.describe('header matrix (#35)', () => {
  for (const variant of HEADER_VARIANTS) {
    for (const labels of Object.keys(LABEL_SETS) as LabelSet[]) {
      test(`${variant} header, ${labels} labels: right at every size, on top and as the bar`, async ({ page, baseURL }) => {
        await openHeader(page, baseURL!, { variant, labels });
        const violations: string[] = [];
        for (const [width, height] of SIZES) {
          await resize(page, width, height);
          for (const state of ['top', 'bar'] as const) {
            await scrollTo(page, state);
            violations.push(...headerViolations(await measureHeader(page), where(variant, labels, state), variant === 'minimal'));
          }
        }
        expect(violations).toEqual([]);
      });
    }
  }

  test('the breakpoint: up to 992px the navigation is the menu, from 993px it is inline, in every variant; the controls are one pill on both sides of it', async ({ page, baseURL }) => {
    const violations: string[] = [];
    for (const variant of HEADER_VARIANTS) {
      await openHeader(page, baseURL!, { variant, labels: 'tr' }); // the longest of the three languages' labels that the navigation is likely to have
      for (const [width, compact] of [[COMPACT_UP_TO - 1, true], [COMPACT_UP_TO, true], [COMPACT_UP_TO + 1, false], [1280, false], [1920, false]] as const) {
        await resize(page, width, 800);
        const shown = await page.evaluate(() => {
          const display = (selector: string) => getComputedStyle(document.querySelector(selector)!).display;
          return {
            nav: display('header .nav') !== 'none',
            menu: display('.mobile-menu-btn') !== 'none',
            // The pill is a box at every width; the switch of the wide header (its track and its thumb) is not in the page at all.
            group: display('.header-utility'),
            icon: display('.toggle-icon'),
            switchParts: document.querySelectorAll('.toggle-track, .toggle-thumb').length,
          };
        });
        const expected = { nav: compact ? false : variant !== 'minimal', menu: compact || variant === 'minimal', group: 'flex', icon: 'block', switchParts: 0 };
        if (JSON.stringify(shown) !== JSON.stringify(expected)) violations.push(`${variant} @${width}px: drawn ${JSON.stringify(shown)}, expected ${JSON.stringify(expected)}`);
      }
    }
    expect(violations).toEqual([]);
  });

  for (const variant of HEADER_VARIANTS) {
    test(`${variant} header: the language toggle switches German and English, and the header stays right in both`, async ({ page, baseURL }) => {
      await openHeader(page, baseURL!, { variant });
      const violations: string[] = [];
      const toggle = page.getByTestId('language-toggle');
      const labelsOf = async () => page.locator('header .nav ul li a').allTextContents();
      const german = await labelsOf();
      for (const [width, height] of [[320, 568], [390, 844], [844, 390], [COMPACT_UP_TO, 800], [COMPACT_UP_TO + 1, 800], [1280, 800]] as const) {
        await resize(page, width, height);
        for (const next of ['EN', 'DE'] as const) {
          await expect(toggle, 'the button offers the language that is not the current one').toContainText(next);
          await toggle.click();
          await expect(toggle).toContainText(next === 'EN' ? 'DE' : 'EN');
          await scrollTo(page, 'top');
          violations.push(...headerViolations(await measureHeader(page), where(variant, next === 'EN' ? 'english' : 'german', 'top'), variant === 'minimal'));
          expect((await labelsOf()).length, 'the same links in both languages').toBe(german.length);
        }
      }
      expect(violations).toEqual([]);
    });
  }

  for (const variant of HEADER_VARIANTS) {
    test(`${variant} header: the opened menu fits the screen or scrolls, and every item can be reached, on top and as the bar`, async ({ page, baseURL }) => {
      await openHeader(page, baseURL!, { variant });
      const violations: string[] = [];
      for (const [width, height] of [...MENU_SIZES, ...(variant === 'minimal' ? MINIMAL_WIDE : [])]) {
        await resize(page, width, height);
        for (const state of ['top', 'bar'] as const) {
          await scrollTo(page, state);
          await page.locator('.mobile-menu-btn').click();
          await expect(page.locator('header .nav')).toHaveClass(/active/);
          violations.push(...(await menuViolations(page, where(variant, 'menu', state))));
          await page.locator('.mobile-menu-btn').click();
          await expect(page.locator('header .nav')).not.toHaveClass(/active/);
        }
      }
      expect(violations).toEqual([]);
    });
  }

  for (const variant of HEADER_VARIANTS) {
    test(`${variant} header: a phone or a tablet that is turned with the menu open`, async ({ page, baseURL }) => {
      await openHeader(page, baseURL!, { variant });
      const violations: string[] = [];
      const menu = page.locator('header .nav');
      const button = page.locator('.mobile-menu-btn');

      // Upright to sideways: the menu stays open, and it fits the screen it is now on.
      await resize(page, 390, 844);
      await button.click();
      await expect(menu).toHaveClass(/active/);
      await resize(page, 844, 390);
      await expect(menu, 'a menu that is open stays open on a screen that is still compact').toHaveClass(/active/);
      violations.push(...(await menuViolations(page, where(variant, 'turned', 'top'))));
      await button.click();

      // A tablet from portrait to landscape, across the breakpoint: where the navigation is inline the menu is shut (an open one would stay as a
      // card under the header, with no button to shut it, and keep the Tab key inside its links); the minimal header has the menu on every screen.
      await resize(page, COMPACT_UP_TO, 800);
      await button.click();
      await expect(menu).toHaveClass(/active/);
      await resize(page, COMPACT_UP_TO + 1, 800);
      if (variant === 'minimal') {
        await expect(menu, 'the minimal header has the menu on every screen').toHaveClass(/active/);
        violations.push(...(await menuViolations(page, where(variant, 'widened', 'top'))));
        await button.click();
      } else {
        await expect(menu, 'the inline navigation is not an open menu').not.toHaveClass(/active/);
        await expect(button).toHaveAttribute('aria-expanded', 'false');
        const position = await menu.evaluate((el) => getComputedStyle(el).position);
        if (position === 'absolute') violations.push(`${variant} @${COMPACT_UP_TO + 1}px: the inline navigation is drawn as the card of the menu`);
      }
      violations.push(...headerViolations(await measureHeader(page), where(variant, 'widened', 'top'), variant === 'minimal'));
      // And back: the compact header is shut, and one tap opens it.
      await resize(page, COMPACT_UP_TO, 800);
      await expect(menu).not.toHaveClass(/active/);
      violations.push(...headerViolations(await measureHeader(page), where(variant, 'narrowed', 'top'), variant === 'minimal'));
      await button.click();
      await expect(menu).toHaveClass(/active/);
      expect(violations).toEqual([]);
    });
  }

  // Colour: every control and every link is readable on what it is drawn on, in every theme and mode, in the bar, over the hero and in the menu.
  for (const variant of HEADER_VARIANTS) {
    for (const appearance of APPEARANCES) {
      for (const theme of THEMES) {
        test(`${variant} header, ${theme}, ${appearance}: one colour for the controls, readable on the bar, over the hero and in the menu`, async ({ page, baseURL }) => {
          await openHeader(page, baseURL!, { variant, theme, appearance });
          const violations: string[] = [];
          for (const [width, height] of [[320, 568], [390, 844], [COMPACT_UP_TO + 1, 800], [1280, 800]] as const) {
            await resize(page, width, height);
            for (const state of ['top', 'bar'] as const) {
              await scrollTo(page, state);
              const label = where(variant, `${theme}/${appearance}`, state);
              const g = await measureHeader(page);
              violations.push(...headerViolations(g, label, variant === 'minimal'));
              violations.push(...(await colourViolations(page, g, label, variant, state)));
              if (g.menu) {
                await page.locator('.mobile-menu-btn').click();
                await expect(page.locator('header .nav')).toHaveClass(/active/);
                violations.push(...(await menuColourViolations(page, `${label}/menu`)));
                await page.locator('.mobile-menu-btn').click();
              }
            }
          }
          expect(violations).toEqual([]);
        });
      }
    }
  }
});

// ── what is asked of the open menu ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The menu hangs below the header: it must not hang below the screen as well, or it must scroll, and the last item must be reachable. */
async function menuViolations(page: Page, label: string): Promise<string[]> {
  const m = await page.evaluate(() => {
    const nav = document.querySelector('header .nav.active') as HTMLElement;
    const box = (el: Element) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; };
    const links = Array.from(nav.querySelectorAll('a'));
    nav.scrollTop = 0;
    const panel = box(nav);
    const first = box(links[0]);
    const heights = links.map((link) => box(link).height);
    nav.scrollTop = nav.scrollHeight; // as far as the panel scrolls
    const last = box(links[links.length - 1]);
    const out = {
      panel, first, last, heights,
      scrolls: nav.scrollHeight > nav.clientHeight + 1,
      overflowY: getComputedStyle(nav).overflowY,
      screen: { width: document.documentElement.clientWidth, height: window.innerHeight },
      pageWidth: document.documentElement.scrollWidth,
      headerBottom: box(document.querySelector('header.header')!).bottom,
    };
    nav.scrollTop = 0;
    return out;
  });
  const bad: string[] = [];
  const at = `${label} @${m.screen.width}x${m.screen.height}`;
  const px = (n: number) => `${Math.round(n * 10) / 10}px`;
  if (m.panel.bottom > m.screen.height + 0.5) bad.push(`${at}: the menu hangs ${px(m.panel.bottom - m.screen.height)} below the screen (it ends ${px(m.panel.bottom)}, the screen ${px(m.screen.height)} high)`);
  if (m.panel.top < m.headerBottom - 1 || m.panel.top > m.headerBottom + 1) bad.push(`${at}: the menu starts ${px(m.panel.top)}, the header ends ${px(m.headerBottom)}`);
  if (m.first.top < m.panel.top - 0.5 || m.first.bottom > m.panel.bottom + 0.5) bad.push(`${at}: the first item (${px(m.first.top)} to ${px(m.first.bottom)}) is not inside the menu (${px(m.panel.top)} to ${px(m.panel.bottom)})`);
  // The last item, with the menu scrolled as far as it goes: inside the menu and inside the screen.
  if (m.last.bottom > m.panel.bottom + 0.5 || m.last.top < m.panel.top - 0.5) bad.push(`${at}: the last item (${px(m.last.top)} to ${px(m.last.bottom)}) cannot be scrolled into the menu (${px(m.panel.top)} to ${px(m.panel.bottom)})`);
  if (m.last.bottom > m.screen.height + 0.5) bad.push(`${at}: the last item ends ${px(m.last.bottom)}, below the screen of ${px(m.screen.height)}: nothing reaches it`);
  if (m.scrolls && m.overflowY !== 'auto' && m.overflowY !== 'scroll') bad.push(`${at}: the menu is longer than its box (${m.overflowY}) and does not scroll`);
  // A phone on its side from 375px of height up: the rows are tighter there and the six items fit under the header without scrolling (from 351px).
  if (m.screen.width <= COMPACT_UP_TO && m.screen.height >= 375 && m.screen.height <= 480 && m.scrolls) bad.push(`${at}: the menu scrolls, the six items fit on a screen this high`);
  // A touch target is a thing of the phone and the tablet: on a wide screen the minimal header's menu is a row of links for a pointer.
  if (m.screen.width <= COMPACT_UP_TO) m.heights.forEach((height, i) => { if (height < TARGET - 0.5) bad.push(`${at}: item ${i + 1} is ${px(height)} high, a touch target needs ${TARGET}px`); });
  // The first link starts where the logo does, not at the edge of the screen.
  if (m.first.left < 16) bad.push(`${at}: the first item starts ${px(m.first.left)} from the edge of the screen`);
  if (m.panel.left < -0.5 || m.panel.right > m.screen.width + 0.5) bad.push(`${at}: the menu spans ${px(m.panel.left)} to ${px(m.panel.right)}, outside the screen`);
  if (m.pageWidth > m.screen.width) bad.push(`${at}: the page is ${m.pageWidth - m.screen.width}px wider than the screen with the menu open`);
  return bad;
}

// ── what is asked of colour ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

type Rgb = [number, number, number];
const channel = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgb, b: Rgb) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

/** The pixels of the screen at these points (as the browser has drawn them), and the colours of these elements as the browser resolves them. */
async function read(page: Page, points: Array<[number, number]>, colours: string[]): Promise<{ pixels: Rgb[]; colours: Array<Rgb | null> }> {
  const png = (await page.screenshot({ animations: 'disabled' })).toString('base64');
  return page.evaluate(async ({ b64, points, selectors }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    ctx.drawImage(bitmap, 0, 0);
    const pixels = points.map(([x, y]) => Array.from(ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3)));
    // The canvas understands every notation that a computed colour can come in (rgb(), color-mix(), oklab()).
    const one = document.createElement('canvas');
    one.width = one.height = 1;
    const c1 = one.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    const resolved = selectors.map((selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      c1.clearRect(0, 0, 1, 1);
      c1.fillStyle = getComputedStyle(el).color;
      c1.fillRect(0, 0, 1, 1);
      return Array.from(c1.getImageData(0, 0, 1, 1).data.slice(0, 3));
    });
    return { pixels, colours: resolved };
  }, { b64: png, points, selectors: colours }) as Promise<{ pixels: Rgb[]; colours: Array<Rgb | null> }>;
}

const centre = (b: Box) => (b.y + b.bottom) / 2;
const middle = (a: number, b: number) => (a + b) / 2;

/**
 * The controls of the header have one colour (the pill is drawn from it, and the menu button and the icon with it), and each is readable on the
 * pixels around it: text at 4.5:1, the icon and the menu button (graphics) at 3:1. The pixels are the ones the browser drew, so that a tint,
 * a blur or a gradient of the bar is in them.
 */
async function colourViolations(page: Page, g: HeaderGeometry, label: string, variant: HeaderVariant, state: 'top' | 'bar'): Promise<string[]> {
  const bad: string[] = [];
  const at = `${label} @${g.viewport}px`;
  if (!g.group) return []; // headerViolations says that the pill is missing
  const y = centre(g.header);
  // Between the logo and what comes next there is nothing but the bar.
  const next = (g.nav ?? g.group).x;
  const bar: [number, number] = [middle(g.logo.right, next), y];
  const probes: Array<{ name: string; selector: string; at: [number, number]; needs: number }> = [
    { name: 'the logo', selector: 'header .logo-text-label', at: bar, needs: 4.5 },
    { name: 'the language', selector: '.lang-toggle', at: [g.group.x + 6, y], needs: 4.5 },
    { name: 'the colour mode icon', selector: '.toggle-icon', at: [g.group.right - 6, y], needs: 3 },
  ];
  if (g.nav) probes.push({ name: 'the navigation', selector: 'header .nav ul li a', at: bar, needs: 4.5 });
  if (g.menu) probes.push({ name: 'the menu button', selector: '.mobile-menu-btn', at: [middle(g.menu.right, g.viewport), y], needs: 3 });

  const { pixels, colours } = await read(page, probes.map((p) => p.at), probes.map((p) => p.selector));
  probes.forEach((probe, i) => {
    const text = colours[i];
    if (!text) { bad.push(`${at}: ${probe.name} is not there`); return; }
    const ratio = contrast(text, pixels[i]);
    if (ratio < probe.needs) bad.push(`${at}: ${probe.name} (${text.join(',')}) on the bar (${pixels[i].join(',')}) is ${ratio.toFixed(2)}:1, ${probe.needs}:1 is needed`);
  });

  // One colour for the pill (its language, its icon) and the menu button: they are one control.
  const same = new Set(colours.filter((c, i) => c && ['.lang-toggle', '.toggle-icon', '.mobile-menu-btn'].includes(probes[i].selector)).map((c) => c!.join(',')));
  if (same.size > 1) bad.push(`${at}: the language, the icon and the menu button are not one colour (${[...same].join(' / ')})`);
  // Over the photo the text of the floating and the minimal header is white.
  if (state === 'top' && variant !== 'classic' && colours[0] && colours[0].join(',') !== '255,255,255') bad.push(`${at}: over the hero the logo is ${colours[0].join(',')}, white is what the header's text is`);
  return bad;
}

/** The links of the open menu: on the card of the menu, in the colour of the text of the page, readable. */
async function menuColourViolations(page: Page, label: string): Promise<string[]> {
  const g = await page.evaluate(() => {
    const nav = document.querySelector('header .nav.active')!.getBoundingClientRect();
    return { navLeft: nav.left, navBottom: nav.bottom, width: document.documentElement.clientWidth };
  });
  // The card of the menu in its padding below the last link, where there is no text.
  const { pixels, colours } = await read(page, [[g.navLeft + 6, g.navBottom - 6]], ['header .nav.active ul li a']);
  const link = colours[0];
  if (!link) return [`${label}: the menu has no link`];
  const ratio = contrast(link, pixels[0]);
  return ratio >= 4.5 ? [] : [`${label} @${g.width}px: a link of the menu (${link.join(',')}) on the card (${pixels[0].join(',')}) is ${ratio.toFixed(2)}:1, 4.5:1 is needed`];
}
