import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  // CI diagnostics (docker compose ps/logs on failure) confirmed the backend/postgres/
  // frontend containers stay healthy throughout - every failure pairs "Test timeout of
  // 30000ms exceeded" with "Target page, context or browser has been closed", which is
  // Playwright's default 30s test timeout force-closing the page mid-poll, not a crash.
  // CI's shared hardware is just slower than local; a longer timeout (below) is the real
  // fix, retries stay as a second line of defense for genuine one-off slowness.
  timeout: process.env.CI ? 60_000 : 30_000,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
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
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
