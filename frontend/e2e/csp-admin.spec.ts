/**
 * Content-Security-Policy: authenticated admin screens.
 *
 * csp.spec.ts never actually reaches the authenticated admin UI: its unauthenticated
 * "/admin" case just redirects to /admin/login. The screens that render operator-
 * supplied image URLs (branding logo, OG image, live preview) were never checked for
 * violations in Report-Only or under enforcement (#84) until this file.
 *
 * Desktop-only, like the other admin specs (see playwright.config.ts): the login is
 * rate-limited (RATE_LIMIT_LOGIN_PER_MINUTE, default 5/min) and shared across the
 * whole E2E run, so this uses exactly one login for the whole file.
 */
import { test, expect, type Page } from '@playwright/test';
import { collectViolations } from './csp.spec';

const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

async function login(page: Page) {
  await page.goto('/admin/login');
  await page.getByTestId('admin-username-input').fill(ADMIN_USERNAME);
  await page.getByTestId('admin-password-input').fill(ADMIN_PASSWORD);
  await page.getByTestId('admin-login-submit').click();
  await page.waitForURL('**/admin/dashboard');
}

test.describe('CSP: authenticated admin screens', () => {
  test.skip(!ADMIN_USERNAME || !ADMIN_PASSWORD, 'E2E_ADMIN_USERNAME/E2E_ADMIN_PASSWORD not set');

  test('no violations on branding, SEO and live-preview screens', async ({ page }) => {
    await login(page);

    const violations: string[] = [];
    for (const path of ['/admin/branding', '/admin/seo']) {
      violations.push(...await collectViolations(page, path, 'networkidle'));
    }

    // Live preview renders <iframe src="/">: the parent admin page gets its own
    // securitypolicyviolation listener (collectViolations), but the iframe is a
    // separate document and needs its own read — Playwright's addInitScript already
    // runs inside it too, it just writes to the iframe's own window.
    violations.push(...await collectViolations(page, '/admin/live-preview', 'networkidle'));
    const frame = await (await page.locator('[data-testid="live-preview-iframe"]').elementHandle())!.contentFrame();
    expect(frame, 'the preview iframe').toBeTruthy();
    const iframeViolations: string[] = await frame!.evaluate(() => (window as any).__cspViolations || []);
    iframeViolations.forEach(msg => violations.push(`/admin/live-preview [iframe] → ${msg}`));

    expect(violations, 'CSP violations detected').toEqual([]);
  });
});
