import { expect, test, type Locator, type Page } from '@playwright/test';
import { COMPACT_UP_TO } from './support/headerGeometry';
import { HEADER_VARIANTS, openHeader, resize, scrollTo } from './support/headerPage';

/**
 * Epic #24, the pill at every width: the language and the colour scheme are one pill on a phone, on a tablet and on a desktop, and they
 * stay two controls (two stops of the Tab key, two names, two things that happen). This spec holds what a visitor who does not see the pill
 * is told, and what a keyboard does with it: the names (in the language of the page, and no title that repeats them), the flag that is decoration, the
 * code of the language that is in the name, the Tab key and the keys that press a button, one pill and no second drawing of the controls,
 * and a focus ring that is drawn in full. The sizes, the colours and the position of the boxes are held by header-matrix.spec.ts and
 * header-utility.spec.ts (the same pill, measured at every width, in the five themes and both modes); the focus ring over the photo, in
 * pixels, by keyboard-a11y.spec.ts.
 *
 * Before (the header at the commit of dev that this branch starts from, measured with these tests): above 992px the language was a pill of its
 * own and the colour mode a switch with a track and a thumb, not a pill; the language button was named by its flag ("English EN"), the colour
 * mode button by its tooltip only (German, on every page); the flag was an image with the alternative text "English".
 *
 * No title on the buttons: a title that says what the aria-label says makes NVDA say the new name twice each time it changes (observed, NVDA 2026.3
 * in Chrome 158: "Farbschema: Hell, wechselt zu Dunkel" two times on every press); without it the name is said once.
 */
test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

// Phone, tablet in portrait, the breakpoint and the pixel after it (the first width with the inline navigation), a laptop, a large screen.
const WIDTHS: Array<[number, number]> = [[390, 844], [768, 1024], [COMPACT_UP_TO, 800], [COMPACT_UP_TO + 1, 800], [1280, 800], [1920, 1080]];
const SOME: Array<[number, number]> = [[390, 844], [COMPACT_UP_TO + 1, 800], [1280, 800]];

// What a screen reader says. Written out here and not read from the labels of the app: a wrong label is a failure of this spec.
const NAMES = {
  de: {
    language: 'Zu Englisch wechseln (EN)',
    code: 'EN',
    mode: {
      light: 'Farbschema: Hell, wechselt zu Dunkel',
      dark: 'Farbschema: Dunkel, wechselt zu Automatisch',
      auto: 'Farbschema: Automatisch (Systemeinstellung), wechselt zu Hell',
    },
  },
  en: {
    language: 'Switch to German (DE)',
    code: 'DE',
    mode: {
      light: 'Color scheme: light, switches to dark',
      dark: 'Color scheme: dark, switches to automatic',
      auto: 'Color scheme: automatic (system setting), switches to light',
    },
  },
} as const;
const WAY_ROUND = ['light', 'dark', 'auto'] as const; // what one press of the colour scheme button moves on to: light, dark, auto, light

const language = (page: Page) => page.getByTestId('language-toggle');
const scheme = (page: Page) => page.locator('.header-utility .dark-mode-toggle');
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('theme'));
const drawn = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));

test.describe('the pill of the header: language and colour scheme (names, flag, keyboard)', () => {
  for (const [width, height] of [[390, 844], [1280, 800]] as const) {
    test(`both controls have a name of their own, in the language of the page, and no title that would say it twice, at ${width}px`, async ({ page, baseURL }) => {
      await openHeader(page, baseURL!, { variant: 'floating' });
      await resize(page, width, height);
      const taken = new Set<string>();

      for (const lang of ['de', 'en'] as const) {
        if (lang === 'en') {
          await language(page).click();
          await expect(language(page), 'the page is English now: the button offers German').toContainText(NAMES.en.code);
        }
        await expect(language(page)).toHaveAccessibleName(NAMES[lang].language);
        await expect(language(page)).not.toHaveAttribute('title');
        taken.add(NAMES[lang].language);

        // The three states of the colour scheme, one press after the other, and round to where it began.
        for (let press = 0; press < 3; press++) {
          const mode = WAY_ROUND[press];
          await expect(scheme(page), `${lang}, ${mode}`).toHaveAccessibleName(NAMES[lang].mode[mode]);
          await expect(scheme(page)).not.toHaveAttribute('title');
          taken.add(NAMES[lang].mode[mode]);
          await scheme(page).click();
        }
        await expect(scheme(page), 'three presses are the way round').toHaveAccessibleName(NAMES[lang].mode.light);
      }
      expect(taken.size, 'eight names, none twice: the language and the three states of the colour scheme, in two languages').toBe(8);

      // And they are what the accessibility tree has: two buttons with these names, once each, nothing else called the same.
      const names = [NAMES.en.language, NAMES.en.mode.light];
      for (const name of names) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(1);
    });
  }

  for (const [width, height] of [[390, 844], [1280, 800]] as const) {
    test(`the flag is decoration: hidden from screen readers, with the alternative text that every image of the site has, in both languages, at ${width}px`, async ({ page, baseURL }) => {
      await openHeader(page, baseURL!, { variant: 'floating' });
      await resize(page, width, height);
      for (const lang of ['de', 'en'] as const) {
        if (lang === 'en') {
          await language(page).click();
          await expect(language(page)).toContainText(NAMES.en.code);
        }
        const flag = page.locator('.header-utility .lang-flag');
        await expect(flag).toHaveCount(1);
        await expect(flag, `${lang}: the flag is not content`).toHaveAttribute('aria-hidden', 'true');
        await expect(flag, `${lang}: and keeps the alternative text of the image (the image test of the site wants one on every image)`).toHaveAttribute('alt', lang === 'de' ? 'English' : 'Deutsch');
        // Seen from the accessibility tree: the pill has no picture in it, and the language button is its name and nothing else.
        await expect(page.locator('.header-utility').getByRole('img')).toHaveCount(0);
        await expect(language(page)).toHaveAccessibleName(NAMES[lang].language);
      }
    });
  }

  test('the code that is drawn on the language button is in its name (label in name, WCAG 2.5.3), and the colour scheme button draws no text', async ({ page, baseURL }) => {
    await openHeader(page, baseURL!, { variant: 'floating' });
    for (const [width, height] of SOME) {
      await resize(page, width, height);
      for (const lang of ['de', 'en'] as const) {
        if (lang === 'en') {
          await language(page).click();
          await expect(language(page), `@${width}px: the page is English, the button offers German`).toContainText(NAMES.en.code);
        }
        const drawnText = (await language(page).innerText()).trim();
        expect(drawnText, `@${width}px ${lang}: the two letters of the language the button switches to`).toBe(NAMES[lang].code);
        await expect(language(page), `@${width}px ${lang}: the name has the letters that are drawn`).toHaveAccessibleName(new RegExp(`\\b${drawnText}\\b`));
        expect((await scheme(page).innerText()).trim(), 'an icon, no text: its name is all that tells what it is').toBe('');
        if (lang === 'en') await language(page).click(); // back to German for the next width
        await expect(language(page)).toContainText(NAMES.de.code);
      }
    }
  });

  for (const variant of HEADER_VARIANTS) {
    test(`${variant} header: the two controls are two stops of the Tab key, and each key does the work of its own button`, async ({ page, baseURL }) => {
      await openHeader(page, baseURL!, { variant });
      for (const [width, height] of SOME) {
        await resize(page, width, height);
        await scrollTo(page, 'bar');

        // Tab from the logo reaches the language button, then the colour scheme button, one stop each; Shift+Tab goes back the same way.
        await page.locator('header .logo').focus();
        await reach(page, language(page), `${variant} @${width}px: language`);
        await page.keyboard.press('Tab');
        await expect(scheme(page), `${variant} @${width}px: the next stop after the language is the colour scheme`).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(language(page), `${variant} @${width}px: and back`).toBeFocused();

        // Enter and Space on the language switch the language, and nothing else moves.
        const before = { theme: await stored(page), drawn: await drawn(page) };
        await page.keyboard.press('Enter');
        await expect(language(page), `${variant} @${width}px: Enter on the language`).toContainText(NAMES.en.code);
        await page.keyboard.press('Space');
        await expect(language(page), `${variant} @${width}px: Space on the language`).toContainText(NAMES.de.code);
        expect({ theme: await stored(page), drawn: await drawn(page) }, 'the language buttons do not touch the colour scheme').toEqual(before);

        // Enter and Space on the colour scheme move it on, light to dark to auto to light, and the language stays.
        await page.keyboard.press('Tab');
        await expect(scheme(page)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect.poll(() => stored(page), { message: `${variant} @${width}px: Enter on the colour scheme: light to dark` }).toBe('dark');
        expect(await drawn(page)).toBe('dark');
        await page.keyboard.press('Space');
        await expect.poll(() => stored(page), { message: `${variant} @${width}px: Space on the colour scheme: dark to auto` }).toBe('auto');
        await page.keyboard.press('Enter');
        await expect.poll(() => stored(page), { message: `${variant} @${width}px: and round to light` }).toBe('light');
        expect(await drawn(page)).toBe('light');
        await expect(language(page), 'the colour scheme button does not touch the language').toContainText(NAMES.de.code);
      }
    });
  }

  for (const variant of HEADER_VARIANTS) {
    test(`${variant} header: one pill at every width, with the two buttons in it and no second drawing of either`, async ({ page, baseURL }) => {
      await openHeader(page, baseURL!, { variant });
      const wrong: string[] = [];
      for (const [width, height] of WIDTHS) {
        await resize(page, width, height);
        const found = await page.evaluate(() => {
          const count = (selector: string) => document.querySelectorAll(selector).length;
          const pill = document.querySelector('.header-utility')!;
          return {
            pills: count('.header-utility'),
            buttons: pill.querySelectorAll('button').length,
            languages: count('header .lang-toggle'),
            schemes: count('header .dark-mode-toggle'),
            testids: count('[data-testid="language-toggle"]'),
            // What the switch of the wide header was made of, and what it was drawn with.
            switchParts: count('.toggle-track, .toggle-thumb, .dark-mode-toggle i, .dark-mode-toggle .fas'),
            icons: pill.querySelectorAll('.dark-mode-toggle svg.toggle-icon').length,
            shown: ['.lang-toggle', '.dark-mode-toggle'].map((s) => getComputedStyle(document.querySelector(s)!).display !== 'none'),
          };
        });
        const expected = { pills: 1, buttons: 2, languages: 1, schemes: 1, testids: 1, switchParts: 0, icons: 1, shown: [true, true] };
        if (JSON.stringify(found) !== JSON.stringify(expected)) wrong.push(`${variant} @${width}px: ${JSON.stringify(found)}, expected ${JSON.stringify(expected)}`);
      }
      expect(wrong).toEqual([]);
    });
  }

  for (const variant of HEADER_VARIANTS) {
    test(`${variant} header: the focus ring of each control is drawn in full, and nothing of the header cuts it off, at every width`, async ({ page, baseURL }) => {
      await openHeader(page, baseURL!, { variant });
      const wrong: string[] = [];
      for (const [width, height] of WIDTHS) {
        await resize(page, width, height);
        for (const state of ['top', 'bar'] as const) {
          await scrollTo(page, state);
          await page.keyboard.press('Tab'); // keyboard modality: from here on a focus() call matches :focus-visible
          for (const [name, control] of [['language', language(page)], ['colour scheme', scheme(page)]] as const) {
            await control.focus();
            const ring = await control.evaluate((el) => {
              const style = getComputedStyle(el);
              const grow = (parseFloat(style.outlineWidth) || 0) + (parseFloat(style.outlineOffset) || 0);
              const box = el.getBoundingClientRect();
              const ringBox = { left: box.left - grow, top: box.top - grow, right: box.right + grow, bottom: box.bottom + grow };
              // Every ancestor up to the header that clips what is outside its box, and whether the ring is inside it.
              const clips: string[] = [];
              for (let node = el.parentElement; node; node = node.parentElement) {
                const s = getComputedStyle(node);
                const clipping = [s.overflowX, s.overflowY].some((v) => v !== 'visible') || s.clipPath !== 'none' || s.contain.includes('paint');
                const r = node.getBoundingClientRect();
                if (clipping && (ringBox.left < r.left || ringBox.right > r.right || ringBox.top < r.top || ringBox.bottom > r.bottom)) {
                  clips.push(`${node.tagName.toLowerCase()}.${node.className}`);
                }
                if (node.tagName === 'HEADER') break;
              }
              const header = el.closest('header')!.getBoundingClientRect();
              return { style: style.outlineStyle, width: parseFloat(style.outlineWidth), ringBox, clips, header: { top: header.top, bottom: header.bottom }, screen: document.documentElement.clientWidth };
            });
            const at = `${variant} ${state} @${width}px, ${name}`;
            if (ring.style === 'none' || !(ring.width >= 2)) wrong.push(`${at}: the focus ring is ${ring.style} ${ring.width}px`);
            if (ring.ringBox.left < 0 || ring.ringBox.right > ring.screen) wrong.push(`${at}: the ring spans ${Math.round(ring.ringBox.left)}..${Math.round(ring.ringBox.right)}px, outside the screen of ${ring.screen}px`);
            if (ring.ringBox.top < ring.header.top - 0.5 || ring.ringBox.bottom > ring.header.bottom + 0.5) wrong.push(`${at}: the ring (${Math.round(ring.ringBox.top)}..${Math.round(ring.ringBox.bottom)}px) leaves the header (${Math.round(ring.header.top)}..${Math.round(ring.header.bottom)}px)`);
            if (ring.clips.length) wrong.push(`${at}: cut off by ${ring.clips.join(', ')}`);
          }
        }
      }
      expect(wrong).toEqual([]);
    });
  }
});

/** Presses Tab until `target` has the focus, and fails when it is not reached within a header's worth of stops (the logo, six links, the pill, the menu). */
async function reach(page: Page, target: Locator, what: string): Promise<void> {
  for (let stops = 0; stops < 12; stops++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target, `${what}: reached with the Tab key`).toBeFocused();
}
