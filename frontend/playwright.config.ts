import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  // 2 on CI: this suite runs a full JVM + docker-compose stack alongside Chromium on a
  // resource-constrained runner, and an occasional "Target page, context or browser has
  // been closed" crash (not a logic bug - confirmed deterministic/fast outside this
  // contention) needs more than one retry's worth of headroom to reliably absorb.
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
