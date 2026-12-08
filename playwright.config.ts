import { defineConfig, devices } from '@playwright/test';
import 'dotenv/config';

/**
 * Every test title starts with its ID from the "KEYS Release 1 · Test Cases"
 * workbook (e.g. "ONB-015"), so results can be matched back to the Sheet.
 *
 * Tests tagged @cross-browser also run in Firefox and Safari's engine (WebKit).
 * Everything else runs in Chrome's engine only, to keep nightly runs short.
 */
export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ['json', { outputFile: 'results/results.json' }],
  ],
  use: {
    baseURL: process.env.KEYS_BASE_URL || 'https://app.keyscommunity.co.uk',
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      // One-off setup tests run only when asked for (RUN_SETUP=true, or the "Run setup" box in GitHub).
      grep: process.env.RUN_SETUP === 'true' ? /@setup/ : undefined,
      grepInvert: process.env.RUN_SETUP === 'true' ? undefined : /@setup/,
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, grep: process.env.RUN_SETUP === 'true' ? /^$/ : /@cross-browser/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, grep: process.env.RUN_SETUP === 'true' ? /^$/ : /@cross-browser/ },
  ],
});
