/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Synapse vector memory
 * @licence   Proprietary — internal use only
 * @created   2026-05-20
 * @updated   2026-11-06
 *
 * Per-connection credentials resolver — connection-string resolution for the
 * pgvector store (isolation design §4,
 * docs/improvements/synapse-pgvector-multitenant-isolation-design-2026-07-26.md).
 *
 * Originally implemented directly in `src/memory/pg.ts` (pgvector migration
 * Phase C, before this file had a pgvector-aware home for it); consolidated
 * here per the implementation plan's Phase D so both call sites — `pg.ts`
 * and `routing-pg.ts` — share one convention. `pg.ts` re-exports these names
 * unchanged so existing imports/tests keep working.
 *
 * This file previously also resolved Pinecone project API keys
 * (`resolveCredential`/`resolveAllCredentials`); pgvector migration Phase I
 * removed that half once no code path called it anymore (see
 * docs/adr/0009-pgvector-hard-replace.md).
 *
 * ── Deviation from the isolation design doc's env-var convention ───────────
 * §4 of the isolation design doc suggests `DATABASE_URL` for the
 * control-plane connection. That name is already load-bearing in this repo:
 * `orchestrator/db.py` / `orchestrator/main.py` read `DATABASE_URL` for the
 * ORCHESTRATOR's own application database (projects/runs/users) — reusing it
 * here would silently point one of the two systems at the wrong database.
 * `SYNAPSE_CONTROL_DATABASE_URL` is used for the control-plane connection
 * instead. The per-tenant convention (`SYNAPSE_TENANT_<ID>_DATABASE_URL`) is
 * unchanged from the design doc since nothing else in the repo claims it.
 */

import { CONTROL_READ_ENV } from './control-reader-pg';
import type { PgRoutingConfig } from './schema';

export interface ResolvedConnection {
  /** 'control' | 'tenant:<id>' — as passed in. */
  connection: string;
  /** The Postgres connection string. Treat as a secret — never log. */
  connectionString: string;
  /** The env-var name we read it from (safe to log). */
  envVarName: string;
}

/**
 * Convert a tenant id into the canonical name-derived env-var suffix.
 *
 *   normalizeTenantId("tenant-a")   === "TENANT_A"
 *   normalizeTenantId("team.qa.eu") === "TEAM_QA_EU"
 *
 * Rules:
 *   - uppercase
 *   - replace `-`, `.`, `/` with `_`
 *   - collapse runs of `_`
 *   - strip leading/trailing `_`
 */
export function normalizeTenantId(tenantId: string): string {
  return tenantId
    .toUpperCase()
    .replace(/[-./\s]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function tenantIdFromConnection(connection: string): string {
  if (!connection.startsWith('tenant:') || connection.length <= 'tenant:'.length) {
    throw new Error(
      `[memory:credentials] invalid connection "${connection}" — expected "control" or "tenant:<id>".`,
    );
  }
  return connection.slice('tenant:'.length);
}

/** The env-var name a connection's Postgres connection string is read from
 * (before any `connectionEnv` override declared in routing.pgvector.json). */
export function envVarForConnection(connection: string): string {
  if (connection === 'control') return 'SYNAPSE_CONTROL_DATABASE_URL';
  return `SYNAPSE_TENANT_${normalizeTenantId(tenantIdFromConnection(connection))}_DATABASE_URL`;
}

/**
 * Resolve the connection string for a connection name (`'control'` |
 * `'tenant:<id>'`).
 *
 *   1. `cfg.tenants[tenantId].connectionEnv` override, if `cfg` is given and
 *      the connection is a tenant connection.
 *   2. The derived env var (`envVarForConnection`).
 *   3. Throw — no fallback.
 *
 * `cfg` is optional so callers without a loaded `PgRoutingConfig` (e.g.
 * pg.ts's standalone tests) can still resolve via the derived convention.
 * There is no fallback connection — an unregistered or misconfigured tenant
 * must fail closed (isolation design §9 test 4), never silently share the
 * control connection or another tenant's.
 */
export function resolveConnection(connection: string, cfg?: PgRoutingConfig): ResolvedConnection {
  if (cfg && connection.startsWith('tenant:')) {
    const tenantId = tenantIdFromConnection(connection);
    const override = cfg.tenants?.[tenantId]?.connectionEnv;
    if (override) {
      const value = process.env[override];
      if (value && value.trim() !== '') {
        return { connection, connectionString: value, envVarName: override };
      }
      throw new Error(
        `[memory:credentials] connection="${connection}" declares connectionEnv="${override}" in ` +
          `config/memory/routing.pgvector.json, but ${override} is not set in the environment. ` +
          'Add it to your .env or export it before running memory:* commands.',
      );
    }
  }

  const envVarName = envVarForConnection(connection);
  const value = process.env[envVarName];
  if (value && value.trim() !== '') {
    return { connection, connectionString: value, envVarName };
  }
  // An agent session holds only the control plane's READ-ONLY role (control-reader-pg.ts): it may
  // read the shared knowledge, and Postgres refuses it any write. Not a second store, the same one.
  const reader = connection === 'control' ? process.env[CONTROL_READ_ENV] : undefined;
  if (reader && reader.trim() !== '') {
    return { connection, connectionString: reader, envVarName: CONTROL_READ_ENV };
  }

  throw new Error(
    `[memory:credentials] No connection string found for connection="${connection}". Set ` +
      `${envVarName} in .env — see the isolation design doc §4 (env-var convention) and §8 ` +
      '(tenant:add provisioning flow). There is no fallback: an unregistered tenant must fail ' +
      "closed, never silently open another tenant's (or control's) database.",
  );
}
