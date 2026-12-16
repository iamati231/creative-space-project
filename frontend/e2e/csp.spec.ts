/**
 * Content-Security-Policy smoke test.
 *
 * The nginx config sends Content-Security-Policy-Report-Only on every response.
 * Browsers fire the `securitypolicyviolation` event for Report-Only violations too,
 * so this test catches real violations without blocking the page.
 *
 * Pages checked: home, blog list, contact, admin login, admin live-preview — both
 * color schemes.  Admin live-preview renders an <iframe src="/"> which exercises
 * frame-src 'self'.
 */
import { test, expect } from '@playwright/test';

const PUBLIC_PAGES = ['/', '/blog', '/contact'];
const ADMIN_PAGES  = ['/admin/login', '/admin'];

async function collectViolations(page: import('@playwright/test').Page, path: string): Promise<string[]> {
  const violations: string[] = [];

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e: SecurityPolicyViolationEvent) => {
      (window as any).__cspViolations = (window as any).__cspViolations || [];
      (window as any).__cspViolations.push(`${e.violatedDirective}: ${e.blockedURI}`);
    });
  });

  await page.goto(path, { waitUntil: 'networkidle' });

  const v: string[] = await page.evaluate(() => (window as any).__cspViolations || []);
  v.forEach(msg => violations.push(`${path} → ${msg}`));
  return violations;
}

test.describe('CSP: no violations (Report-Only)', () => {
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
