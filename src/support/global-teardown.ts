/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/global-teardown.ts — multi-tenant global teardown driver (analysis §8.2).
 * Mirror of global-setup.ts: no-op without TENANT; otherwise runs every enabled capability's
 * teardown() hook (e.g. s3TestData empties data/<tenant>/ — local files only, never S3).
 */

import { teardownCapabilities } from './capabilities/registry';
import { resolveTenantContext } from './tenant-context';

export default async function globalTeardown(): Promise<void> {
  const tenantId = process.env.TENANT?.trim();
  if (!tenantId) return; // not a tenant run — nothing to do

  await teardownCapabilities(resolveTenantContext(tenantId));
}
