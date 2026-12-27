import { expect, test } from '@playwright/test';

/**
 * #143: "Neuer Beitrag" proposes today as the browser's time zone has it. It took the UTC day, which in Germany is the day before just after
 * midnight. Only a browser with a zone of its own can show that: Jest runs in the machine's, and the CI's is UTC.
 */
test.use({ timezoneId: 'Europe/Berlin' });

test('a new blog post is dated with the local day, not the UTC one', async ({ page }) => {
  // The dialog needs nothing from the backend, so no login either: logins are rate limited, and the whole run shares that limit.
  await page.addInitScript(() => localStorage.setItem('admin_token', 'not-checked'));
  await page.route('**/api/admin/**', (route) => route.fulfill({ json: { success: true, data: [] } }));
  // 00:30 on the 27th in Berlin, while it is still the 26th in UTC.
  await page.clock.setFixedTime(new Date('2026-12-26T23:30:00Z'));
  await page.goto('/admin/blog');

  await page.getByRole('button', { name: 'Neuer Beitrag' }).click();

  // The labels of this dialog are not tied to their inputs. Only the German column has a date.
  await expect(page.locator('.blog-modal .form-group', { hasText: 'Datum' }).locator('input')).toHaveValue('2026-12-27');
});
