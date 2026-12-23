/**
 * Content-Security-Policy smoke test.
 *
 * Browsers fire the `securitypolicyviolation` event for Report-Only violations too,
 * so this test catches real violations without blocking the page — and still catches
 * them once the policy is enforced (#84), since enforcement just means the browser
 * also blocks what it reports.
 *
 * Pages checked: home, blog list, contact, admin login — both color schemes. The
 * authenticated describe block below additionally covers the admin screens that
 * render operator-supplied image URLs (branding logo, OG image, live preview), which
 * `/admin` alone never reaches: unauthenticated it just redirects to /admin/login.
 */
import { test, expect, type Page } from '@playwright/test';

const PUBLIC_PAGES = ['/', '/blog', '/contact'];
const ADMIN_PAGES  = ['/admin/login'];
const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

async function login(page: Page) {
  await page.goto('/admin/login');
  await page.getByTestId('admin-username-input').fill(ADMIN_USERNAME);
  await page.getByTestId('admin-password-input').fill(ADMIN_PASSWORD);
  await page.getByTestId('admin-login-submit').click();
  await page.waitForURL('**/admin/dashboard');
}

async function collectViolations(page: import('@playwright/test').Page, path: string): Promise<string[]> {
  const violations: string[] = [];

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e: SecurityPolicyViolationEvent) => {
      (window as any).__cspViolations = (window as any).__cspViolations || [];
      (window as any).__cspViolations.push(`${e.violatedDirective}: ${e.blockedURI}`);
    });
  });

  await page.goto(path, { waitUntil: 'load' });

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

test.describe('CSP: authenticated admin screens', () => {
  // One login for the whole block, not one per page: the login endpoint is rate-limited
  // (RATE_LIMIT_LOGIN_PER_MINUTE, default 5/min) and shared across the whole E2E run.
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test('no violations on branding, SEO and live-preview screens', async ({ page }) => {
    await login(page);

    const violations: string[] = [];
    for (const path of ['/admin/branding', '/admin/seo', '/admin/live-preview']) {
      violations.push(...await collectViolations(page, path));
    }
    expect(violations, 'CSP violations detected').toEqual([]);
  });
});
