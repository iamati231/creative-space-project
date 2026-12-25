import { type Browser } from '@playwright/test';

let token = '';

/**
 * The admin's token, from one login through the UI: the backend allows 5 a minute. It is kept for the life of the worker, so the specs
 * that share it log in once between them. A new worker, after a failed test, logs in again.
 */
export async function adminToken(browser: Browser): Promise<string> {
  if (!token) {
    const page = await browser.newPage();
    await page.goto('/admin/login');
    await page.getByTestId('admin-username-input').fill(process.env.E2E_ADMIN_USERNAME || '');
    await page.getByTestId('admin-password-input').fill(process.env.E2E_ADMIN_PASSWORD || '');
    await page.getByTestId('admin-login-submit').click();
    await page.waitForURL('**/admin/dashboard');
    token = (await page.evaluate(() => localStorage.getItem('admin_token')))!;
    await page.close();
  }
  return token;
}
