/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-04-15
 * @updated   2026-11-23
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { test as base, expect } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { failureIngestArgs } from '../../src/memory/failure-ingest';
import { wireActiveTenantCapabilities } from '../../src/support/capabilities/registry';
import { logger } from '../../src/support/logger';
import {
  DEFAULT_PERSONA,
  PLAIN_RUN,
  plainRunPersona,
  registerActiveTenantSecrets,
} from '../../src/support/tenant-context';
import type { Persona } from '../../src/support/tenant-context';
import { AppConfig, loadConfig } from './config-loader';
import { ExecutionContext, resolveExecutionContext } from './execution-context';
import { redactDeep } from './logger';
import { ensureSession, keepSessionForHealer, restoreSessionStorage, SignIn } from './sessions';

// Captured once at module load — all tests in one run share the same log directory.
const RUN_START = new Date();
const RUN_DATE = RUN_START.toISOString().slice(0, 10);
const RUN_TIME = RUN_START.toISOString().slice(11, 19).replace(/:/g, '-');

const FAIL_STATUSES: ReadonlyArray<string> = ['failed', 'timedOut', 'interrupted'];

/** Whether this worker has said its tenant's failures are not stored in memory (once is enough). */
let noStoreNoted = false;

/** A further account's browser in the same test (`as`), closed when the test ends. */
export interface AccountSession {
  page: Page;
  context: BrowserContext;
}

export interface TestOptions {
  /**
   * Which app account this test runs as (multi-account plan D5): `test.use({ persona: 'cashier' })`
   * on a describe. Defaults to `PERSONA`, then `default`. A spec never signs in itself.
   */
  persona: string;
  /** The tenant's `signIn`, from tests/page-objects/<tenant>/sign-in.page.ts. */
  signIn: SignIn | undefined;
}

export interface TestFixtures {
  config: AppConfig;
  /** Which tenant this is, which execution, and the merged config — see ./execution-context. */
  execution: ExecutionContext;
  /** A second account in the same test, signed in from its saved session (plan §9). */
  as: (persona: string) => Promise<AccountSession>;
  _autoLogger: void;
}

/**
 * The account a test asks for, and whose it is: the tenant's, from its registry; or, on a run with
 * no tenant (a project whose features are not themed), the platform's own key names in the run's
 * environment. The second is what lets every existing single-application project use saved
 * sessions without a tenant registry entry.
 */
function accountFor(
  execution: ExecutionContext,
  persona: string,
): { owner: string; account: Persona | undefined } {
  if (execution.tenant) {
    return { owner: execution.tenant.tenantId, account: execution.tenant.persona(persona) };
  }
  return { owner: PLAIN_RUN, account: plainRunPersona(persona) };
}

export const test = base.extend<TestOptions & TestFixtures>({
  persona: [process.env.PERSONA?.trim() || DEFAULT_PERSONA, { option: true }],
  signIn: [undefined, { option: true }],

  // eslint-disable-next-line no-empty-pattern
  config: async ({}, use) => {
    await use(loadConfig());
  },

  // The one fixture that can answer "which tenant am I, and which execution is this?". Before it,
  // the fixture surface was { config, _autoLogger } — a spec could not ask either question, and
  // `TenantContext` had no callers outside src/support/ at all.
  //
  // Not { auto: true }: a test that never asks pays nothing, and resolving it involves reading the
  // tenant registry and env file.
  execution: async ({ persona }, use, testInfo) => {
    await use(resolveExecutionContext({ testId: testInfo.testId, retry: testInfo.retry, persona }));
  },

  // Who the browser context is signed in as: the `persona`'s saved session, made on first use
  // (./sessions). Unchanged for a spec that predates accounts — `default` with no `signIn` — which
  // keeps whatever the project configured (playwright.config.ts).
  storageState: async (
    { persona, signIn, execution, browser, baseURL, ignoreHTTPSErrors },
    use,
    testInfo,
  ) => {
    if (persona === DEFAULT_PERSONA && !signIn) {
      await use(testInfo.project.use.storageState);
      return;
    }
    const { owner, account } = accountFor(execution, persona);
    if (!account && persona === DEFAULT_PERSONA) {
      await use(undefined); // a project with no login runs signed out, as it always has
      return;
    }
    if (!account) {
      // Never `default` instead: a test passing as the wrong user is worse than one that fails.
      throw new Error(`[sessions] ${owner} has no account "${persona}".`);
    }
    await use(
      await ensureSession({
        browser,
        tenantId: owner,
        persona: account,
        signIn,
        contextOptions: { baseURL, ignoreHTTPSErrors },
        onSignIn: (p) => logger.for(owner).info('[sessions] signed in', { persona: p.name }),
        workers: testInfo.config.workers,
      }),
    );
  },

  // sessionStorage is not part of a storageState, so a saved session's is put back here (./sessions).
  context: async ({ context, storageState }, use) => {
    if (typeof storageState === 'string') await restoreSessionStorage(context, storageState);
    await use(context);
  },

  as: async (
    { browser, execution, signIn, baseURL, ignoreHTTPSErrors, viewport },
    use,
    testInfo,
  ) => {
    const opened: BrowserContext[] = [];
    await use(async (name: string) => {
      const { owner, account } = accountFor(execution, name);
      if (!account) throw new Error(`[sessions] ${owner} has no account "${name}".`);
      const storageState = await ensureSession({
        browser,
        tenantId: owner,
        persona: account,
        signIn,
        contextOptions: { baseURL, ignoreHTTPSErrors },
        onSignIn: (p) => logger.for(owner).info('[sessions] signed in', { persona: p.name }),
        workers: testInfo.config.workers,
      });
      const context = await browser.newContext({
        baseURL,
        ignoreHTTPSErrors,
        viewport,
        storageState,
      });
      await restoreSessionStorage(context, storageState);
      opened.push(context);
      const page = await context.newPage();
      await wireActiveTenantCapabilities(page);
      return { page, context };
    });
    await Promise.all(opened.map((context) => context.close()));
  },

  // Install every enabled capability's wire() hook before the test body sees the page.
  //
  // This overrides `page` rather than adding an { auto: true } fixture ON PURPOSE. An auto fixture
  // that depends on `page` forces a browser page for EVERY test, including the API specs that
  // never open one. Overriding means the hooks run exactly when a test actually asks for a page.
  //
  // Without this, wire() was dead code — `wireCapabilities` had zero callers, so
  // `networkResilience` (whose only hook is wire) could never execute no matter how a tenant was
  // configured. No-op unless TENANT is set, so plain and demo runs are untouched.
  page: async ({ page, baseURL, persona }, use) => {
    await wireActiveTenantCapabilities(page);
    await use(page);
    // A platform run only (HEAL_SESSION_DIR): keep this account's signed-in session for a healer.
    await keepSessionForHealer(page, baseURL, persona);
  },

  // Runs automatically after every test. On failure writes a structured JSON log to
  // logs/<YYYY-MM-DD>/<HH-mm-ss>/<test-slug>--<status>.json for QA engineer triage.
  _autoLogger: [
    async ({ persona }, use, testInfo) => {
      await use();

      if (!FAIL_STATUSES.includes(testInfo.status ?? '')) return;

      const slug = testInfo.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80);

      // ADR-0008 Decision 2: every tenant-derived artefact stays under that tenant's own directory,
      // and `logs/<tenant>/` is named there explicitly. This wrote to a shared logs/<date>/<time>/
      // regardless of tenant, so one tenant's failure output — URLs, form values, assertion text
      // taken from their application — landed in the same tree as every other tenant's.
      // Registering the tenant's secrets first is what lets the entry below be masked; both are
      // no-ops on a plain run, which keeps the existing logs/<date>/<time>/ layout unchanged.
      const tenantId = registerActiveTenantSecrets();
      const logDir = tenantId
        ? path.resolve('logs', tenantId, RUN_DATE, RUN_TIME)
        : path.resolve('logs', RUN_DATE, RUN_TIME);
      fs.mkdirSync(logDir, { recursive: true });

      const entry = {
        timestamp: new Date().toISOString(),
        // The identity that makes this file correlatable. Without it a failure log could be tied
        // back to a test only by its title, which is neither unique across tenants nor stable
        // across retries — so "show me everything from that execution" had no answer.
        // The persona too, matching execution-context: the same test as two accounts is two
        // executions, and their failures must not be correlated as one.
        executionId: [tenantId ?? 'default', persona, testInfo.testId, `try${testInfo.retry}`].join(
          '-',
        ),
        tenantId,
        persona,
        status: testInfo.status,
        title: testInfo.title,
        titlePath: testInfo.titlePath,
        specFile: path.relative(process.cwd(), testInfo.file),
        line: testInfo.line,
        duration: `${testInfo.duration}ms`,
        retry: testInfo.retry,
        errors: (testInfo.errors ?? []).map((e) => ({
          message: e.message ?? '',
          stack: e.stack ?? '',
        })),
        attachments: testInfo.attachments.map((a) => ({
          name: a.name,
          contentType: a.contentType,
          path: a.path ?? null,
        })),
      };

      // A Playwright error message and stack routinely quote the values a test was working with —
      // a failed login assertion echoes the password it typed. This file is written straight to
      // disk, so it never passed through the logger's masking; `redactDeep` applies the same
      // registered-secret masking `emit()` gives every other log line.
      const logPath = path.join(logDir, `${slug}--${testInfo.status}.json`);
      fs.writeFileSync(logPath, JSON.stringify(redactDeep(entry), null, 2), 'utf-8');

      // Synapse memory: best-effort failure-fingerprint upsert. Runs detached so the
      // test runner never waits on the memory store. Suppress all output and errors —
      // this path must degrade-open and never affect test results. Opt out by setting
      // SYNAPSE_SKIP_FAILURE_INGEST=1.
      // A tenant run's failure goes to that tenant's own store and never the control plane; a
      // tenant with no store of its own keeps it as this file only, and says so once.
      // A run that opted out is told nothing: it asked for no ingest.
      const ingestArgs =
        process.env.SYNAPSE_SKIP_FAILURE_INGEST === '1' ? undefined : failureIngestArgs(tenantId);
      if (ingestArgs === null && !noStoreNoted) {
        noStoreNoted = true;
        logger.warn('failure not stored in memory: this tenant has no memory store of its own', {
          tenantId,
        });
      }
      if (ingestArgs) {
        try {
          const relLog = path.relative(process.cwd(), logPath);
          const ingestCli = path.resolve(process.cwd(), 'scripts', 'memory-ingest.cjs');
          if (fs.existsSync(ingestCli)) {
            const child = spawn(process.execPath, [ingestCli, ...ingestArgs, '--paths', relLog], {
              cwd: process.cwd(),
              detached: true,
              stdio: 'ignore',
              env: process.env,
            });
            child.on('error', () => {
              /* degrade-open: swallow */
            });
            child.unref();
          }
        } catch {
          /* degrade-open: never block test results on memory ingest */
        }
      }
    },
    { auto: true },
  ],
});

/**
 * What a spec passes to `test.use` to run as an account: `test.use(account('cashier', signIn))`.
 *
 * Not `test.use({ persona, signIn })`, which every doc said until 2026-11-05 and which can neither
 * type-check nor run: Playwright reads ANY function given to `test.use` as a fixture body, so
 * `signIn(page, persona)` was taken for a fixture depending on `page` and `persona`. Wrapped here in
 * a fixture that hands it over as a value, so no spec ever writes fixture syntax (TCF OMS: three
 * validation-fixer attempts, each guessing a different form).
 */
export function account(persona: string, signIn?: SignIn): Parameters<typeof test.use>[0] {
  return {
    persona,
    // eslint-disable-next-line no-empty-pattern -- a fixture body that needs no other fixture
    signIn: async ({}, use) => use(signIn),
  };
}

export { expect };
