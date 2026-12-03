/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Synapse vector memory
 * @licence   Proprietary — internal use only
 * @created   2026-07-27
 *
 * PgVectorStoreRouter — the sole memory router as of pgvector migration
 * Phase I's hard-replace cleanup (see
 * docs/improvements/synapse-pgvector-implementation-plan-2026-07-26.md and
 * the isolation design's §6, synapse-pgvector-multitenant-isolation-design-2026-07-26.md,
 * and docs/adr/0009-pgvector-hard-replace.md). Replaced `routing.ts`'s
 * `VectorStoreRouter` (Pinecone), deleted in that same cleanup.
 *
 * Resolves (kind, env, tenant) → one or more `PgRouteTarget`s using
 * `config/memory/routing.pgvector.json`.
 *
 * The one behavioural difference from the old `VectorStoreRouter` that
 * mattered: `targetsFor()` here can return TWO targets for the same kind
 * when a tenant is given and inherits the control plane — the tenant's own
 * connection AND the shared control connection — because in the pgvector
 * model, global content lives only in `synapse_control` and tenant-private
 * content only in that tenant's database (isolation design §5), so both must
 * be queried and merged. Pinecone's model queried a single project's
 * index/namespace, so it never had this fan-out.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPgRoutingConfigShape } from './routing-schema';
import type {
  Env,
  PgIndexLayout,
  PgRouteTarget,
  PgRoutingConfig,
  RecordKind,
  RouteContext,
} from './schema';

export class PgVectorStoreRouter {
  constructor(private readonly cfg: PgRoutingConfig) {
    this.validate();
  }

  get config(): PgRoutingConfig {
    return this.cfg;
  }

  /**
   * Resolve the PRIMARY target for one kind — the tenant's own connection, or
   * `'control'` when no tenant is given (isolation design §6's
   * `connectionFor()`). Mirrors `VectorStoreRouter.resolve()`'s single-target
   * contract; use `targetsFor()` to also include the control-plane fan-out
   * for a tenant with `inheritsControlPlane`.
   */
  resolve(ctx: RouteContext): PgRouteTarget {
    const layout = this.layoutFor(ctx.tenant);
    for (const entry of layout) {
      for (const [ns, kinds] of Object.entries(entry.namespaces)) {
        if (kinds.includes(ctx.kind)) {
          return this.targetFor(ctx.tenant, entry.table, this.applyEnvPrefix(ns, ctx.env));
        }
      }
    }
    throw new Error(
      `[memory:routing-pg] No route for kind="${ctx.kind}". Check ` +
        'config/memory/routing.pgvector.json — every kind must be assigned to a namespace.',
    );
  }

  /**
   * Deduped list of every `PgRouteTarget` for a set of kinds. Fans out across
   * BOTH the tenant's own connection AND the control connection when
   * `inheritsControlPlane` is true (isolation design §5/§6) — see the module
   * header for why this differs from `VectorStoreRouter.targetsFor()`.
   */
  targetsFor(opts: { kinds: RecordKind[]; env?: Env; tenant?: string }): PgRouteTarget[] {
    const seen = new Set<string>();
    const out: PgRouteTarget[] = [];
    const push = (t: PgRouteTarget): void => {
      const key = `${t.connection}::${t.table}::${t.namespace}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(t);
    };

    const layout = this.layoutFor(opts.tenant);
    for (const kind of opts.kinds) {
      for (const entry of layout) {
        for (const [ns, kinds] of Object.entries(entry.namespaces)) {
          if (!kinds.includes(kind)) continue;
          const namespace = this.applyEnvPrefix(ns, opts.env);
          push(this.targetFor(opts.tenant, entry.table, namespace));
          if (opts.tenant && this.inheritsControlPlane(opts.tenant)) {
            push({ connection: 'control', table: entry.table, namespace, tenantId: null });
          }
        }
      }
    }
    return out;
  }

  /** Every unique (connection, table) declared by the active layout — for
   * bootstrap/`ensureSchema` fan-out (the pgvector analog of `allIndexes`). */
  allTables(tenant?: string): Array<{ connection: string; table: string }> {
    const layout = this.layoutFor(tenant);
    const connection = tenant ? `tenant:${tenant}` : 'control';
    const seen = new Set<string>();
    const out: Array<{ connection: string; table: string }> = [];
    for (const entry of layout) {
      const key = `${connection}::${entry.table}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ connection, table: entry.table });
    }
    return out;
  }

  /** Flat list of every (table, namespace) declared — for stats/migration,
   * mirroring `VectorStoreRouter.allNamespaces()`. */
  allNamespaces(
    env?: Env,
    tenant?: string,
  ): Array<{ table: string; namespace: string; kinds: RecordKind[] }> {
    const layout = this.layoutFor(tenant);
    const out: Array<{ table: string; namespace: string; kinds: RecordKind[] }> = [];
    for (const entry of layout) {
      for (const [ns, kinds] of Object.entries(entry.namespaces)) {
        out.push({ table: entry.table, namespace: this.applyEnvPrefix(ns, env), kinds });
      }
    }
    return out;
  }

  /** Sanity checks — throws if config is internally inconsistent. */
  validate(): void {
    const seenTables = new Set<string>();
    for (const entry of this.cfg.layout) {
      if (seenTables.has(entry.table)) {
        throw new Error(`[memory:routing-pg] Duplicate table name in layout: "${entry.table}".`);
      }
      seenTables.add(entry.table);
    }
    if (this.cfg.tenants) {
      for (const name of Object.keys(this.cfg.tenants)) {
        if (name.startsWith('_')) continue;
        if (name.includes(':')) {
          throw new Error(
            `[memory:routing-pg] tenant id "${name}" must not contain ":" — it collides with the ` +
              `"tenant:<id>" connection-name convention.`,
          );
        }
      }
    }
  }

  private applyEnvPrefix(ns: string, env?: Env): string {
    return this.cfg.envIsolation && env ? `${env}:${ns}` : ns;
  }

  private layoutFor(tenant?: string): PgIndexLayout[] {
    if (tenant && !tenant.startsWith('_') && this.cfg.tenants?.[tenant]?.layout) {
      return this.cfg.tenants[tenant].layout as PgIndexLayout[];
    }
    return this.cfg.layout;
  }

  private inheritsControlPlane(tenant: string): boolean {
    if (tenant.startsWith('_')) return true;
    return this.cfg.tenants?.[tenant]?.inheritsControlPlane ?? true;
  }

  private targetFor(tenant: string | undefined, table: string, namespace: string): PgRouteTarget {
    if (!tenant) return { connection: 'control', table, namespace, tenantId: null };
    // Reserved/template keys (leading underscore) are never real tenants — same
    // convention as VectorStoreRouter.projectFor().
    const entry = tenant.startsWith('_') ? undefined : this.cfg.tenants?.[tenant];
    if (entry) return { connection: `tenant:${tenant}`, table, namespace, tenantId: tenant };
    // Cross-tenant isolation invariant (isolation design §9 test 4): an UNKNOWN
    // tenant must never fall back to the control connection — a typo'd tenant
    // id would silently route that tenant's reads AND writes into shared
    // space. Fail loudly instead, exactly like VectorStoreRouter.projectFor().
    throw new Error(
      `[memory:routing-pg] Unknown tenant "${tenant}" — no entry in ` +
        'config/memory/routing.pgvector.json tenants{}. Register the tenant (npm run tenant:add) ' +
        'or omit the tenant argument for shared/control content; unknown tenants never fall back ' +
        'to the control connection.',
    );
  }
}

/** Resolve the pgvector routing config from disk (shape-checked — see
 * routing-schema.ts's `assertPgRoutingConfigShape`). Unlike Pinecone's
 * tier-selected `loadRoutingConfig`, there is only one file — the plan's
 * decision is a hard replace with no dual-backend flag. */
export function loadPgRoutingConfig(): PgRoutingConfig {
  const repoRoot = join(__dirname, '..', '..');
  const path = join(repoRoot, 'config', 'memory', 'routing.pgvector.json');
  const raw = readFileSync(path, 'utf8');
  return assertPgRoutingConfigShape(JSON.parse(raw), path);
}

let cachedPgRouter: PgVectorStoreRouter | null = null;

export function loadPgRouter(): PgVectorStoreRouter {
  if (cachedPgRouter) return cachedPgRouter;
  cachedPgRouter = new PgVectorStoreRouter(loadPgRoutingConfig());
  return cachedPgRouter;
}

/** Reset the singleton — test-only. */
export function _resetPgRouterForTests(): void {
  cachedPgRouter = null;
}
