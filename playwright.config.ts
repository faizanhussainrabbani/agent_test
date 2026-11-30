import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// BASE_URL and the sign-in accounts come from the environment, or from a local .env (see
// .env.example); values are never printed.
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch {
  // No .env: the environment holds them, or the scripts report the missing BASE_URL themselves.
}

export default defineConfig({
  testDir: './tests/e2e',
  // Only specs are tests: a helper named *.test.ts under tests/e2e is not collected.
  testMatch: '**/*.e2e.spec.ts',
  // A test.only left in a spec fails a CI run instead of quietly running one test.
  forbidOnly: !!process.env.CI,
  // Keeps a saved session while it is young and its sign-in is unchanged, else removes it (global-setup.ts).
  globalSetup: './tests/support/global-setup.ts',
  // Tests are independent of each other, so they may run side by side.
  fullyParallel: true,
  // Fewer parallel browsers for a slow site (TEST_WORKERS in .env); unset or not a number: Playwright's default.
  workers: Number(process.env.TEST_WORKERS) || undefined,
  retries: 0,
  // Playwright's 30 s default timed out page loads of a slow site under parallel workers (11 Nov).
  timeout: 60_000,
  // Playwright's 5 s default failed on pages that render slowly under parallel workers (11 Nov).
  expect: { timeout: 10_000 },
  // allure-results/ holds the Allure results: severity and feature labels come from each test's tags.
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['./scripts/allure-reporter.cjs', { resultsDir: 'allure-results' }],
    // CI systems (Azure DevOps, GitHub, Jenkins) read JUnit XML to show test results.
    ['junit', { outputFile: 'test-results/junit.xml' }],
  ],
  use: {
    baseURL: process.env.BASE_URL,
    // Only for a site whose certificate is not trusted (self-signed); see .env.example.
    ignoreHTTPSErrors: process.env.IGNORE_HTTPS_ERRORS === 'true',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    // A trace records what was typed, passwords included: keep trace files to yourself.
    trace: 'retain-on-failure',
  },
  // The window size the benchmark workspace's tests ran at.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
});
