import { defineConfig, devices } from '@playwright/test';
import 'dotenv/config';

const mode = process.env.RUN_MODE || (process.env.RUN_SETUP === 'true' ? 'setup' : 'nightly');

/**
 * Which nightly groups to run (QA_GROUPS, comma-separated):
 *   daily = everything not tagged below (about 2 sign-up code emails)
 *   a     = tests tagged @journey-a, Mondays: full journeys that join or create (about 6 emails)
 *   b     = tests tagged @journey-b, Thursdays: resume, building code, code lock (about 3 emails)
 * Default: all three.
 */
const groups = (process.env.QA_GROUPS || 'daily,a,b').split(',').map((g) => g.trim());
const skipTags = ['@setup', '@explore', ...(groups.includes('a') ? [] : ['@journey-a']), ...(groups.includes('b') ? [] : ['@journey-b'])];
const journeyOnly = groups.includes('daily') ? undefined : new RegExp(groups.filter((g) => g !== 'daily').map((g) => `@journey-${g}`).join('|') || '^$');

/**
 * Every test title starts with its ID from the "KEYS Release 1 · Test Cases"
 * workbook (e.g. "ONB-015"), so results can be matched back to the Sheet.
 *
 * Tests tagged @cross-browser also run in Firefox and Safari's engine (WebKit).
 * Everything else runs in Chrome's engine only, to keep nightly runs short.
 */
export default defineConfig({
  testDir: './tests',
  // Sign-ups wait their turn and code emails can take a few minutes: allow 5 minutes per test.
  timeout: 300_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  // One test at a time: KEYS limits sign-ups per few minutes, and sign-ups are spaced out (helpers/auth.ts).
  workers: 1,
  // No retries: a retry signs up more accounts and creates more communities on dev,
  // and every failure is logged with the screen, so flaky ones are easy to spot.
  retries: 0,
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
      // Nightly runs everything except one-off @setup and on-demand @explore tests.
      // RUN_MODE=setup or RUN_MODE=explore runs only those.
      grep: mode === 'nightly' ? journeyOnly : new RegExp(`@${mode}`),
      grepInvert: mode === 'nightly' ? new RegExp(skipTags.join('|')) : undefined,
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, grep: mode === 'nightly' && groups.includes('daily') ? /@cross-browser/ : /^$/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, grep: mode === 'nightly' && groups.includes('daily') ? /@cross-browser/ : /^$/ },
  ],
});
