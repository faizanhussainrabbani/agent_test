/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-04-15
 * @updated   2026-11-13
 */

import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_PERSONA, storageStatePathFor } from './src/support/tenant-context';
import { loadConfig } from './tests/core/config-loader';

// Load secrets from .env before the config resolves
dotenv.config({ path: path.resolve(__dirname, '.env') });

const appConfig = loadConfig();

// ── Multi-tenant projects (Phase C — analysis §4.3) ───────────────────────────
// One Playwright project per registered tenant (config/tenants/*.json), derived dynamically so
// `npm run tenant:add` never has to edit this file. A tenant run is:
//     TENANT=<id> npx playwright test --project=<id>
// TENANT drives per-tenant Allure segregation (§8.3) and src/support/global-setup.ts (which is a
// no-op without it — plain runs behave exactly as before).
const TENANTS_DIR = path.resolve(__dirname, 'config', 'tenants');
function registeredTenantIds(): string[] {
  try {
    return fs
      .readdirSync(TENANTS_DIR)
      .filter((name) => name.endsWith('.json') && name !== 'tenant.schema.json')
      .map((name) => name.replace(/\.json$/, ''))
      .sort();
  } catch {
    return [];
  }
}
const tenantIds = registeredTenantIds();
const activeTenant = process.env.TENANT?.trim() || null;

// ── Per-persona signed-in state (brief §23) ──────────────────────────────────
// A tenant's login flow saves browser state to playwright/.auth/<tenant>-<persona>.json (the path
// `Persona.storageStatePath` names). Wiring it here is what makes a persona actually change who the
// tests are; without it, `PERSONA=admin` selected credentials that nothing consumed.
//
// CONDITIONAL ON THE FILE EXISTING, deliberately. Playwright throws at startup if `storageState`
// points at a missing file, so an unconditional setting would break every tenant that has not yet
// authored a login flow — which today is all of them. Absent file ⇒ the project simply starts
// signed out, exactly as before.
//
// The file is git-ignored (`/playwright/.auth/`) because it holds live session cookies.
// The path comes from `storageStatePathFor` rather than being rebuilt here: the persona's
// `storageStatePath` and the project's `storageState` MUST name the same file, and two independent
// constructions of the same convention is precisely how they would silently stop agreeing.
const activePersona = process.env.PERSONA?.trim() || DEFAULT_PERSONA;
function storageStateFor(tenantId: string): { storageState?: string } {
  const candidate = path.resolve(__dirname, storageStatePathFor(tenantId, activePersona));
  return fs.existsSync(candidate) ? { storageState: candidate } : {};
}
// ── What counts as a test file ────────────────────────────────────────────────
// A WHITELIST, not a blacklist. `testMatch` encodes the framework's own naming rule
// (.cursor/rules/framework-naming-conventions.mdc: specs are `*.e2e.spec.ts`), so every
// other layer under `testDir` — core/, page-objects/, components/, helpers/, data/ — is
// excluded by construction rather than by remembering to extend an ignore list.
//
// This MUST be a top-level `testMatch` and MUST NOT be restated per project. Playwright
// resolves both `testMatch` and `testIgnore` with `takeFirst(project.X, config.X, default)`
// (node_modules/playwright/lib/common/index.js:654-655) — a project that declares its own
// value REPLACES the top-level one instead of merging with it. That is precisely the defect
// this replaces: the `chromium` project below declares `testIgnore` to stop tenant slices
// running twice, which silently discarded the top-level `['**/core/**', …]` layer blacklist.
// `tests/core/base.test.ts` then matched Playwright's default testMatch (`**/*.@(spec|test).…`),
// was collected as a test file by `chromium`, and — because the runner's import check unions
// the collected files of ALL projects — every spec in every project failed to load with
// `test file "<spec>" should not import test file "core/base.test.ts"`, collecting 0 tests.
const TEST_MATCH = '**/*.e2e.spec.ts';

// Frozen reference artefacts for `npm run golden:check` — byte-comparison inputs, not tests.
// They live under `testDir` and are named `*.e2e.spec.ts`, so only this ignore keeps them out.
// Every project's `testIgnore` must spread this in; see the note above on takeFirst semantics.
const SHARED_TEST_IGNORE = ['**/golden/**'];

/**
 * Playwright configuration.
 * All values are derived from `AppConfig` so that one env change reshapes the run.
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  testMatch: TEST_MATCH,
  testIgnore: SHARED_TEST_IGNORE,

  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : 1,

  timeout: 60_000,
  expect: { timeout: appConfig.timeouts.expectMs },

  // §8.2 capability hooks — both drivers are no-ops when TENANT is unset.
  globalSetup: './src/support/global-setup.ts',
  globalTeardown: './src/support/global-teardown.ts',

  reporter: [
    ['list'],
    // Not in a platform run (QTM_SKIP_HTML_REPORT, set by orchestrator/test_execution.py): the
    // platform reads junit and Allure, and on Azure Files this reporter's chmod fails with EPERM
    // after every failing run, burying the real errors (TCF OMS, 2026-11-05).
    ...(process.env.QTM_SKIP_HTML_REPORT === '1'
      ? []
      : [['html', { open: 'never', outputFolder: 'playwright-report' }] as const]),
    [
      'allure-playwright',
      {
        detail: true,
        suiteTitle: true,
        // §8.3: results segregated at write time — two tenants never share a results dir.
        // Reports: npm run allure:tenant -- <id>.
        resultsDir: activeTenant ? `allure-results/${activeTenant}` : 'allure-results',
        environmentInfo: {
          appName: appConfig.app.name,
          env: appConfig.env,
          baseUrl: appConfig.app.baseUrl,
          node_version: process.version,
        },
      },
    ],
    ['junit', { outputFile: 'test-results/junit.xml' }],
  ],

  use: {
    baseURL: appConfig.app.baseUrl,
    actionTimeout: appConfig.timeouts.actionMs,
    navigationTimeout: appConfig.timeouts.navigationMs,
    trace: appConfig.features.traceOnRetry ? 'on-first-retry' : 'off',
    screenshot: 'only-on-failure',
    video: appConfig.features.videoOnRetry ? 'on-first-retry' : 'off',
    testIdAttribute: 'data-testid',
    // IR-015. Off unless this project's config/env/<env>.json says otherwise. A platform that
    // walked every target with verification disabled would be unable to tell a customer's private
    // CA from somebody sitting in the middle of the connection, so the decision is per project and
    // written down rather than global and convenient.
    ignoreHTTPSErrors: appConfig.app.allowInsecureTls ?? false,
  },

  projects: [
    {
      name: 'chromium',
      // Tenant slices run only under their own project below — without this ignore, a plain
      // `npx playwright test` would run every tenant's specs a second time under chromium.
      // SHARED_TEST_IGNORE must be spread in explicitly: declaring `testIgnore` here REPLACES
      // the top-level value rather than merging with it.
      testIgnore: [...SHARED_TEST_IGNORE, ...tenantIds.map((id) => `**/e2e/${id}/**`)],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    // One project per registered tenant (§4.3): `npx playwright test --project=<id>` runs that
    // tenant's slice only, with per-tenant Allure results when TENANT=<id> is also set.
    ...tenantIds.map((id) => ({
      name: id,
      testDir: `./tests/e2e/${id}`,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        ...storageStateFor(id),
      },
    })),
    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },
    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },
    // {
    //   name: 'mobile-chrome',
    //   use: { ...devices['Pixel 7'] },
    // },
  ],
});
