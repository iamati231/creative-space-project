/**
 * Issue #42: website modes + real HTTP 404 (server-side routing via Spring Boot + nginx).
 *
 * nginx proxies single-segment slug paths to Spring Boot; Spring returns the HTTP status
 * and nginx attaches the React shell. This test verifies the HTTP layer, not React rendering.
 */
import { test, expect } from '@playwright/test';

test('unknown slug returns HTTP 404', async ({ request }) => {
  const response = await request.get('/this-slug-does-not-exist-xyz');
  expect(response.status()).toBe(404);
});

test('static assets still return 200', async ({ request }) => {
  const response = await request.get('/');
  expect(response.status()).toBe(200);
});

test('admin SPA route still returns 200 without backend check', async ({ request }) => {
  const response = await request.get('/admin/login');
  expect(response.status()).toBe(200);
});
