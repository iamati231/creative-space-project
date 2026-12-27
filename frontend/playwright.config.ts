import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  // CI diagnostics confirmed containers stay healthy throughout - timeouts are caused by
  // Playwright's test timeout closing the page mid-poll on slow shared CI runners, not by
  // crashes. The serial theme suite runs 10 tests; later tests (8-10) run on a warmer, slower
  // runner. 90s gives each test enough budget even after applyTheme's navigation steps.
  timeout: process.env.CI ? 90_000 : 30_000,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  expect: {
    toHaveScreenshot: {
      // 2% global tolerance covers sub-pixel anti-aliasing differences on the same platform.
      // Per-test overrides (maxDiffPixelRatio: 0.02 on individual toHaveScreenshot calls)
      // are preferred when a screenshot is inherently variable (e.g. animations, live data).
      maxDiffPixelRatio: 0.02,
      threshold: 0.2,
    },
  },
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Avoids Chromium crashing under limited /dev/shm when memory is tight (the usual
    // cause of "Target page, context or browser has been closed" in CI); falls back to
    // /tmp instead. No downside outside memory-constrained environments.
    launchOptions: { args: ['--disable-dev-shm-usage'] },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // pages-migration, pages-history, url-safety-admin, csp-admin, section-editor-inline, section-reorder and section-library-add check data,
    // API responses, the admin preview and editing in it, not a viewport: running them on both projects would only repeat their writes (and
    // logins, which are rate limited) on the shared stack, and double their entries in the totals.
    // hero-variants-matrix checks colours, which do not depend on the viewport: ten page loads on one project are the whole matrix.
    // hero-actions, header-utility and header-matrix set the width of the page themselves, at eight, at fifteen and at sixteen sizes, and admin-css-isolation reads the
    // stylesheets of the admin and asks the DOM of the pages: none of them has anything to ask of a second device.
    // hero-photo-preload uses the DevTools protocol (CDP) to measure network priority: the same test on a second device adds nothing.
    // blog-manager-date asks which day it is in one time zone, which no device changes.
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: /(pages-migration|pages-history|url-safety-admin|csp-admin|section-editor-inline|section-reorder|section-library-add|hero-variants-matrix|hero-actions|header-utility|header-matrix|admin-css-isolation|hero-photo-preload|blog-manager-date)\.spec\.ts/ },
  ],
});
