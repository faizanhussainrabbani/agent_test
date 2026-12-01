/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-08-20
 */

/**
 * tests/core/execution-context.ts — what one test execution knows about itself (analysis §14).
 *
 * Two problems, one object.
 *
 * **1. The configuration layers never met.** Layer 2 (`TenantContext` — the tenant registry and its
 * resolved env references) and Layer 3 (`AppConfig` — the application under test) were separate
 * objects with no precedence relationship, resolved by different modules, and a spec was handed
 * only the second. So "which tenant am I?" had no answer at the point where it matters.
 *
 * **2. There was no execution identity at all.** No `executionId` existed in either language, so
 * nothing could correlate a log line, an artefact and a cleanup action back to the one execution
 * that produced them — the identity the brief's §14/§15 assume when they talk about per-execution
 * workspaces and concurrency.
 *
 * `ExecutionContext` is the merge point and the identity. It lives in `tests/core/` rather than
 * `src/support/` deliberately: it depends on BOTH layers, and core→support is the dependency
 * direction that already exists (and that the package build re-roots). Putting it in `support/`
 * would invert that and make the support layer depend on the test layer.
 *
 * **No-op on a plain run.** With `TENANT` unset, `tenantId` and `tenant` are null and everything
 * behaves exactly as before — plain `npx playwright test` and `npm run test:demo` are untouched.
 */

import {
  DEFAULT_PERSONA,
  registerActiveTenantSecrets,
  resolveTenantContext,
} from '../../src/support/tenant-context';
import type { Persona, TenantContext } from '../../src/support/tenant-context';
import { AppConfig, loadConfig } from './config-loader';

export interface ExecutionContext {
  /**
   * Identifies THIS execution of THIS test, including its retry.
   *
   * Deterministic rather than random: a random id cannot be traced back to the test that produced
   * it, which defeats the purpose. Retry is part of it because attempt 2 is a different execution
   * from attempt 1 — they produce different artefacts and must not be correlated together.
   */
  executionId: string;
  /** The active tenant, or null on a plain (non-TENANT) run. */
  tenantId: string | null;
  /** Layer 3 — the application under test. Always present. */
  config: AppConfig;
  /** Layer 2 — tenant registry + resolved env references. Null on a plain run. */
  tenant: TenantContext | null;
  /**
   * Which login identity this execution runs as (brief §23), selected by the `PERSONA` env var the
   * same way `TENANT` selects the tenant. Null on a plain run, or when the requested persona is not
   * declared.
   *
   * Credentials and a storage-state path — never a login. A tenant's own login page object reads
   * this; the framework has no business knowing that tenant's selectors.
   */
  persona: Persona | null;
}

/** Filesystem- and log-safe: ids end up in paths and JSON keys. */
function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'unknown'
  );
}

export interface ExecutionIdentity {
  /** Playwright's stable per-test id (`testInfo.testId`). */
  testId: string;
  /** Attempt number; 0 is the first run. */
  retry: number;
  /** The account this test runs as — the `persona` fixture. Falls back to `PERSONA`, then `default`. */
  persona?: string;
}

/**
 * Resolve the context for one execution.
 *
 * Layer 3 is loaded for the tenant's OWN environment when there is a tenant — `loadConfig(env)`
 * rather than the ambient `loadConfig()` — which is the actual merge: the tenant's registry decides
 * which application config applies, instead of both being read from process-global state and hoped
 * to agree.
 *
 * Degrades rather than throws. An unregistered tenant, or one whose base URL is unset, yields a
 * context with `tenant: null` and the ambient config: a test must fail on its own assertions, not
 * on context assembly, and `resolveTenantContext` throws for reasons that have nothing to do with
 * the test being run.
 */
export function resolveExecutionContext(identity: ExecutionIdentity): ExecutionContext {
  const tenantId = registerActiveTenantSecrets();

  let tenant: TenantContext | null = null;
  if (tenantId) {
    try {
      tenant = resolveTenantContext(tenantId);
    } catch {
      tenant = null;
    }
  }

  // The tenant's first declared environment names its Layer 3 file; fall back to ambient ENV.
  const envName = tenant?.app.envs?.[0];
  const config = loadConfig(envName);

  // The spec's `persona` (test.use) selects the login identity; PERSONA is the whole-run default,
  // exactly as TENANT selects the tenant. An unknown name resolves to null rather than silently
  // falling back to `default`: quietly running an authorisation test as the wrong user is the one
  // outcome worse than failing to run it.
  const personaName = identity.persona?.trim() || process.env.PERSONA?.trim() || DEFAULT_PERSONA;
  const persona = tenant?.persona(personaName) ?? null;

  return {
    executionId: [
      slugify(tenantId ?? 'default'),
      slugify(personaName),
      identity.testId,
      `try${identity.retry}`,
    ].join('-'),
    tenantId,
    config,
    tenant,
    persona,
  };
}
