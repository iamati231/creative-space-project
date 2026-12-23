import { expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * Makes the home page render the same pixels every time it is drawn, for the visual comparisons. What moves or varies by itself:
 *
 *  - the network: fonts and icon stylesheets come from CDNs, photos from another host. Nothing leaves the stack here: a request to
 *    another origin is refused (the browser then draws with its own fonts, as the other visual specs already do for Google Fonts),
 *    except an image, which is answered with a grey picture of the shape a photo has;
 *  - time: the portfolio slider advances on a timer. The page loads against a running (fake) clock that starts at a fixed date, then
 *    the clock is paused and the slider is put on its first slide, so nothing moves while the page is photographed;
 *  - animations: AOS reveals elements as the visitor scrolls. Here every element is revealed, without a transition;
 *  - images: lazy images are loaded and decoded, the network is idle before the page is photographed.
 *
 * One more thing the caller must do: use one device pixel per CSS pixel (`test.use({ deviceScaleFactor: 1 })`). A phone's full page at its
 * device scale is taller than Chromium rasterises in one piece, and then two photographs of the same page differ in the anti-aliasing of
 * their text (measured: up to 1.2 % of the pixels, in half of ten rounds; none at one device pixel per CSS pixel).
 */

// The fake clock starts here and runs at the speed of the real one until the load is over; it is paused a fixed time ahead of the
// start. (Pausing at "now + 1 ms", read from the page, is a race: the clock ticks in steps and may have passed it: "Cannot fast-forward
// to the past".) A load takes seconds, so two minutes ahead is always in the future; the jump fires each timer that is due once.
const CLOCK_START = new Date('2026-06-15T12:00:00Z');
const PAUSE_AFTER_MS = 120_000;

/** The grey of that picture: what the default hero's photo is while a spec runs. */
export const STAND_IN_COLOUR = '#9aa0a6';
const STAND_IN_PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><rect width="1200" height="800" fill="${STAND_IN_COLOUR}"/></svg>`;

/** Call once per page, before its first navigation. */
export async function makeDeterministic(page: Page, baseURL: string): Promise<void> {
  const own = new URL(baseURL).origin;
  await page.clock.install({ time: CLOCK_START });
  // The app already honours prefers-reduced-motion (base.css); emulating it ends transitions/animations
  // the same way NO_MOTION's addStyleTag used to, but without injecting a <style> element - which CSP
  // enforcement (#84) now blocks (style-src has no unsafe-inline, only style-src-attr does).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => window.localStorage.setItem('theme', 'light'));
  await page.route(
    (url) => url.origin !== own,
    (route) =>
      route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: STAND_IN_PHOTO })
        : route.abort(),
  );
}

/**
 * Opens `path` and returns when the page has drawn everything and nothing moves any more. `sections` are the ids the page must have
 * drawn: the home page's default order starts with the hero and ends with the contact section.
 */
export async function openSettled(page: Page, path: string, sections: string[] = ['hero', 'contact']): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--type-h1').trim() !== '', undefined, {
    timeout: 30_000,
  });
  // A route that does not exist draws none of them.
  for (const id of sections) {
    await expect(page.locator(`section#${id}`), `${path} draws no section#${id}: does the build have the route?`).toBeAttached({ timeout: 30_000 });
  }
  await page.waitForLoadState('networkidle');

  await page.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((image) => ((image as HTMLImageElement).loading = 'eager'));
    await Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => undefined)));
    await document.fonts.ready;
  });

  // Time stands still from here on (the load itself needed it to run: i18next starts with a timeout).
  await page.clock.pauseAt(new Date(CLOCK_START.getTime() + PAUSE_AFTER_MS));
  // `dispatchEvent`, not `click`: a click would scroll the page to the slider.
  if ((await page.locator('.slider-dot').count()) > 0) await page.locator('.slider-dot').first().dispatchEvent('click');

  await page.evaluate(() => {
    document.querySelectorAll<HTMLElement>('[data-aos]').forEach((element) => {
      element.style.transition = 'none';
      element.style.animation = 'none';
      element.classList.add('aos-animate');
    });
  });
  await redrawPage(page);
}

/**
 * Draws every part of the page afresh, for a photograph. What the browser drew while the page was loading is kept as long as nothing
 * invalidates it, and the text of the hero (the one part that is on screen while the page loads) comes out a fraction of a pixel off in some
 * loads, depending on when the photo behind it arrives: two photographs of one home page differed in 0.27 % of the pixels on a desktop and in
 * 0.51 % on a phone, against the 0.01 % the control of home-page-pixels allows, and the hero of the typography baselines at 320 px failed in
 * 7 of 200 loads. Taking the page out of the layout and putting it back makes the next frame draw everything from nothing: 40 loads in a row,
 * the photo arriving at ten different moments, are one picture (16 different ones without it). A pause, a viewport that changes by 2px and
 * back, and a promoted `html` were tried too: none of them did.
 */
export async function redrawPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const body = document.body;
    const display = body.style.display;
    body.style.display = 'none';
    void body.offsetHeight;
    body.style.display = display;
    window.scrollTo(0, 0);
    void body.offsetHeight; // lay out now, before the photograph
  });
}

/**
 * The share of pixels that differ between two photographs (PNG, one pixel per CSS pixel). Any difference of a colour counts, which is
 * stricter than the tolerance of `toHaveScreenshot`. It is computed in a browser, so no image library is needed.
 */
export async function pixelDelta(context: BrowserContext, first: Buffer, second: Buffer): Promise<number> {
  const page = await context.newPage();
  try {
    return await page.evaluate(
      async ([a, b]) => {
        const pixels = async (base64: string) => {
          const image = new Image();
          image.src = `data:image/png;base64,${base64}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const drawing = canvas.getContext('2d')!;
          drawing.drawImage(image, 0, 0);
          return drawing.getImageData(0, 0, image.width, image.height);
        };
        const [x, y] = await Promise.all([pixels(a), pixels(b)]);
        if (x.width !== y.width || x.height !== y.height) return 1; // pictures of different sizes are different pictures
        let different = 0;
        for (let i = 0; i < x.data.length; i += 4) {
          if (x.data[i] !== y.data[i] || x.data[i + 1] !== y.data[i + 1] || x.data[i + 2] !== y.data[i + 2] || x.data[i + 3] !== y.data[i + 3]) different++;
        }
        return different / (x.data.length / 4);
      },
      [first.toString('base64'), second.toString('base64')],
    );
  } finally {
    await page.close();
  }
}

/** A page of its own for one photograph: a page whose clock was paused cannot load another document. */
export async function photographHome(context: BrowserContext, baseURL: string, path: string): Promise<Buffer> {
  const page = await context.newPage();
  try {
    await makeDeterministic(page, baseURL);
    await openSettled(page, path);
    // One pixel per CSS pixel, as `toHaveScreenshot` does: a phone's full page at its device scale is taller than a screenshot can be.
    return await page.screenshot({ fullPage: true, animations: 'disabled', scale: 'css' });
  } finally {
    await page.close();
  }
}
