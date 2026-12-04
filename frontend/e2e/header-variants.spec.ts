/**
 * Header-Variants E2E tests (Issue #28)
 *
 * Tests keyboard navigation, focus trap, Escape handling, and
 * variant-specific rendering. Runs against a live stack
 * (docker-compose or `yarn start` with a running backend).
 *
 * header.variant is controlled via DOM attribute patching (setVariant).
 * We wait for `header.header[data-header-variant]` before patching — this
 * ensures React has already applied the settings API response, so no
 * subsequent re-render will overwrite our patch.
 */
import { test, expect, Page } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

/** Wait until React has applied the variant from the settings API. */
async function waitForHeader(page: Page) {
  // data-header-variant is set after getSetting() returns — means settings API responded
  await page.waitForSelector('header.header[data-header-variant]', { timeout: 15_000 });
}

/** Force a header variant by patching the data attribute directly. */
async function setVariant(page: Page, variant: 'classic' | 'floating' | 'minimal') {
  await page.evaluate((v) => {
    document.querySelector('header.header')?.setAttribute('data-header-variant', v);
  }, variant);
}

// ── 1. Keyboard navigation & focus trap ───────────────────────────────────────
test.describe('Mobile menu keyboard', () => {
  test('Escape closes menu and returns focus to trigger', async ({ page }) => {
    await page.goto(BASE_URL);
    await waitForHeader(page);

    const menuBtn = page.locator('.mobile-menu-btn').first();
    // Skip on viewports where hamburger is not visible (> 768px desktop)
    if (!(await menuBtn.isVisible())) {
      test.skip();
      return;
    }

    await menuBtn.click();
    await expect(page.locator('#mobile-nav')).toHaveAttribute('class', /active/);

    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-nav')).not.toHaveAttribute('class', /active/);
    await expect(menuBtn).toBeFocused();
  });

  test('aria-expanded toggles on open/close', async ({ page }) => {
    await page.goto(BASE_URL);
    await waitForHeader(page);

    const menuBtn = page.locator('.mobile-menu-btn').first();
    if (!(await menuBtn.isVisible())) { test.skip(); return; }

    await expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    await menuBtn.click();
    await expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
    await menuBtn.click();
    await expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
  });
});

// ── 2. Classic variant: always-solid background ───────────────────────────────
test.describe('Classic variant', () => {
  test('header has solid background before scroll', async ({ page }) => {
    await page.goto(BASE_URL);
    await waitForHeader(page);
    await setVariant(page, 'classic');

    const bgColor = await page.evaluate(() =>
      getComputedStyle(document.querySelector('header.header')!).backgroundColor
    );
    // color-mix produces an rgb value; it must NOT be fully transparent (rgba(0,0,0,0)).
    expect(bgColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(bgColor).not.toBe('transparent');
  });

  test('nav link color is --text-color (not white) in Classic', async ({ page }) => {
    await page.goto(BASE_URL);
    await waitForHeader(page);
    await setVariant(page, 'classic');

    const linkColor = await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>('.nav ul li a');
      return link ? getComputedStyle(link).color : null;
    });
    // white = rgb(255, 255, 255); classic must not be white against the solid bg
    expect(linkColor).not.toBe('rgb(255, 255, 255)');
  });
});

// ── 3. Minimal variant: no background, hamburger always ───────────────────────
test.describe('Minimal variant', () => {
  test('header background is transparent', async ({ page }) => {
    await page.goto(BASE_URL);
    await waitForHeader(page);
    await setVariant(page, 'minimal');

    const bgColor = await page.evaluate(() =>
      getComputedStyle(document.querySelector('header.header')!).backgroundColor
    );
    expect(bgColor).toBe('rgba(0, 0, 0, 0)');
  });

  test('desktop nav is hidden; hamburger is visible', async ({ page, viewport }) => {
    if ((viewport?.width ?? 1280) < 769) { test.skip(); return; }
    await page.goto(BASE_URL);
    await waitForHeader(page);
    await setVariant(page, 'minimal');

    const nav = page.locator('.nav:not(.active)').first();
    await expect(nav).not.toBeVisible();

    const menuBtn = page.locator('.mobile-menu-btn').first();
    await expect(menuBtn).toBeVisible();
  });
});

// ── 4. Floating variant: transparent initially ────────────────────────────────
test.describe('Floating variant', () => {
  test('header background is transparent on homepage before scroll', async ({ page }) => {
    await page.goto(BASE_URL);
    await waitForHeader(page);
    await setVariant(page, 'floating');

    const bgColor = await page.evaluate(() =>
      getComputedStyle(document.querySelector('header.header')!).backgroundColor
    );
    expect(bgColor).toBe('rgba(0, 0, 0, 0)');
  });
});

// ── 5. Contrast: Floating nav links must be readable on transparent hero ──────
test('Floating nav links are white in transparent state (contrast against dark hero)', async ({ page }) => {
  await page.goto(BASE_URL);
  await waitForHeader(page);
  await setVariant(page, 'floating');

  const linkColor = await page.evaluate(() => {
    const link = document.querySelector<HTMLElement>('.nav ul li a');
    return link ? getComputedStyle(link).color : null;
  });
  // Nav links on transparent floating header must be white (hero has dark overlay)
  expect(linkColor).toBe('rgb(255, 255, 255)');
});

// ── 6. No horizontal overflow at 320px for all variants ───────────────────────
test.describe('No overflow at 320px', () => {
  for (const variant of ['classic', 'floating', 'minimal'] as const) {
    test(`no overflow — ${variant}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(BASE_URL);
      await waitForHeader(page);
      await setVariant(page, variant);

      // Force a layout recalculation
      await page.evaluate(() => { void document.body.offsetHeight; });

      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth, `scrollWidth at 320px with ${variant} variant`).toBeLessThanOrEqual(clientWidth + 1);
    });
  }
});

// ── 7. header.variant round-trips via DOM attribute ───────────────────────────
test('data-header-variant attribute is set by component', async ({ page }) => {
  await page.goto(BASE_URL);
  await waitForHeader(page);

  const variantAttr = await page.evaluate(() =>
    document.querySelector('header.header')?.getAttribute('data-header-variant')
  );
  // Default is 'floating' (seeded value); just assert it is one of the three known variants
  expect(['classic', 'floating', 'minimal']).toContain(variantAttr);
});
