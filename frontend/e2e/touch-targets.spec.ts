/**
 * Touch-target sizes measured in a real browser (Issue #30: "Touch-Targets >= 44x44px").
 *
 * The Jest tests (App.buttons.test.js) only pattern-match the stylesheet text. These tests measure
 * the rendered boxes instead, in both Playwright projects (desktop 1280px, mobile = Pixel 7 at 412px),
 * which is what exposed a leaked admin rule that made the contact form's name/subject fields 36.8px
 * tall even though the form's own CSS asks for more.
 *
 * Covered: the header controls (both projects) and the opened mobile menu, the contact form including the
 * upload dropzone and its remove-file buttons, and the social links in the contact section and footer.
 */
import { test, expect, Locator } from '@playwright/test';
import { MIN_TARGET_PX, gotoPinned } from './support/a11y';

/** Rendered border boxes smaller than 44x44, as readable strings; fails if the selector matches nothing. */
async function undersized(locator: Locator, label: string): Promise<string[]> {
  const boxes = await locator.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    }));
  expect(boxes.length, `${label}: selector matched nothing, the check would pass vacuously`).toBeGreaterThan(0);
  // 0.01px of slack: layout rects are fractional at fractional device-pixel ratios.
  return boxes.flatMap((b, i) =>
    b.w + 0.01 < MIN_TARGET_PX || b.h + 0.01 < MIN_TARGET_PX ? [`${label}[${i}] is ${b.w.toFixed(1)}x${b.h.toFixed(1)}px`] : []);
}

test.describe('touch targets are at least 44x44px', () => {
  test('header controls: logo, language toggle, dark-mode toggle (and the menu button where the header shows it)', async ({ page, isMobile }) => {
    // Runs in both projects: the desktop header is what tablets in landscape get, and it used to be 36px / 28px tall.
    await gotoPinned(page);
    const header = page.locator('header');
    const offenders = [
      ...(await undersized(header.locator('.logo'), 'logo link')),
      ...(await undersized(header.locator('.lang-toggle'), 'language toggle')),
      ...(await undersized(header.locator('.dark-mode-toggle'), 'dark-mode toggle')),
    ];
    if (isMobile) offenders.push(...(await undersized(header.locator('.mobile-menu-btn'), 'menu button')));
    else await expect(header.locator('.mobile-menu-btn'), 'the Floating header has no hamburger on desktop').toBeHidden();
    expect(offenders).toEqual([]);
  });

  test('header controls in the Minimal header, whose menu button is also shown on desktop', async ({ page }) => {
    await gotoPinned(page, '/', { headerVariant: 'minimal' });
    const header = page.locator('header');
    expect([
      ...(await undersized(header.locator('.logo'), 'logo link')),
      ...(await undersized(header.locator('.lang-toggle'), 'language toggle')),
      ...(await undersized(header.locator('.dark-mode-toggle'), 'dark-mode toggle')),
      ...(await undersized(header.locator('.mobile-menu-btn'), 'menu button')),
    ]).toEqual([]);
  });

  test('mobile navigation: the logo and every header control are inside the viewport (a target off-screen cannot be tapped)', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the mobile header only applies below 768px');
    // At 412px (Pixel 7) the header used to be wider than the viewport once the logo text was wide
    // (system-ui falls back to DejaVu Sans on the Linux CI runner), pushing the hamburger out of sight.
    await gotoPinned(page);
    const viewportWidth = page.viewportSize()!.width;
    const boxes = await page.locator('header').locator('.logo, .lang-toggle, .dark-mode-toggle, .mobile-menu-btn').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { name: el.className.split(' ')[0], left: r.left, right: r.right };
      }));
    expect(boxes.length).toBe(4);
    expect(boxes.filter((b) => b.left < 0 || b.right > viewportWidth + 0.01)
      .map((b) => `${b.name} spans ${b.left.toFixed(1)}..${b.right.toFixed(1)}px of ${viewportWidth}px`)).toEqual([]);
  });

  test('mobile navigation: links of the opened menu', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the mobile menu only exists below 768px');
    await gotoPinned(page);
    await page.locator('.mobile-menu-btn').click();
    await expect(page.locator('#mobile-nav')).toHaveClass(/active/);
    expect(await undersized(page.locator('#mobile-nav a'), 'menu link')).toEqual([]);
  });

  test('contact form: fields, submit button, upload dropzone and remove-file buttons', async ({ page }) => {
    await gotoPinned(page);
    const form = page.locator('.contact-form');
    const offenders = [
      ...(await undersized(form.locator('#contact-name'), 'name field')),
      ...(await undersized(form.locator('#contact-email'), 'email field')),
      ...(await undersized(form.locator('#contact-subject'), 'subject field')),
      ...(await undersized(form.locator('#contact-message'), 'message field')),
      ...(await undersized(form.locator('button[type="submit"]'), 'submit button')),
      ...(await undersized(form.locator('.dropzone'), 'upload dropzone')),
    ];
    // The remove button only exists once a file is attached.
    await form.locator('#contact-upload').setInputFiles({ name: 'anhang.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
    offenders.push(...(await undersized(form.locator('.file-remove'), 'remove-file button')));
    expect(offenders).toEqual([]);
  });

  test('contact form: name and subject are styled like the other fields, not by leaked admin CSS', async ({ page }) => {
    // BrandingSettings.css (admin) is bundled into every page; its unscoped `.form-group input[type='text']`
    // rules once replaced padding, border, font size and margin of exactly these two inputs.
    await gotoPinned(page);
    const look = (id: string) => page.locator(`#${id}`).evaluate((el) => {
      const s = getComputedStyle(el);
      return { padding: s.padding, border: `${s.borderTopWidth} ${s.borderTopStyle}`, fontSize: s.fontSize, marginBottom: s.marginBottom };
    });
    const reference = await look('contact-email');
    expect(reference.border).toBe('2px solid');
    expect(await look('contact-name')).toEqual(reference);
    expect(await look('contact-subject')).toEqual(reference);
  });

  test('social links in the contact section and the footer', async ({ page }) => {
    await gotoPinned(page);
    expect([
      ...(await undersized(page.locator('.contact-info .social-link'), 'contact social link')),
      ...(await undersized(page.locator('footer .social-link'), 'footer social link')),
    ]).toEqual([]);
  });
});
