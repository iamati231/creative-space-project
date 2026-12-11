import { expect, test, type Frame } from '@playwright/test';
import { makeDeterministic, openSettled } from './support/stablePage';
import { openHeroes, PICTURE, standInForIcons, WITH_PICTURE, type HeroSpec } from './support/heroPage';
import { arrangementOf, expectCtas, measureCtas, ROOM_FOR_COLUMN, ROOM_FOR_ROW } from './support/ctaGeometry';

/**
 * The two buttons of a hero (#35), in every variant: one size, one arrangement, the same space between them, the content in the
 * middle, and nothing cut off, wherever the hero is drawn and in whatever language its labels are. The numbers are read from the page
 * as the browser draws it (bounding boxes), not from the CSS.
 */
const WIDTHS = [320, 375, 390, 768, 1024, 1280, 1440, 1920];
const HEIGHT = 900;

// What a visitor reads in the three languages: the seeded texts of the site for German and English, an everyday Turkish pair, and a
// longer label in each (a sentence, a compound word) to see what the buttons do with text that is not what the design had in mind.
const LANGUAGES = {
  de: {
    usual: { primary: 'Kontakt aufnehmen', secondary: 'Portfolio entdecken' },
    long: { primary: 'Unverbindliches Erstgespräch vereinbaren', secondary: 'Referenzprojektübersicht' },
  },
  en: {
    usual: { primary: 'Get in Touch', secondary: 'Explore Portfolio' },
    long: { primary: 'Book a free, no-obligation introductory call', secondary: 'Browse all of our reference projects' },
  },
  tr: {
    usual: { primary: 'İletişime Geçin', secondary: 'Portföyü Keşfedin' },
    long: { primary: 'Ücretsiz ve bağlayıcı olmayan ön görüşme için randevu alın', secondary: 'Tüm referans projelerimizi inceleyin' },
  },
} as const;

/** One hero of each kind on a page: the default, and each of the others with a picture and without one (the text then has the whole width). */
function heroesWith(texts: { primary: string; secondary: string }): Array<HeroSpec & { name: string }> {
  return [
    { variant: 'default', id: 'h-default', texts, name: 'default' },
    ...WITH_PICTURE.flatMap((variant) => [
      { variant, id: `h-${variant}`, picture: PICTURE, texts, name: `${variant} with a picture` },
      { variant, id: `h-${variant}-plain`, texts, name: `${variant} without a picture` },
    ]),
  ];
}

test.describe('hero buttons: one size, one arrangement', () => {
  for (const [language, sets] of Object.entries(LANGUAGES)) {
    for (const [kind, texts] of Object.entries(sets)) {
      test(`${language}, ${kind} labels: in every variant and at every width`, async ({ page, baseURL }) => {
        const heroes = heroesWith(texts);
        await page.setViewportSize({ width: 1280, height: HEIGHT });
        await openHeroes(page, baseURL!, heroes);

        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: HEIGHT });
          await page.evaluate(() => document.body.offsetHeight); // lay out at this width before measuring
          for (const hero of heroes) expectCtas(await measureCtas(page, `section#${hero.id}`), `${language} ${kind}: ${hero.name}`);
        }
      });
    }
  }

  test('the arrangement follows the room the container has, not the width of the screen', async ({ page, baseURL }) => {
    const heroes = heroesWith(LANGUAGES.de.usual);
    await page.setViewportSize({ width: 1440, height: HEIGHT });
    await openHeroes(page, baseURL!, heroes);

    // The same wide screen, and the column of text made narrower and wider by hand: the buttons answer to the column.
    for (const hero of heroes) {
      for (const room of [260, 340, 460, 600]) {
        await page.evaluate(
          ([id, px]) => {
            const column = document.querySelector(`section#${id} a.btn-primary`)!.parentElement!.parentElement as HTMLElement;
            column.style.boxSizing = 'border-box';
            column.style.width = `${px}px`;
            column.style.maxWidth = `${px}px`;
            column.style.flex = `0 0 ${px}px`;
          },
          [hero.id, room] as const,
        );
        const measured = await measureCtas(page, `section#${hero.id}`);
        expectCtas(measured, `${hero.name} in a column of ${room}px`);
        if (room <= ROOM_FOR_COLUMN - 40) expect.soft(arrangementOf(measured), `${hero.name} in a column of ${room}px on a wide screen: stacked`).toBe('column');
        if (room >= ROOM_FOR_ROW + 40) expect.soft(arrangementOf(measured), `${hero.name} in a column of ${room}px on a wide screen: side by side`).toBe('row');
      }
    }
  });
});

test.describe('the buttons of the hero of the site', () => {
  // The home page as it is: its content is the seeded one (German; the translations of the English site do not reach the labels of
  // the buttons, so the other languages are the labels of the pages above).
  test('the home page: at every width', async ({ page, baseURL }) => {
    await makeDeterministic(page, baseURL!);
    await standInForIcons(page);
    await page.setViewportSize({ width: 1280, height: HEIGHT });
    await openSettled(page, '/');
    await expect(page.locator('section#hero a.btn-primary')).toHaveText('Kontakt aufnehmen');

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: HEIGHT });
      await page.evaluate(() => document.body.offsetHeight);
      expectCtas(await measureCtas(page, 'section#hero'), 'the home page');
    }
  });
});

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;

test.describe('the buttons of the hero in the live preview of the admin', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  for (const device of ['desktop', 'tablet', 'mobile'] as const) {
    test(`on the ${device} preview`, async ({ page }) => {
      await standInForIcons(page.context());
      await page.goto('/admin/login');
      await page.getByTestId('admin-username-input').fill(ADMIN_USERNAME!);
      await page.getByTestId('admin-password-input').fill(ADMIN_PASSWORD!);
      await page.getByTestId('admin-login-submit').click();
      await page.waitForURL('**/admin/dashboard');
      await page.goto('/admin/live-preview');

      await page.getByTestId(`lp-device-${device}`).click();
      const iframe = page.locator('[data-testid="live-preview-iframe"]');
      const expected = { desktop: 0, tablet: 768, mobile: 390 }[device];
      // The frame's width moves with a transition: measure once it has stopped.
      if (expected) {
        await expect.poll(async () => iframe.evaluate((el) => Math.round(el.getBoundingClientRect().width)), { timeout: 10_000 }).toBe(expected);
      }
      const frame = (await (await iframe.elementHandle())!.contentFrame()) as Frame;
      await frame.waitForSelector('section#hero a.btn-secondary', { timeout: 30_000 });
      await frame.evaluate(() => document.fonts.ready);

      const measured = await measureCtas(frame, 'section#hero');
      if (expected) expect(measured.viewport, 'the frame is as wide as the device').toBe(expected);
      expectCtas(measured, `the live preview, ${device}`);
    });
  }
});
