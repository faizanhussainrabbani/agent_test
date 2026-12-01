/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Synapse vector memory
 * @licence   Proprietary — internal use only
 * @created   2026-05-14
 * @updated   2026-10-16
 *
 * Central type definitions for the Synapse memory layer.
 *
 * Every read and write in `src/memory/` is shaped by these types. Originally
 * written to also cover Pinecone's Free/Paid/Enterprise tiers (ADR-0005);
 * pgvector migration Phase I removed those tier-specific shapes (`RouteTarget`,
 * `IndexLayout`, `TenantOverride`, `ProjectConfig`, `RoutingConfig`,
 * `SearchHit`/`SearchResponse`, `MemoryTier`) — see
 * docs/adr/0009-pgvector-hard-replace.md.
 */

export type RecordKind =
  | 'lesson'
  | 'review-issue'
  | 'playbook'
  | 'adr'
  | 'bug-report'
  | 'runbook'
  | 'article'
  | 'gherkin-scenario'
  | 'plan'
  | 'page-object-method'
  | 'selector-history'
  | 'failure-fingerprint';

export const ALL_KINDS: RecordKind[] = [
  'lesson',
  'review-issue',
  'playbook',
  'adr',
  'bug-report',
  'runbook',
  'article',
  'gherkin-scenario',
  'plan',
  'page-object-method',
  'selector-history',
  'failure-fingerprint',
];

export type AgentName =
  | 'playwright-planner'
  | 'page-object-author'
  | 'test-writer'
  | 'locator-healer'
  | 'test-reviewer'
  | 'framework-architect'
  | 'setup';

export type Severity = 'HIGH' | 'MEDIUM' | 'LOW';

/**
 * `Proposed` (C-07): a lesson an agent filed during a run, not yet activated. It becomes `Active`
 * when the job it came from reaches `completed` (the PR merged) — until then only the tenant that
 * filed it retrieves it, and no other tenant's digest or retrieval sees it.
 */
export type Status = 'Proposed' | 'Active' | 'Superseded' | 'Open' | 'Resolved' | 'Voided';

export type Env = 'dev' | 'qa' | 'staging' | 'prod';

export interface RouteContext {
  kind: RecordKind;
  env?: Env;
  tenant?: string;
}

/**
 * Metadata that travels alongside every vector. The `text` field is what
 * gets embedded; everything else is filterable.
 */
export interface RecordMetadata {
  kind: RecordKind;
  source_path: string;
  chunk_index: number;
  chunk_total: number;
  git_sha: string;
  updated_at: string;

  env?: Env;
  tenant?: string;

  agent?: AgentName;
  applies_to?: AgentName[];
  severity?: Severity;
  status?: Status;
  page?: string;
  scenario_slug?: string;
  feature_file?: string;
  tags?: string[];

  // Lesson lifecycle (C-07 / C-08). `lesson_key` is the stable identity a lesson carries across
  // re-filings — the record id is derived from it, not from the file path — and `content_sha` lets
  // an unchanged file skip the embedder. `provenance` is every (tenant, feature, job, PR) the
  // lesson was seen in; a re-ingest merges rather than replaces it.
  scope?: 'global' | 'tenant';
  lesson_key?: string;
  trigger_key?: string;
  provenance?: Array<Record<string, string | null>>;
  related?: string[];
  content_sha?: string;
}

/** A raw chunk record ready to embed and insert — `text` is the embed field. */
export interface IngestRecordInput extends RecordMetadata {
  id: string;
  text: string;
}

export interface RetrieveOptions {
  task: string;
  kinds?: RecordKind[];
  topK?: number;
  minScore?: number;
  env?: Env;
  tenant?: string;
  agent?: AgentName;
}

export interface RetrievedItem {
  id: string;
  score: number;
  text: string;
  metadata: Partial<RecordMetadata>;
  /** The pgvector connection this hit came from: `'control'` or `'tenant:<id>'`. */
  project: string;
  /** The Postgres table this hit came from (e.g. `synapse_knowledge`). */
  index: string;
  namespace: string;
  citation: string;
}

/** A pure chunker output — just the text + any per-chunk metadata overrides. */
export interface Chunk {
  text: string;
  metadata?: Partial<RecordMetadata>;
}

// ─────────────────────────────────────────────────────────────────────────
// pgvector types (isolation design §3/§4/§6 —
// docs/improvements/synapse-pgvector-multitenant-isolation-design-2026-07-26.md).
// The only routing/config shapes as of Phase I's hard-replace cleanup.
// ─────────────────────────────────────────────────────────────────────────

/**
 * Resolved pgvector routing target. `connection` selects a pool via
 * `src/memory/pg.ts`'s `getPoolFor()` (`'control'` | `'tenant:<id>'`);
 * `table` is a Postgres table name; `tenantId` is what `withTenantScope()`
 * uses to `SET` the RLS guard — `null` for the control connection.
 */
export interface PgRouteTarget {
  connection: string;
  table: string;
  namespace: string;
  tenantId: string | null;
}

export interface PgIndexLayout {
  table: string;
  namespaces: Record<string, RecordKind[]>;
}

/**
 * Per-tenant override in `routing.pgvector.json`. A pgvector tenant's
 * connection string is resolved purely from the environment (isolation
 * design §4) — this override only affects routing behaviour:
 *   - `inheritsControlPlane`: whether this tenant's queries also fan out to
 *     the shared control connection (isolation design §5). Defaults to
 *     `true` when omitted — set `false` for a client that wants zero shared
 *     content.
 *   - `layout`: per-tenant table/namespace layout override.
 *   - `connectionEnv`: explicit override env-var name for this tenant's
 *     connection string, instead of the derived
 *     `SYNAPSE_TENANT_<ID>_DATABASE_URL` convention (isolation design §4's
 *     escape hatch).
 */
export interface PgTenantOverride {
  inheritsControlPlane?: boolean;
  layout?: PgIndexLayout[];
  connectionEnv?: string;
}

/**
 * Routing config for the pgvector backend — one file, no tier variants.
 * `config/memory/routing.pgvector.json` is the only file this shape is ever
 * read from.
 */
export interface PgRoutingConfig {
  embedder: {
    model: string;
    dimension: number;
  };
  envIsolation: boolean;
  layout: PgIndexLayout[];
  tenants?: Record<string, PgTenantOverride>;
}
