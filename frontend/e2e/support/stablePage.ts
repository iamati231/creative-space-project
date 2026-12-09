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

const STAND_IN_PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><rect width="1200" height="800" fill="#9aa0a6"/></svg>';

/** Call once per page, before its first navigation. */
export async function makeDeterministic(page: Page, baseURL: string): Promise<void> {
  const own = new URL(baseURL).origin;
  await page.clock.install({ time: CLOCK_START });
  await page.addInitScript(() => window.localStorage.setItem('theme', 'light'));
  await page.route(
    (url) => url.origin !== own,
    (route) =>
      route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: STAND_IN_PHOTO })
        : route.abort(),
  );
}

/** Opens `path` and returns when the page has drawn everything and nothing moves any more. */
export async function openSettled(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--type-h1').trim() !== '', undefined, {
    timeout: 30_000,
  });
  // The default order starts with the hero and ends with the contact section; a route that does not exist draws neither.
  await expect(page.locator('section#hero'), `${path} draws no hero: does the build have the route?`).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('section#contact'), `${path} draws no contact section`).toBeAttached({ timeout: 30_000 });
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
    window.scrollTo(0, 0);
    void document.body.offsetHeight; // lay out now, before the photograph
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
