import { expect, test } from '@playwright/test';

/**
 * The header is fixed and a hero is made to lie under it. A home page that starts with anything else has to start below it (#144).
 * The stack's Settings stay as they are: only the answer this page gets has no hero.
 */
test('a home page that does not start with a hero starts below the header', async ({ page }) => {
  await page.route(
    (url) => url.pathname === '/api/public/content',
    async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.data['content.page.blockOrder'] = JSON.stringify([{ id: 'about', enabled: true }, { id: 'contact', enabled: true }]);
      await route.fulfill({ response, json: body });
    },
  );

  await page.goto('/');
  const about = page.locator('section#about');
  await expect(about).toBeVisible();
  // Until the answer is in, the page is the default one, which starts with the hero.
  await expect(page.locator('section#hero')).toHaveCount(0);

  const header = (await page.locator('header.header').boundingBox())!;
  expect((await about.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
});
