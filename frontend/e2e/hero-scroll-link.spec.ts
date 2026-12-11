/**
 * The arrow that scrolls on from the hero (A2) is a link like any other: a real `<a href="#section">` that the browser follows, with no
 * handler of its own. It matters to a screen reader: a handler that cancels the click and scrolls by script moves what is on the screen and
 * leaves the reading position at the arrow (NVDA, the check of PR #88); the browser's own navigation to a fragment moves both: the address
 * names the section, the section is the `:target`, and the keyboard goes on from it.
 *
 * What is pinned here, in a real browser, on a page that holds a hero and the sections below it:
 *  - the arrow is a link whose `href` names the section right below the hero (not an id that the page may not have: the old arrow was
 *    bound to `#about`, and did nothing on a page without one);
 *  - nothing cancels its click, and Enter on it follows it: the address is the fragment, the section is the `:target`, the section is
 *    scrolled up below the header, and no script put the focus anywhere (no tabindex was given to the section for that);
 *  - the scroll is the stylesheet's own: smooth, and none for a visitor who asked for reduced motion;
 *  - on the site itself (the About section follows the hero) the arrow does the same.
 * The accessible names, German and English, are hero-variants.spec.ts's; the markup of each layout is Hero.variants.test.tsx's, and the
 * way the page decides which section follows is PageRenderer.test.tsx's.
 */
import { test, expect, type Page } from '@playwright/test';
import { makeDeterministic, openSettled } from './support/stablePage';
import { PICTURE, VARIANTS, openHeroes, type Variant } from './support/heroPage';

test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

/** The layouts that fill the screen have the arrow; the other two are as high as their content. */
const WITH_ARROW: Variant[] = ['default', 'editorial'];
const NEXT = 'naechster-abschnitt';
// The last section is long, so that the next one can be scrolled up to the top of the screen: the end of a page cannot.
const FOLLOWING = [{ id: NEXT }, { id: 'weiter-unten', sentences: 240 }];

const hero = (page: Page) => page.locator('section#hero');
const arrow = (page: Page) => hero(page).locator('a.scroll-down');

async function open(page: Page, baseURL: string | undefined, variant: Variant): Promise<void> {
  await openHeroes(page, baseURL!, [{ variant, id: 'hero', picture: PICTURE }], { following: FOLLOWING });
  // The page was photographed against a paused clock (support/stablePage.ts). The browser scrolls on its own, but a page whose clock is
  // stopped is not the page a visitor has.
  await page.clock.resume();
}

const topOf = (page: Page, id: string) => page.evaluate((target) => Math.round(document.getElementById(target)!.getBoundingClientRect().top), id);
const addressOf = (page: Page) => page.evaluate(() => ({ hash: location.hash, target: document.querySelector(':target')?.id ?? null }));

/** The section is where the link takes it: up below the header (the stylesheet's `scroll-margin-top`), not under it and not still below. */
async function expectScrolledTo(page: Page, id: string): Promise<void> {
  const header = await page.locator('header.header').boundingBox();
  await expect.poll(() => topOf(page, id), { message: `section#${id} is scrolled up to the top of the screen`, timeout: 10_000 }).toBeLessThanOrEqual(100);
  expect(await topOf(page, id), `section#${id} is under the header`).toBeGreaterThanOrEqual(Math.floor(header!.y + header!.height) - 1);
}

for (const variant of VARIANTS) {
  if (!WITH_ARROW.includes(variant)) {
    test(`${variant}: has no arrow, so no link that scrolls on: it is as high as its content`, async ({ page, baseURL }) => {
      await open(page, baseURL, variant);
      await expect(arrow(page)).toHaveCount(0);
    });
    continue;
  }

  test.describe(`${variant}: the arrow`, () => {
    test('is a link to the section right below the hero, an element that is on the page', async ({ page, baseURL }) => {
      await open(page, baseURL, variant);
      await expect(arrow(page)).toHaveCount(1);
      await expect(arrow(page)).toHaveAttribute('href', `#${NEXT}`);
      const firstSectionBelow = await hero(page).evaluate(
        (element) => Array.from(document.querySelectorAll('section')).find((section) => element.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING)?.id,
      );
      expect(firstSectionBelow).toBe(NEXT);
    });

    test('is not cancelled by anything: the click is left to the browser, which follows the link', async ({ page, baseURL }) => {
      await open(page, baseURL, variant);
      const cancelled = await arrow(page).evaluate((link) => !link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
      expect(cancelled, 'a handler called preventDefault(): the page is moved by script, and neither the address nor the reading position of a screen reader follows').toBe(false);
    });

    test('is followed by Enter: the address, the :target and the position are the section\'s, and no script moved the focus', async ({ page, baseURL }) => {
      await open(page, baseURL, variant);
      expect(await addressOf(page)).toEqual({ hash: '', target: null });

      await arrow(page).focus();
      await page.keyboard.press('Enter');

      await expectScrolledTo(page, NEXT);
      expect(await addressOf(page)).toEqual({ hash: `#${NEXT}`, target: NEXT });
      // A script that moves the focus on makes the section focusable first; the browser's own navigation needs no such thing.
      await expect(page.locator(`section#${NEXT}`)).not.toHaveAttribute('tabindex');
      // The browser's own navigation took the focus off the arrow, to the document (a section is not a focus target). A handler that cancels
      // the click leaves it on the arrow; NVDA's reading position stayed there with it (the check of PR #88), and followed it here.
      expect(await page.evaluate(() => document.activeElement?.classList.contains('scroll-down'))).toBe(false);
    });
  });
}

// The scroll is the stylesheet's (base.css): smooth, and none for a visitor who asked for reduced motion. The script that used to scroll
// the page had its own check of that preference; the link has none, and needs none.
test.describe('the scroll', () => {
  test.describe('of a visitor who has not asked for reduced motion', () => {
    test('is smooth', async ({ page, baseURL }) => {
      await open(page, baseURL, 'default');
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('smooth');
    });
  });

  test.describe('of a visitor who asked for reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    for (const variant of WITH_ARROW) {
      test(`${variant}: is not animated: the section is there as soon as the link has been followed`, async ({ page, baseURL }) => {
        await open(page, baseURL, variant);
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
        // In the same breath as the activation: an animation would still be on its way.
        const top = await page.evaluate((id) => {
          (document.querySelector('section#hero a.scroll-down') as HTMLElement).click();
          return Math.round(document.getElementById(id)!.getBoundingClientRect().top);
        }, NEXT);
        expect(top).toBeLessThanOrEqual(100);
        expect(await addressOf(page)).toEqual({ hash: `#${NEXT}`, target: NEXT });
      });
    }
  });
});

// ── The site itself ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe('the site', () => {
  test('the arrow of its hero is the same link: it names the About section, which follows the hero, and Enter follows it', async ({ page, baseURL }) => {
    await makeDeterministic(page, baseURL!);
    await openSettled(page, '/', ['hero', 'about', 'contact']);
    await page.clock.resume();

    await expect(arrow(page)).toHaveCount(1);
    await expect(arrow(page)).toHaveAttribute('href', '#about');
    expect(await addressOf(page)).toEqual({ hash: '', target: null });

    await arrow(page).focus();
    await page.keyboard.press('Enter');

    await expectScrolledTo(page, 'about');
    expect(await addressOf(page)).toEqual({ hash: '#about', target: 'about' });
    await expect(page.locator('section#about')).not.toHaveAttribute('tabindex');
    expect(await page.evaluate(() => document.activeElement?.classList.contains('scroll-down'))).toBe(false);
  });
});
