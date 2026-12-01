/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Synapse vector memory
 * @licence   Proprietary — internal use only
 * @created   2026-11-03
 *
 * Where a failed test's fingerprint may be stored (tests/core/base.test.ts's failure ingest).
 *
 * The ingest ran with no `--tenant`, so a tenant run's failure — its URLs, form values and
 * assertion text — was aimed at the CONTROL plane, the platform's shared store that no client's data
 * may enter (isolation design §5). It failed only because the suite's environment had no control
 * URL, and nobody could see that it failed. A tenant run now stores its failure in that tenant's
 * own store, and nowhere when the tenant has none.
 */
import { resolveConnection } from './credentials';
import { loadPgRouter } from './routing-pg';

/**
 * The `memory-ingest.cjs` arguments that aim a failure at the right store, or null when it has
 * nowhere to go. A plain run (no tenant) is the platform's own suite: the control plane, as before.
 */
export function failureIngestArgs(tenantId: string | null | undefined): string[] | null {
  if (!tenantId) return [];
  try {
    resolveConnection(`tenant:${tenantId}`, loadPgRouter().config);
  } catch {
    return null; // no store of its own (or not registered): never the control plane instead
  }
  return ['--tenant', tenantId];
}
