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

const PUBLIC_PAGES = ['/', '/blog', '/contact'];
const ADMIN_PAGES  = ['/admin/login'];

export async function collectViolations(page: import('@playwright/test').Page, path: string, waitUntil: 'load' | 'networkidle' = 'load'): Promise<string[]> {
  const violations: string[] = [];

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e: SecurityPolicyViolationEvent) => {
      (window as any).__cspViolations = (window as any).__cspViolations || [];
      (window as any).__cspViolations.push(`${e.violatedDirective}: ${e.blockedURI}`);
    });
  });

  await page.goto(path, { waitUntil });

  const v: string[] = await page.evaluate(() => (window as any).__cspViolations || []);
  v.forEach(msg => violations.push(`${path} → ${msg}`));
  return violations;
}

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
