import { expect, test, type Page } from '@playwright/test';
import { MODES, THEMES } from './support/themeMatrix';
import { openHeroes, PICTURE, VARIANTS, type Variant } from './support/heroPage';
import { COMPACT_UP_TO, headerViolations, measureHeader } from './support/headerGeometry';

/**
 * Epic #24, issue #35: the top of a phone. Language and colour mode are one pill (not two controls of their own weight), the colour mode
 * is a button with an icon (not a purple switch), the header is as high as its controls need, the hero starts right under it, and the
 * inline navigation is only drawn where it fits. These are the real boxes of the real header, at the sizes of real phones and
 * tablets, in both directions. Touch targets, the visible focus ring and the keyboard order of the same controls are held by
 * touch-targets.spec.ts and keyboard-a11y.spec.ts (the mobile project), which run on this header as well.
 *
 * Before (measured with the same probe on the unchanged header): the header was 82px high at every width; the pill and the switch took
 * 146px; the headline of the default hero started 167px (390x844) to 260px (430x932) below the header; between 769 and 921px
 * (a tablet in portrait: 800, 820) and on a phone held sideways (844px) the inline navigation did not fit and the controls ran
 * 78 to 153px off the screen; at 667x375 and 844x390 the headline started under the header.
 */
test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

const PHONES: Array<[number, number]> = [[320, 568], [360, 740], [375, 667], [390, 844], [412, 915], [430, 932]];
const SIDEWAYS: Array<[number, number]> = [[667, 375], [844, 390], [932, 430]];
const TABLETS: Array<[number, number]> = [[768, 1024], [820, 1180], [992, 800]];
// The widths the brief names, for the theme matrix, and two above the breakpoint (the first one that has the inline navigation, and a laptop).
const MANDATORY = [320, 375, 390, 430, COMPACT_UP_TO + 1, 1280];

async function resize(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => void document.body.offsetHeight); // the layout of the new size, before it is measured
}

async function heading(page: Page) {
  const box = await page.locator('section#hero h1').first().boundingBox();
  if (!box) throw new Error('the hero has no heading');
  return box;
}

async function hero(page: Page, baseURL: string, variant: Variant, options?: Parameters<typeof openHeroes>[3]) {
  await openHeroes(page, baseURL, [{ variant, id: 'hero', picture: variant === 'default' ? undefined : PICTURE }], options);
  // The page of one hero is as high as the screen and no more at some sizes: room to scroll, so that the header can become the bar.
  await page.evaluate(() => {
    const room = document.createElement('div');
    room.style.height = '2000px';
    document.body.appendChild(room);
  });
}

test.describe('header utility group (#35)', () => {
  for (const variant of VARIANTS) {
    test(`${variant} hero: the header is right at every size, and the heading starts under it`, async ({ page, baseURL }) => {
      await hero(page, baseURL!, variant);
      const violations: string[] = [];
      for (const [width, height] of [...PHONES, ...SIDEWAYS, ...TABLETS, [993, 700], [1280, 800]]) {
        await resize(page, width, height);
        const g = await measureHeader(page);
        violations.push(...headerViolations(g, variant));
        const title = await heading(page);
        if (title.y < g.header.bottom - 0.5) violations.push(`${variant} @${width}x${height}: the heading starts ${Math.round(title.y)}px, under the header that ends ${Math.round(g.header.bottom)}px`);
        // The default hero put the heading a third of the screen below the header on a phone: it starts right under it now.
        if (variant === 'default' && width <= 576 && height >= 568) {
          const gap = title.y - g.header.bottom;
          if (gap > 48 || gap < 16) violations.push(`${variant} @${width}x${height}: the heading starts ${Math.round(gap)}px under the header, between 16 and 48px is what it has`);
        }
      }
      expect(violations).toEqual([]);
    });
  }

  for (const theme of THEMES) {
    for (const mode of MODES) {
      test(`${theme}, ${mode}: one pill, one colour, readable, at the widths of the brief, over the photo and on the bar`, async ({ page, baseURL }) => {
        await hero(page, baseURL!, 'default', { theme, mode });
        const violations: string[] = [];
        const states = [{ name: 'over the hero', scrolled: false }, { name: 'scrolled', scrolled: true }];
        for (const width of MANDATORY) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await expect(page.locator('header.header')).not.toHaveClass(/sticky/);
          for (const { name, scrolled } of states) {
            await resize(page, width, 800);
            if (scrolled) {
              await page.evaluate(() => window.scrollTo(0, 400));
              await expect(page.locator('header.header'), 'scrolled past 100px, the header is the bar').toHaveClass(/sticky/);
            }
            violations.push(...headerViolations(await measureHeader(page), `${theme}/${mode}, ${name}`));

            // One colour for the group, the menu button and the icon: the pill is drawn from it, so it cannot disagree with the rest.
            const colours = await page.evaluate(() => {
              const colour = (selector: string) => getComputedStyle(document.querySelector(selector)!).color;
              return {
                group: colour('.header-utility'), lang: colour('.lang-toggle'), theme: colour('.dark-mode-toggle'), icon: colour('.toggle-icon'), menu: colour('.mobile-menu-btn'),
              };
            });
            const distinct = new Set(Object.values(colours));
            if (distinct.size !== 1) violations.push(`${theme}/${mode}, ${name} @${width}px: the group, its two controls, the icon and the menu button are not one colour: ${JSON.stringify(colours)}`);
            const classic = await page.locator('header.header').getAttribute('data-header-variant') === 'classic'; // a bar from the start: the text colour of the theme
            if (!scrolled && !classic && colours.group !== 'rgb(255, 255, 255)') violations.push(`${theme}/${mode} @${width}px: over the photo the pill is ${colours.group}, white is what the header's text is`);
          }
        }
        expect(violations).toEqual([]);
      });
    }
  }

  for (const width of [390, 1280]) {
    test(`over the brightest photo there is, the icon and the language stay readable on the pill, at ${width}px`, async ({ page, baseURL }) => {
      // The hero paints rgba(0,0,0,.6) over its photo, so the brightest backdrop of the white header text is #666, and the pill adds its tint to
      // that. The photo is not reached here (stablePage): the hero's gradient lies on the light page, which is that brightest backdrop.
      await hero(page, baseURL!, 'default');
      await resize(page, width, width < 700 ? 844 : 800);
      const box = await page.locator('.header-utility').boundingBox();
      if (!box) throw new Error('no pill');
      // A pixel of the pill at its right end, away from the icon and the hairline.
      const probe = { x: Math.floor(box.x + box.width - 6), y: Math.floor(box.y + box.height / 2), width: 1, height: 1 };
      const png = (await page.screenshot({ clip: probe, animations: 'disabled' })).toString('base64');
      const pill = await page.evaluate(async (b64) => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
        ctx.drawImage(bitmap, 0, 0);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
      }, png);
      const channel = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
      const lum = ([r, g, b]: number[]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      const ratio = (lum([255, 255, 255]) + 0.05) / (lum(pill) + 0.05);
      expect(ratio, `white on the pill (${pill.join(',')}) is ${ratio.toFixed(2)}:1, normal text needs 4.5:1`).toBeGreaterThanOrEqual(4.5);
    });
  }

  for (const width of [390, 1280]) {
    test(`the colour mode button shows the mode that is set, and a tap moves on to the next of the three, at ${width}px`, async ({ page, baseURL }) => {
      await hero(page, baseURL!, 'default', { theme: 'classic', mode: 'light' });
      await resize(page, width, width < 700 ? 844 : 800);
      const button = page.locator('.dark-mode-toggle');
      const icon = page.locator('.toggle-icon');
      const names: string[] = [];
      const icons: string[] = [];
      for (let tap = 0; tap < 3; tap++) {
        names.push((await button.getAttribute('aria-label')) ?? '');
        icons.push(await icon.innerHTML());
        // The name is the aria-label alone: a title that repeats it makes NVDA say the new name twice each time it changes.
        expect(await button.getAttribute('title')).toBeNull();
        await button.click();
      }
      expect(new Set(icons).size, 'a drawing of its own for each of the three modes').toBe(3);
      expect(new Set(names).size, 'a name of its own for each of the three modes').toBe(3);
      expect(names.every((name) => name.length > 0), 'every mode has a name').toBe(true);
      expect(await icon.innerHTML(), 'three taps are the way round: back to the first').toBe(icons[0]);
      expect(await button.getAttribute('aria-label')).toBe(names[0]);
    });
  }

  test('the pill is the same on both sides of the breakpoint: only the navigation changes, and there is no switch with a track at any width', async ({ page, baseURL }) => {
    await hero(page, baseURL!, 'default');
    for (const [width, compact] of [[320, true], [COMPACT_UP_TO, true], [COMPACT_UP_TO + 1, false], [1280, false], [1920, false]] as const) {
      await resize(page, width, 800);
      const shown = await page.evaluate(() => ({
        switchParts: document.querySelectorAll('.toggle-track, .toggle-thumb').length,
        icon: getComputedStyle(document.querySelector('.toggle-icon')!).display,
        group: getComputedStyle(document.querySelector('.header-utility')!).display,
        menu: getComputedStyle(document.querySelector('.mobile-menu-btn')!).display,
        pillOutline: getComputedStyle(document.querySelector('.header-utility')!, '::before').borderTopWidth,
        langBorder: getComputedStyle(document.querySelector('.lang-toggle')!).borderTopWidth,
      }));
      expect(shown, `@${width}px`).toEqual({ switchParts: 0, icon: 'block', group: 'flex', menu: compact ? 'flex' : 'none', pillOutline: '1px', langBorder: '0px' });
    }
  });
});
