import { defineConfig, devices } from '@playwright/test';

// Playwright 1.65's new Firefox interceptor misses native blob saves for
// WebP and AVIF. The legacy interceptor reports and verifies those downloads.
process.env.PLAYWRIGHT_FIREFOX_LEGACY_DOWNLOADS ??= '1';

const baseURL = 'http://127.0.0.1:4173';
const windows = process.platform === 'win32';

export default defineConfig({
  testDir: './test/e2e',
  snapshotPathTemplate: '{testDir}/../screenshots/{projectName}/{arg}{ext}',
  reporter: 'list',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  testIgnore: /visual\.spec\.ts$/,
  updateSnapshots: 'none',
  fullyParallel: Boolean(process.env.CI),
  globalTimeout: process.env.CI ? 20 * 60_000 : undefined,
  // Cold browser and WASM starts on Windows can take longer than Playwright's defaults.
  timeout: windows ? 90_000 : 30_000,
  expect: { timeout: windows ? 15_000 : 5_000 },
  workers: 2,
  use: {
    baseURL,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', use: devices['Desktop Chrome'] },
    { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'android-chromium', use: { ...devices['Pixel 7'] } },
    // Software rendering makes WebKit actionability checks stall under concurrent rendering.
    { name: 'desktop-webkit', workers: 1, use: devices['Desktop Safari'] },
    { name: 'iphone-webkit', workers: 1, use: devices['iPhone 15'] },
    {
      name: 'visual-chromium',
      testIgnore: [],
      testMatch: /visual\.spec\.ts$/,
      snapshotPathTemplate: '{testDir}/../screenshots/desktop-chromium/{arg}{ext}',
      use: devices['Desktop Chrome'],
    },
  ],
  webServer: {
    command: process.env.FILEKIT_E2E_PREBUILT === '1' ? 'npm run preview' : 'npm run build && npm run preview',
    env: { NO_UPDATE_CHECK: '1' },
    url: baseURL,
    timeout: 120_000,
  },
});
