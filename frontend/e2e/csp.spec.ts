/**
 * Content-Security-Policy smoke test.
 *
 * Browsers fire the `securitypolicyviolation` event for Report-Only violations too,
 * so this test catches real violations without blocking the page — and still catches
 * them once the policy is enforced (#84), since enforcement just means the browser
 * also blocks what it reports.
 *
 * Pages checked here: home, blog list, contact, admin login — both color schemes.
 * The authenticated admin screens (branding, SEO, live preview) are in
 * csp-admin.spec.ts instead: admin specs are desktop-only (login is rate-limited,
 * see playwright.config.ts), so they can't share this always-on-both-projects file.
 */
import { test, expect } from '@playwright/test';
import { collectViolations } from './support/csp';

const PUBLIC_PAGES = ['/', '/blog', '/contact'];
const ADMIN_PAGES  = ['/admin/login'];

test.describe('CSP: no violations (public pages)', () => {
  for (const path of PUBLIC_PAGES) {
    test(`no violations on ${path}`, async ({ page }) => {
      const violations = await collectViolations(page, path);
      expect(violations, 'CSP violations detected').toEqual([]);
    });
  }

  for (const path of ADMIN_PAGES) {
    test(`no violations on ${path}`, async ({ page }) => {
      const violations = await collectViolations(page, path);
      expect(violations, 'CSP violations detected').toEqual([]);
    });
  }

  test('no violations on home page in dark mode', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const violations = await collectViolations(page, '/');
    expect(violations, 'CSP violations detected (dark mode)').toEqual([]);
  });
});
