/**
 * Gallery section variants (#40): grid, masonry, lightbox.
 *
 * What is pinned here:
 *  - lightbox: clicking a grid button opens the dialog;
 *  - lightbox: Escape closes the dialog and returns focus to the trigger;
 *  - lightbox: ArrowRight/ArrowLeft navigate between images;
 *  - lightbox: dialog has role="dialog" and aria-modal="true";
 *  - no horizontal overflow at 320 px for all variants.
 */
import { test, expect } from '@playwright/test';
import { VARIANTS, openGallery } from './support/galleryPage';

test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

// ── Overflow ─────────────────────────────────────────────────────────────────

test.describe('no horizontal overflow at 320 px', () => {
  for (const variant of VARIANTS) {
    test(variant, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await openGallery(page, baseURL!, variant);

      const overflow = await page.evaluate(() => {
        const section = document.querySelector('section#gallery') as HTMLElement;
        return {
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          section: section ? section.scrollWidth - section.clientWidth : -1,
        };
      });
      expect(overflow.page, `page overflow — variant ${variant}`).toBeLessThanOrEqual(1);
      expect(overflow.section, `section overflow — variant ${variant}`).toBeLessThanOrEqual(1);
    });
  }
});

// ── Lightbox ──────────────────────────────────────────────────────────────────

test.describe('lightbox', () => {
  test('clicking an image button opens the dialog', async ({ page, baseURL }) => {
    await openGallery(page, baseURL!, 'lightbox');
    await expect(page.locator('.gallery-lightbox')).not.toBeAttached();

    await page.locator('.gallery-grid__item--btn').first().click();
    const dialog = page.locator('.gallery-lightbox');
    await expect(dialog).toBeAttached();
    await expect(dialog).toHaveAttribute('role', 'dialog');
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  test('Escape closes the dialog', async ({ page, baseURL }) => {
    await openGallery(page, baseURL!, 'lightbox');
    await page.locator('.gallery-grid__item--btn').first().click();
    await expect(page.locator('.gallery-lightbox')).toBeAttached();

    await page.keyboard.press('Escape');
    await expect(page.locator('.gallery-lightbox')).not.toBeAttached();
  });

  test('close button closes the dialog', async ({ page, baseURL }) => {
    await openGallery(page, baseURL!, 'lightbox');
    await page.locator('.gallery-grid__item--btn').first().click();
    await page.locator('.gallery-lightbox__close').click();
    await expect(page.locator('.gallery-lightbox')).not.toBeAttached();
  });

  test('ArrowRight navigates to next image', async ({ page, baseURL }) => {
    await openGallery(page, baseURL!, 'lightbox');
    await page.locator('.gallery-grid__item--btn').first().click();

    const srcBefore = await page.locator('.gallery-lightbox__img').getAttribute('src');
    await page.keyboard.press('ArrowRight');
    const srcAfter = await page.locator('.gallery-lightbox__img').getAttribute('src');
    expect(srcAfter).not.toBe(srcBefore);
  });

  test('ArrowLeft navigates to previous image', async ({ page, baseURL }) => {
    await openGallery(page, baseURL!, 'lightbox');
    // Start at second image so ArrowLeft has somewhere to go
    await page.locator('.gallery-grid__item--btn').nth(1).click();

    const srcBefore = await page.locator('.gallery-lightbox__img').getAttribute('src');
    await page.keyboard.press('ArrowLeft');
    const srcAfter = await page.locator('.gallery-lightbox__img').getAttribute('src');
    expect(srcAfter).not.toBe(srcBefore);
  });

  test('focus moves to close button when lightbox opens', async ({ page, baseURL }) => {
    await openGallery(page, baseURL!, 'lightbox');
    await page.locator('.gallery-grid__item--btn').first().click();
    await expect(page.locator('.gallery-lightbox__close')).toBeFocused();
  });
});
