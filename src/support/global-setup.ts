/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/global-setup.ts — multi-tenant global setup driver (analysis §8.2).
 *
 * Thin driver: resolve the TenantContext, then run
 * every enabled capability's setup() hook (e.g. s3TestData downloads fixtures). Zero ambient
 * process.env reads for tenant data — everything flows through TenantContext (§8.4 rules 1, 4).
 *
 * NO-OP when TENANT is unset: single-tenant/demo runs (`npm run test:demo`, plain
 * `npx playwright test`) behave exactly as before Phase C. A tenant run is:
 *     TENANT=<id> npx playwright test --project=<id>
 *
 * Signing in deliberately does NOT live here: login selectors are tenant-specific page-object work,
 * authored once per tenant as `tests/page-objects/<tenant>/sign-in.page.ts` (`signIn(page,
 * persona)`, which calls capabilities/mfa.ts generateOtp for an account with MFA). A spec selects
 * its account with `test.use(account(persona, signIn))`, and tests/core/sessions.ts signs each account
 * in once, lazily, saving its state to playwright/.auth/<tenant>-<persona>.json. Nothing here signs
 * in up front: that would sign in accounts a run never uses, and lock out ones with a login limit.
 */

import { logger } from './logger';
import { setupCapabilities } from './capabilities/registry';
import { resolveTenantContext } from './tenant-context';

export default async function globalSetup(): Promise<void> {
  const tenantId = process.env.TENANT?.trim();
  if (!tenantId) return; // not a tenant run — nothing to do

  const ctx = resolveTenantContext(tenantId);
  logger.for(tenantId).info('[global-setup] tenant run starting', {
    displayName: ctx.displayName,
    capabilities: Object.keys(ctx.capabilities),
  });
  await setupCapabilities(ctx);
}
