/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/capabilities/registry.ts — the CapabilityRegistry (analysis §8.2).
 *
 * Iterates the `capabilities{}` block of a tenant's registry entry: key present → config is
 * validated and the module's hooks run for that tenant; key absent → the capability never loads.
 * A tenant with `"capabilities": {}` costs nothing anywhere.
 *
 * Adding a capability = one module implementing TenantCapability + one entry in CAPABILITIES +
 * its schema block in config/tenants/tenant.schema.json. Nothing else changes.
 */

import type { Page } from '@playwright/test';

import { logger } from '../logger';
import { resolveTenantContext, type TenantContext } from '../tenant-context';
import { blastRadiusCapability } from './blast-radius';
import { mfaCapability } from './mfa';
import { networkResilienceCapability } from './network-resilience';
import { s3TestDataCapability } from './s3-test-data';
import type { TenantCapability } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CAPABILITIES: Record<string, TenantCapability<any>> = {
  [blastRadiusCapability.name]: blastRadiusCapability,
  [mfaCapability.name]: mfaCapability,
  [s3TestDataCapability.name]: s3TestDataCapability,
  [networkResilienceCapability.name]: networkResilienceCapability,
};

export interface EnabledCapability {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  capability: TenantCapability<any>;
  cfg: unknown;
}

/**
 * Resolve + validate the tenant's enabled capabilities. Throws on an unknown key or invalid
 * config — bad capability config must fail at load time (onboarding / suite start), never
 * mid-walk (§8.4).
 */
export function enabledCapabilities(ctx: TenantContext): EnabledCapability[] {
  const enabled: EnabledCapability[] = [];
  for (const [key, cfg] of Object.entries(ctx.capabilities)) {
    const capability = CAPABILITIES[key];
    if (!capability) {
      throw new Error(
        `[capabilities] Tenant "${ctx.tenantId}" declares unknown capability "${key}". ` +
          `Known: ${Object.keys(CAPABILITIES).join(', ')}.`,
      );
    }
    const errors = capability.validate(cfg, ctx);
    if (errors.length) {
      throw new Error(
        `[capabilities] Tenant "${ctx.tenantId}" has invalid "${key}" config:\n  - ${errors.join('\n  - ')}`,
      );
    }
    enabled.push({ capability, cfg });
  }
  return enabled;
}

/**
 * Tear down a specific set of capabilities, never letting one failure hide another.
 *
 * Reverse order, because setup order is dependency order: if B was set up after A it may depend on
 * A, so A must outlive it. Each teardown gets its own try/catch — a capability that throws on the
 * way down must not stop the remaining ones from releasing whatever they hold, which is precisely
 * how a failed run leaks fixtures into the next one.
 */
async function teardownEach(
  ctx: TenantContext,
  entries: readonly EnabledCapability[],
): Promise<Error[]> {
  const failures: Error[] = [];
  for (const { capability, cfg } of [...entries].reverse()) {
    if (!capability.teardown) continue;
    logger.for(ctx.tenantId).info(`[capabilities] teardown: ${capability.name}`);
    try {
      await capability.teardown(ctx, cfg);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      logger.for(ctx.tenantId).warn('[capabilities] teardown failed', {
        capability: capability.name,
        error: error.message,
      });
      failures.push(error);
    }
  }
  return failures;
}

/**
 * Global-setup phase: run every enabled capability's setup() hook, rolling back on failure.
 *
 * The rollback is the point. Playwright does NOT run globalTeardown when globalSetup throws, so
 * without it a capability failing halfway leaves every capability BEFORE it fully set up and
 * nothing to undo them — the brief's §16 Case 2 (fixtures downloaded, execution never starts) and
 * Case 3 (auth failure) both have that shape, and both leave files in `data/<tenant>/`.
 *
 * The original setup error is what propagates. A failure while rolling back is logged and
 * swallowed, because surfacing it instead would replace the reason the run failed with a
 * consequence of that reason — the most misleading error a run can end on.
 */
export async function setupCapabilities(ctx: TenantContext): Promise<void> {
  await setupEach(ctx, enabledCapabilities(ctx));
}

async function setupEach(ctx: TenantContext, entries: readonly EnabledCapability[]): Promise<void> {
  const completed: EnabledCapability[] = [];
  for (const entry of entries) {
    const { capability, cfg } = entry;
    if (!capability.setup) continue;
    logger.for(ctx.tenantId).info(`[capabilities] setup: ${capability.name}`);
    try {
      await capability.setup(ctx, cfg);
    } catch (err) {
      logger.for(ctx.tenantId).error('[capabilities] setup failed — rolling back', {
        capability: capability.name,
        rollingBack: completed.map((e) => e.capability.name),
        error: err instanceof Error ? err.message : String(err),
      });
      await teardownEach(ctx, completed);
      throw err;
    }
    completed.push(entry);
  }
}

/** Per-page phase: install every enabled capability's wire() hook on a page. */
export async function wireCapabilities(page: Page, ctx: TenantContext): Promise<void> {
  for (const { capability, cfg } of enabledCapabilities(ctx)) {
    if (!capability.wire) continue;
    await capability.wire(page, ctx, cfg);
  }
}

/**
 * Per-page phase for a TENANT run, resolved from the environment. No-op on a plain run.
 *
 * Exists so `tests/core/base.test.ts` can wire a page without reading env or knowing what a
 * TenantContext is — the same no-op-without-TENANT contract global-setup.ts has, kept in the same
 * layer as the rest of the tenant machinery.
 */
export async function wireActiveTenantCapabilities(page: Page): Promise<void> {
  const tenantId = process.env.TENANT?.trim();
  if (!tenantId) return;
  await wireCapabilities(page, resolveTenantContext(tenantId));
}

/**
 * Global-teardown phase: run every enabled capability's teardown() hook.
 *
 * Every capability is attempted even if an earlier one throws; the failures are reported together
 * at the end. Previously the first throw abandoned the loop, so one capability's bad teardown
 * silently skipped every capability after it.
 */
export async function teardownCapabilities(ctx: TenantContext): Promise<void> {
  const failures = await teardownEach(ctx, enabledCapabilities(ctx));
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) {
    throw new AggregateError(
      failures,
      `[capabilities] ${failures.length} teardown hooks failed for tenant "${ctx.tenantId}".`,
    );
  }
}

/**
 * Test seam — same `_…ForTests` convention as `_resetPoolsForTests` (src/memory/pg.ts).
 *
 * Only `s3TestData` ships a setup() hook, so rollback across MULTIPLE capabilities cannot be
 * exercised through the public entry points: `enabledCapabilities` resolves names against the real
 * CAPABILITIES table. Injecting the resolved list is what lets the ordering and rollback guarantees
 * be tested rather than merely reviewed — which is the entire reason they were wrong before.
 */
export const _lifecycleForTests = { setupEach, teardownEach };
