/**
 * FAQ section variants (#40): accordion, split.
 *
 * What is pinned here:
 *  - accordion: Enter/Space toggles the focused item, ArrowDown/Up moves focus;
 *  - accordion: aria-expanded reflects open/closed state;
 *  - split: clicking a question button renders its answer in the answer pane;
 *  - no horizontal overflow at 320 px for either variant.
 */
import { test, expect } from '@playwright/test';
import { VARIANTS, openFaq } from './support/faqPage';

test.use({ locale: 'de-DE', deviceScaleFactor: 1 });

// ── Overflow ─────────────────────────────────────────────────────────────────

test.describe('no horizontal overflow at 320 px', () => {
  for (const variant of VARIANTS) {
    test(variant, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await openFaq(page, baseURL!, variant);

      const overflow = await page.evaluate(() => {
        const section = document.querySelector('section#faq') as HTMLElement;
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

// ── Accordion keyboard ────────────────────────────────────────────────────────

test.describe('accordion keyboard navigation', () => {
  test('Enter toggles the focused item', async ({ page, baseURL }) => {
    await openFaq(page, baseURL!, 'accordion');
    const btn = page.locator('#faq-btn-0');
    await btn.focus();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('Enter');
    await expect(btn).toHaveAttribute('aria-expanded', 'true');

    await page.keyboard.press('Enter');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
  });

  test('Space toggles the focused item', async ({ page, baseURL }) => {
    await openFaq(page, baseURL!, 'accordion');
    const btn = page.locator('#faq-btn-1');
    await btn.focus();
    await page.keyboard.press('Space');
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
  });

  test('ArrowDown moves focus to next item', async ({ page, baseURL }) => {
    await openFaq(page, baseURL!, 'accordion');
    await page.locator('#faq-btn-0').focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#faq-btn-1')).toBeFocused();
  });

  test('ArrowUp moves focus to previous item', async ({ page, baseURL }) => {
    await openFaq(page, baseURL!, 'accordion');
    await page.locator('#faq-btn-1').focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('#faq-btn-0')).toBeFocused();
  });

  test('ArrowDown wraps from last to first', async ({ page, baseURL }) => {
    await openFaq(page, baseURL!, 'accordion');
    await page.locator('#faq-btn-2').focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#faq-btn-0')).toBeFocused();
  });

  test('panel is hidden when collapsed', async ({ page, baseURL }) => {
    await openFaq(page, baseURL!, 'accordion');
    const panel = page.locator('#faq-panel-0');
    await expect(panel).toHaveAttribute('hidden');

    await page.locator('#faq-btn-0').click();
    await expect(panel).not.toHaveAttribute('hidden');
  });
});

// ── Split keyboard ─────────────────────────────────────────────────────────────

test.describe('split variant', () => {
  test('clicking a question shows its answer', async ({ page, baseURL }) => {
    await openFaq(page, baseURL!, 'split');
    const answerPane = page.locator('.faq-split__answer');
    await expect(answerPane).toBeEmpty();

    await page.locator('.faq-split__q-btn').first().click();
    await expect(answerPane).not.toBeEmpty();
  });

  test('active button has is-active class', async ({ page, baseURL }) => {
    await openFaq(page, baseURL!, 'split');
    const firstBtn = page.locator('.faq-split__q-btn').first();
    await firstBtn.click();
    await expect(firstBtn).toHaveClass(/is-active/);
  });
});
